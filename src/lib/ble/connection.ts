/**
 * Conexão Web Bluetooth com um anel Colmi (protocolo QRing).
 *
 * - Canal de comandos (Nordic UART 6e40fff0): pacotes de 16 bytes.
 * - Canal Big Data (de5bf728): leituras de histórico de tamanho variável (sono, SpO₂).
 * - Device Info (180a): firmware e hardware.
 *
 * Implementa a interface `Transport` do openring para o canal de comandos.
 * Escritas são serializadas (o Web Bluetooth rejeita operações GATT simultâneas).
 * Reconecta sozinho ao mesmo aparelho quando o link cai.
 */

import type { Transport } from '../../vendor/openring/client/transport';
import { ALL_NAME_PREFIXES, detectModel, type RingModel } from '../ring-models';

export const UUID = {
  command: '6e40fff0-b5a3-f393-e0a9-e50e24dcca9e',
  commandWrite: '6e400002-b5a3-f393-e0a9-e50e24dcca9e',
  commandNotify: '6e400003-b5a3-f393-e0a9-e50e24dcca9e',
  bigData: 'de5bf728-d711-4e47-af26-65e3012a5dc7',
  bigDataWrite: 'de5bf72a-d711-4e47-af26-65e3012a5dc7',
  bigDataNotify: 'de5bf729-d711-4e47-af26-65e3012a5dc7',
  deviceInfo: '0000180a-0000-1000-8000-00805f9b34fb',
  firmware: '00002a26-0000-1000-8000-00805f9b34fb',
  hardware: '00002a27-0000-1000-8000-00805f9b34fb',
} as const;

const OPTIONAL_SERVICES = [UUID.command, UUID.bigData, UUID.deviceInfo];
const GATT_CONNECT_TIMEOUT_MS = 15000;
const MAX_RECONNECT_ATTEMPTS = 5;

export type ConnectionState = 'connected' | 'reconnecting' | 'disconnected';

export type ConnectionErrorCode = 'unsupported-browser' | 'cancelled' | 'not-qring' | 'gatt-failed';

export class ConnectionError extends Error {
  constructor(public readonly code: ConnectionErrorCode, message: string) {
    super(message);
    this.name = 'ConnectionError';
  }
}

export interface DeviceInfo {
  id: string;
  name: string;
  model: RingModel | null;
  firmware: string | null;
  hardware: string | null;
  hasBigData: boolean;
}

type PacketListener = (packet: Uint8Array, tMs: number) => void;

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); },
    );
  });
}

/** Instante de chegada em ms (epoch) com resolução de sub-milissegundo. */
export const nowMs = (): number => performance.timeOrigin + performance.now();

function toBytes(value: DataView): Uint8Array {
  return new Uint8Array(value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
}

/** Abre o seletor do navegador. Precisa ser chamado a partir de um clique. */
export async function requestRingDevice(options: { showAllDevices?: boolean } = {}): Promise<BluetoothDevice> {
  if (!navigator.bluetooth) {
    throw new ConnectionError('unsupported-browser', 'Web Bluetooth indisponível');
  }
  try {
    return await navigator.bluetooth.requestDevice(
      options.showAllDevices
        ? { acceptAllDevices: true, optionalServices: OPTIONAL_SERVICES }
        : { filters: ALL_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })), optionalServices: OPTIONAL_SERVICES },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') {
      throw new ConnectionError('cancelled', 'Seleção cancelada');
    }
    throw new ConnectionError('gatt-failed', error instanceof Error ? error.message : String(error));
  }
}

export class RingConnection {
  readonly device: BluetoothDevice;
  private server: BluetoothRemoteGATTServer | null = null;
  private cmdWrite: BluetoothRemoteGATTCharacteristic | null = null;
  private cmdNotify: BluetoothRemoteGATTCharacteristic | null = null;
  private bdWrite: BluetoothRemoteGATTCharacteristic | null = null;
  private bdNotify: BluetoothRemoteGATTCharacteristic | null = null;

