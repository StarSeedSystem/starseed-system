// src/lib/imaginacion/orbe-params.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { orbeParams, type OrbeParams } from './orbe-params'

describe('orbeParams channel', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    orbeParams.stop()
  })

  it('emite vector completo cada frame', () => {
    const fn = vi.fn()
    const unsub = orbeParams.subscribe(fn)
    orbeParams.start(() => ({
      turbulence: 0.3,
      spikiness: 0.7,
      symmetry: 0.5,
      hueShift: 120,
      breath: 0.8,
    }))

    vi.advanceTimersByTime(16)
    expect(fn).toHaveBeenCalledTimes(1)
    const params = fn.mock.calls[0][0] as OrbeParams
    expect(params).toMatchObject({
      turbulence: 0.3,
      spikiness: 0.7,
      symmetry: 0.5,
      hueShift: 120,
      breath: 0.8,
    })
    expect(typeof params.timestamp).toBe('number')
    unsub()
  })

  it('stop detiene emisión', () => {
    const fn = vi.fn()
    orbeParams.subscribe(fn)
    orbeParams.start(() => ({ turbulence: 0, spikiness: 0, symmetry: 0, hueShift: 0, breath: 0 }))
    vi.advanceTimersByTime(16)
    orbeParams.stop()
    vi.advanceTimersByTime(16)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('unsubscribe elimina listener', () => {
    const fn = vi.fn()
    const unsub = orbeParams.subscribe(fn)
    orbeParams.start(() => ({ turbulence: 0, spikiness: 0, symmetry: 0, hueShift: 0, breath: 0 }))
    vi.advanceTimersByTime(16)
    unsub()
    vi.advanceTimersByTime(16)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})
