// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { useWebXR } from './use-webxr';
import { sondearNavegador } from '@/components/xr/shell/sondeo-navegador';
import { renderHook, waitFor } from '@testing-library/react';
import type { DatosNavegador } from '@/lib/xr/capacidades';

vi.mock('@/components/xr/shell/sondeo-navegador', () => ({
  sondearNavegador: vi.fn(),
}));

const sondeoSimulado = sondearNavegador as ReturnType<typeof vi.mocked<typeof sondearNavegador>>;

function datosFalsos(parche: Partial<DatosNavegador>): DatosNavegador {
  return {
    ua: 'prueba', seguro: true, tieneXR: false, vr: null, ar: null,
    ofreceSesion: false, tactil: false, webgl2: false, webgpu: false, instalada: false,
    ...parche,
  };
}

describe('useWebXR — sondeo común de XR (XR1214C)', () => {
  beforeEach(() => {
    sondeoSimulado.mockReset();
  });

  it('con un sondeo {tieneXR:true, vr:true, ar:false} refleja VR sí / AR no', async () => {
    sondeoSimulado.mockResolvedValue(datosFalsos({ tieneXR: true, vr: true, ar: false }));

    const { result } = renderHook(() => useWebXR(null));

    await waitFor(() => {
      expect(result.current.vrSupported).toBe(true);
      expect(result.current.arSupported).toBe(false);
    });
    expect(sondeoSimulado).toHaveBeenCalledTimes(1);
  });

  it('con {tieneXR:false} el resultado es el de «sin soporte»', async () => {
    sondeoSimulado.mockResolvedValue(datosFalsos({ tieneXR: false, vr: false, ar: false }));

    const { result } = renderHook(() => useWebXR(null));

    await waitFor(() => {
      expect(result.current.vrSupported).toBe(false);
      expect(result.current.arSupported).toBe(false);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.inSession).toBe(false);
  });

  it('un sondeo que rechaza no lanza: queda «sin soporte»', async () => {
    sondeoSimulado.mockRejectedValue(new Error('sondeo roto'));

    const { result } = renderHook(() => useWebXR(null));

    await waitFor(() => {
      expect(result.current.vrSupported).toBe(false);
      expect(result.current.arSupported).toBe(false);
    });
    expect(result.current.error).toBeNull();
  });
});
