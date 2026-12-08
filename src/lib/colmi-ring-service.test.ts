import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ColmiRingService, RingConnectionError, RingConnectionState } from './colmi-ring-service';
import { COLMI_BLE_CONFIG, DEVICE_INFO_CONFIG, QRING_BIG_DATA_SERVICE_UUID } from './constants';

/** Bluetooth simulado: só o necessário para exercitar a conexão. */
function makeFakeDevice(opts: { name: string; services: string[]; firmware?: string; failConnects?: number }) {
  const listeners = new Set<() => void>();
  let failuresLeft = opts.failConnects ?? 0;
  const encoder = new TextEncoder();

  const characteristic = (uuid: string) => ({
    uuid,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    startNotifications: vi.fn(async () => undefined),
    writeValue: vi.fn(async () => undefined),
    readValue: vi.fn(async () => {
      if (uuid === DEVICE_INFO_CONFIG.firmwareRevisionUUID && opts.firmware) {
        return new DataView(encoder.encode(opts.firmware).buffer);
      }
      throw new DOMException('not found', 'NotFoundError');
    }),
  });

  const server = {
    connected: false,
    connect: vi.fn(async () => {
      if (failuresLeft > 0) {
        failuresLeft -= 1;
        throw new DOMException('fail', 'NetworkError');
      }
      server.connected = true;
      return server;
    }),
    disconnect: vi.fn(() => {
      server.connected = false;
    }),
    getPrimaryService: vi.fn(async (uuid: string) => {
      if (!opts.services.includes(uuid)) throw new DOMException('no service', 'NotFoundError');
      return { getCharacteristic: vi.fn(async (c: string) => characteristic(c)) };
    }),
  };

  const device = {
    name: opts.name,
    gatt: server,
    addEventListener: vi.fn((_: string, cb: () => void) => listeners.add(cb)),
    removeEventListener: vi.fn((_: string, cb: () => void) => listeners.delete(cb)),
    /** Simula a queda do link. */
    drop() {
      server.connected = false;
      for (const cb of listeners) cb();
    },
    setFailures(n: number) {
      failuresLeft = n;
    },
  };
  return device;
}

function stubBluetooth(requestDevice: () => Promise<unknown>) {
  vi.stubGlobal('navigator', { bluetooth: { requestDevice: vi.fn(requestDevice) } });
}

const QRING = [COLMI_BLE_CONFIG.serviceUUID, QRING_BIG_DATA_SERVICE_UUID, DEVICE_INFO_CONFIG.serviceUUID];

describe('ColmiRingService.connect', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('conecta, identifica o modelo e lê o firmware', async () => {
    const device = makeFakeDevice({ name: 'R10_1A2B', services: QRING, firmware: 'R10_3.00.06_240000' });
    stubBluetooth(async () => device);
    const service = new ColmiRingService();

    const info = await service.connect();

    expect(info.model?.id).toBe('R10');
    expect(info.firmware).toBe('R10_3.00.06_240000');
    expect(info.hardware).toBeNull();
    expect(info.hasBigData).toBe(true);
    expect(service.getConnectionState()).toBe('connected');
  });

  it('pede ao navegador os serviços QRing, Big Data e Device Info', async () => {
    const device = makeFakeDevice({ name: 'R02_0001', services: QRING });
    stubBluetooth(async () => device);
    await new ColmiRingService().connect();

    const call = (navigator.bluetooth.requestDevice as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(call.optionalServices).toEqual(expect.arrayContaining(QRING));
    expect(call.filters).toContainEqual({ namePrefix: 'R10_' });
  });

  it('fechar o seletor vira erro "cancelled"', async () => {
    stubBluetooth(async () => {
      throw new DOMException('User cancelled the requestDevice() chooser.', 'NotFoundError');
    });
    await expect(new ColmiRingService().connect()).rejects.toMatchObject({ code: 'cancelled' });
  });

  it('anel sem serviço QRing vira erro "not-qring" e desconecta', async () => {
    const device = makeFakeDevice({ name: 'R10_FFFF', services: [] });
    stubBluetooth(async () => device);
    const service = new ColmiRingService();

    const error = await service.connect().catch((e) => e);
    expect(error).toBeInstanceOf(RingConnectionError);
    expect(error.code).toBe('not-qring');
    expect(device.gatt.disconnect).toHaveBeenCalled();
    expect(service.getConnectionState()).toBe('disconnected');
  });

  it('falha de GATT vira erro "gatt-failed"', async () => {
    const device = makeFakeDevice({ name: 'R02_0001', services: QRING, failConnects: 1 });
    stubBluetooth(async () => device);
    await expect(new ColmiRingService().connect()).rejects.toMatchObject({ code: 'gatt-failed' });
  });
});

describe('ColmiRingService reconexão', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reconecta sozinho depois de uma queda, sem abrir o seletor', async () => {
    const device = makeFakeDevice({ name: 'R10_1A2B', services: QRING });
    stubBluetooth(async () => device);
    const service = new ColmiRingService();
    await service.connect();
    await service.startNotifications(() => undefined);

    const states: RingConnectionState[] = [];
    service.onConnectionChange((s) => states.push(s));

    device.setFailures(1); // primeira tentativa falha, segunda funciona
    device.drop();
    expect(service.getConnectionState()).toBe('reconnecting');

    await vi.advanceTimersByTimeAsync(1000); // tentativa 1 (falha)
    await vi.advanceTimersByTimeAsync(2000); // tentativa 2 (ok)

    expect(service.getConnectionState()).toBe('connected');
    expect(states).toEqual(['reconnecting', 'connected']);
    expect(navigator.bluetooth.requestDevice).toHaveBeenCalledTimes(1);
  });

  it('desiste depois de 5 tentativas', async () => {
    const device = makeFakeDevice({ name: 'R10_1A2B', services: QRING });
    stubBluetooth(async () => device);
    const service = new ColmiRingService();
    await service.connect();

    device.setFailures(99);
    device.drop();
    await vi.advanceTimersByTimeAsync(1000 + 2000 + 4000 + 8000 + 16000);

    expect(service.getConnectionState()).toBe('disconnected');
    expect(device.gatt.connect).toHaveBeenCalledTimes(1 + 5);
  });

  it('desconexão pelo usuário não dispara reconexão', async () => {
    const device = makeFakeDevice({ name: 'R10_1A2B', services: QRING });
    stubBluetooth(async () => device);
    const service = new ColmiRingService();
    await service.connect();

    await service.disconnect();
    device.drop();
    await vi.advanceTimersByTimeAsync(60000);

    expect(service.getConnectionState()).toBe('disconnected');
    expect(device.gatt.connect).toHaveBeenCalledTimes(1);
  });

  it('reconnect() manual reaproveita o mesmo anel', async () => {
    const device = makeFakeDevice({ name: 'R10_1A2B', services: QRING });
    stubBluetooth(async () => device);
    const service = new ColmiRingService();
    await service.connect();
    await service.disconnect();

    expect(await service.reconnect()).toBe(true);
    expect(service.getConnectionState()).toBe('connected');
    expect(navigator.bluetooth.requestDevice).toHaveBeenCalledTimes(1);
  });
});
