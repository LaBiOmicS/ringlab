/**
 * Buffer circular de série temporal (instante + N valores), sem alocação por amostra.
 */
export class TimeSeriesBuffer {
  readonly capacity: number;
  readonly width: number;
  private t: Float64Array;
  private v: Float64Array;
  private head = 0;
  private size = 0;
  /** Incrementa a cada push; útil para saber se há dados novos. */
  version = 0;

  constructor(capacity: number, width = 1) {
    this.capacity = capacity;
    this.width = width;
    this.t = new Float64Array(capacity);
    this.v = new Float64Array(capacity * width);
  }

  push(tMs: number, values: ArrayLike<number>): void {
    this.t[this.head] = tMs;
    for (let i = 0; i < this.width; i++) this.v[this.head * this.width + i] = values[i] ?? NaN;
    this.head = (this.head + 1) % this.capacity;
    this.size = Math.min(this.size + 1, this.capacity);
    this.version++;
  }

  get length(): number {
    return this.size;
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
    this.version++;
  }

  /** Último instante registrado, ou null. */
  lastT(): number | null {
    if (this.size === 0) return null;
    return this.t[(this.head - 1 + this.capacity) % this.capacity];
  }

  /** Copia as amostras com t >= sinceMs, em ordem cronológica. */
  since(sinceMs: number): { t: number[]; v: number[][] } {
    const t: number[] = [];
    const v: number[][] = Array.from({ length: this.width }, () => []);
    const start = (this.head - this.size + this.capacity) % this.capacity;
    for (let k = 0; k < this.size; k++) {
      const i = (start + k) % this.capacity;
      if (this.t[i] < sinceMs) continue;
      t.push(this.t[i]);
      for (let c = 0; c < this.width; c++) v[c].push(this.v[i * this.width + c]);
    }
    return { t, v };
  }
}
