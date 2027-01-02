export interface OrbeParams {
  turbulence: number;
  spikiness: number;
  symmetry: number;
  hueShift: number;
  breath: number;
  timestamp: number;
}

export type OrbeParamsListener = (params: OrbeParams) => void;

class OrbeParamsChannel {
  private listeners = new Set<OrbeParamsListener>();
  private frameId = 0;
  private running = false;

  subscribe(fn: OrbeParamsListener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(params: OrbeParams) {
    this.listeners.forEach((fn) => fn(params));
  }

  start(generator: () => Omit<OrbeParams, 'timestamp'>) {
    if (this.running) return;
    this.running = true;
    const tick = () => {
      if (!this.running) return;
      this.emit({ ...generator(), timestamp: performance.now() });
      const raf = typeof requestAnimationFrame !== 'undefined' 
        ? requestAnimationFrame 
        : (cb: FrameRequestCallback) => setTimeout(cb, 16) as unknown as number;
      this.frameId = raf(tick);
    };
    const raf = typeof requestAnimationFrame !== 'undefined' 
      ? requestAnimationFrame 
      : (cb: FrameRequestCallback) => setTimeout(cb, 16) as unknown as number;
    this.frameId = raf(tick);
  }

  stop() {
    this.running = false;
    const caf = typeof cancelAnimationFrame !== 'undefined' ? cancelAnimationFrame : (id: number) => clearTimeout(id);
    caf(this.frameId);
  }
}

export const orbeParams = new OrbeParamsChannel();