  private state: ConnectionState = 'disconnected';
  private info: DeviceInfo | null = null;
  private manualDisconnect = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private writeChain: Promise<unknown> = Promise.resolve();

  private stateListeners = new Set<(s: ConnectionState) => void>();
  private packetListeners = new Set<PacketListener>();
  private bigDataListeners = new Set<PacketListener>();

  constructor(device: BluetoothDevice) {
    this.device = device;
    this.device.addEventListener('gattserverdisconnected', this.onGattDisconnected);
  }

  /** Conecta, valida o protocolo QRing e lê Device Info. */
  async open(): Promise<DeviceInfo> {
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    try {
      return await this.openSession();
    } catch (error) {
      this.resetSession();
      this.setState('disconnected');
      throw error;
    }
  }

  private async openSession(): Promise<DeviceInfo> {
    const gatt = this.device.gatt;
    if (!gatt) throw new ConnectionError('gatt-failed', 'Dispositivo sem GATT');

    try {
      this.server = await withTimeout(gatt.connect(), GATT_CONNECT_TIMEOUT_MS, 'Tempo esgotado ao conectar');
    } catch (error) {
      throw new ConnectionError('gatt-failed', error instanceof Error ? error.message : String(error));
    }

    let command: BluetoothRemoteGATTService;
    try {
      command = await this.server.getPrimaryService(UUID.command);
    } catch {
      this.server.disconnect();
      throw new ConnectionError('not-qring', 'Serviço QRing ausente');
    }
    this.cmdWrite = await command.getCharacteristic(UUID.commandWrite);
    this.cmdNotify = await command.getCharacteristic(UUID.commandNotify);
    this.cmdNotify.addEventListener('characteristicvaluechanged', this.onCommandNotification);
    await this.cmdNotify.startNotifications();

    let hasBigData = false;
    try {
      const bd = await this.server.getPrimaryService(UUID.bigData);
      this.bdWrite = await bd.getCharacteristic(UUID.bigDataWrite);
      this.bdNotify = await bd.getCharacteristic(UUID.bigDataNotify);
      this.bdNotify.addEventListener('characteristicvaluechanged', this.onBigDataNotification);
      await this.bdNotify.startNotifications();
      hasBigData = true;
    } catch {
      this.bdWrite = null;
      this.bdNotify = null;
    }

    const { firmware, hardware } = await this.readDeviceInfo(this.server);
    this.info = {
      id: this.device.id,
      name: this.device.name ?? '',
      model: detectModel(this.device.name),
      firmware,
      hardware,
      hasBigData,
    };
    this.reconnectAttempts = 0;
    this.setState('connected');
    return this.info;
  }

  private async readDeviceInfo(server: BluetoothRemoteGATTServer) {
    const out = { firmware: null as string | null, hardware: null as string | null };
    let svc: BluetoothRemoteGATTService;
    try {
      svc = await server.getPrimaryService(UUID.deviceInfo);
    } catch {
      return out;
    }
    const read = async (uuid: string) => {
      try {
        const c = await svc.getCharacteristic(uuid);
        const v = await c.readValue();
        return new TextDecoder().decode(toBytes(v)).replace(/\0+$/, '').trim() || null;
      } catch {
        return null;
      }
    };
    out.firmware = await read(UUID.firmware);
    out.hardware = await read(UUID.hardware);
    return out;
  }

