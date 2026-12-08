/**
 * The Transport seam: the single boundary between pure protocol/client logic
 * and a real BLE radio. Adapters (node/web/react-native) implement this; the
 * MockTransport replays scripted packets for tests.
 */
export interface Transport {
  /** Write a 16-byte packet to the ring's write characteristic. */
  write(packet: Uint8Array): Promise<void>;
  /** Subscribe to inbound 16-byte notification packets. Returns an unsubscribe fn. */
  subscribe(onPacket: (packet: Uint8Array) => void): () => void;
  /** Tear down the connection. */
  disconnect(): Promise<void>;
}
