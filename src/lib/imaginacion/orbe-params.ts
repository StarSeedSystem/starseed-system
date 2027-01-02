// src/lib/imaginacion/orbe-params.ts

const raf = typeof requestAnimationFrame !== 'undefined'
  ? requestAnimationFrame
  : typeof self !== 'undefined' && 'requestAnimationFrame' in self
    ? (self as unknown as { requestAnimationFrame: (cb: FrameRequestCallback) => number }).requestAnimationFrame.bind(self)
    : (_: FrameRequestCallback) => 0

const caf = typeof cancelAnimationFrame !== 'undefined'
  ? cancelAnimationFrame
  : typeof self !== 'undefined' && 'cancelAnimationFrame' in self
    ? (self as unknown as { cancelAnimationFrame: (id: number) => void }).cancelAnimationFrame.bind(self)
    : (_: number) => {}

export interface OrbeParams {
  turbulence: number
  spikiness: number
  symmetry: number
  hueShift: number
  breath: number
  timestamp: number
}

export type OrbeParamsListener = (params: OrbeParams) => void

class OrbeParamsChannel {
  private listeners = new Set<OrbeParamsListener>()
  private frameId = 0
  private running = false

  subscribe(fn: OrbeParamsListener) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }

  private emit(params: OrbeParams) {
    this.listeners.forEach(fn => fn(params))
  }

  start(generator: () => Omit<OrbeParams, 'timestamp'>) {
    if (this.running) return
    this.running = true
    const tick = () => {
      if (!this.running) return
      this.emit({ ...generator(), timestamp: performance.now() })
      this.frameId = raf(tick)
    }
    tick()
  }

  stop() {
    this.running = false
    caf(this.frameId)
  }
}

export const orbeParams = new OrbeParamsChannel()
