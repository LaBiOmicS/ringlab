import type { Transport } from "./transport";

export interface MockTransportOptions {
  /** Given a written packet, return the reply packets the ring would send. */
  onWrite: (packet: Uint8Array) => Uint8Array[];
}

/** A hardware-free Transport that replays scripted replies for each write. */
export class MockTransport implements Transport {
  private subscribers = new Set<(p: Uint8Array) => void>();

  constructor(private readonly opts: MockTransportOptions) {}

  async write(packet: Uint8Array): Promise<void> {
    const replies = this.opts.onWrite(packet);
    for (const r of replies) {
      for (const fn of this.subscribers) fn(r);
    }
  }

  subscribe(onPacket: (p: Uint8Array) => void): () => void {
    this.subscribers.add(onPacket);
    return () => this.subscribers.delete(onPacket);
  }

  async disconnect(): Promise<void> {
    this.subscribers.clear();
  }
}
