/** Generic object pool: acquire() reuses released objects instead of allocating. */
export class Pool<T> {
  private free: T[] = [];
  readonly active: T[] = [];
  constructor(private factory: () => T, private onRelease?: (o: T) => void) {}
  acquire(): T {
    const o = this.free.pop() ?? this.factory();
    this.active.push(o);
    return o;
  }
  release(o: T) {
    const i = this.active.indexOf(o);
    if (i >= 0) {
      this.active[i] = this.active[this.active.length - 1];
      this.active.pop();
      this.onRelease?.(o);
      this.free.push(o);
    }
  }
  releaseAll() {
    while (this.active.length) this.release(this.active[this.active.length - 1]);
  }
  prewarm(n: number) {
    const tmp: T[] = [];
    for (let i = 0; i < n; i++) tmp.push(this.acquire());
    for (const o of tmp) this.release(o);
  }
}