  private onCommandNotification = (event: Event): void => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;
    const t = nowMs();
    const packet = toBytes(value);
    for (const l of this.packetListeners) l(packet, t);
  };

  private onBigDataNotification = (event: Event): void => {
    const value = (event.target as BluetoothRemoteGATTCharacteristic).value;
    if (!value) return;
    const t = nowMs();
    const chunk = toBytes(value);
    for (const l of this.bigDataListeners) l(chunk, t);
  };

  private onGattDisconnected = (): void => {
    this.resetSession();
    if (this.manualDisconnect) {
      this.setState('disconnected');
      return;
    }
    this.scheduleReconnect();
  };

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.setState('disconnected');
      return;
    }
    this.setState('reconnecting');
    const delay = 1000 * 2 ** this.reconnectAttempts;
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      if (this.manualDisconnect) return;
      try {
        await this.openSession();
      } catch {
        this.resetSession();
        this.scheduleReconnect();
      }
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  /** Reconexão manual ao mesmo aparelho (sem seletor). */
  async reconnect(): Promise<boolean> {
    this.clearReconnectTimer();
    this.manualDisconnect = false;
    this.reconnectAttempts = 0;
    this.setState('reconnecting');
    try {
      await this.openSession();
      return true;
    } catch {
      this.resetSession();
      this.setState('disconnected');
      return false;
    }
  }

  async disconnect(): Promise<void> {
    this.manualDisconnect = true;
    this.clearReconnectTimer();
    try {
      if (this.server?.connected) this.server.disconnect();
    } finally {
      this.resetSession();
      this.setState('disconnected');
    }
  }

  private resetSession(): void {
    this.cmdNotify?.removeEventListener('characteristicvaluechanged', this.onCommandNotification);
    this.bdNotify?.removeEventListener('characteristicvaluechanged', this.onBigDataNotification);
    this.server = null;
    this.cmdWrite = null;
    this.cmdNotify = null;
    this.bdWrite = null;
    this.bdNotify = null;
    this.writeChain = Promise.resolve();
  }

  private setState(state: ConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    for (const l of this.stateListeners) l(state);
  }

  getState(): ConnectionState {
    return this.state;
  }

  getInfo(): DeviceInfo | null {
    return this.info;
  }

  isConnected(): boolean {
    return this.state === 'connected' && this.server?.connected === true;
  }

  onStateChange(listener: (s: ConnectionState) => void): () => void {
    this.stateListeners.add(listener);
    return () => { this.stateListeners.delete(listener); };
  }

  /** Todos os pacotes do canal de comandos, com instante de chegada. Persiste entre reconexões. */
  onPacket(listener: PacketListener): () => void {
    this.packetListeners.add(listener);
    return () => { this.packetListeners.delete(listener); };
  }

  /** Fragmentos do canal Big Data. */
  onBigData(listener: PacketListener): () => void {
    this.bigDataListeners.add(listener);
    return () => { this.bigDataListeners.delete(listener); };
  }

  private enqueue(char: () => BluetoothRemoteGATTCharacteristic | null, bytes: Uint8Array): Promise<void> {
    const run = async () => {
      const c = char();
      if (!c || !this.isConnected()) throw new Error('Anel desconectado');
      const buf = new Uint8Array(bytes); // cópia com ArrayBuffer próprio
      if (c.properties?.writeWithoutResponse && 'writeValueWithoutResponse' in c) {
        await c.writeValueWithoutResponse(buf);
      } else {
        await c.writeValue(buf);
      }
    };
    const next = this.writeChain.then(run, run);
    this.writeChain = next.catch(() => undefined);
    return next;
  }

  /** Escreve no canal de comandos (serializado). */
  write(packet: Uint8Array): Promise<void> {
    return this.enqueue(() => this.cmdWrite, packet);
  }

  /** Escreve no canal Big Data (serializado com os comandos). */
  writeBigData(bytes: Uint8Array): Promise<void> {
    if (!this.info?.hasBigData) return Promise.reject(new Error('Canal Big Data indisponível'));
    return this.enqueue(() => this.bdWrite, bytes);
  }

  /** Adaptador para o RingClient do openring. `disconnect` não derruba o link. */
  transport(): Transport {
    return {
      write: (packet) => this.write(packet),
      subscribe: (onPacket) => this.onPacket((p) => onPacket(p)),
      disconnect: async () => undefined,
    };
  }
}
