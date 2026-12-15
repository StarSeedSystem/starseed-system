/**
 * @vitest-environment jsdom
 */
import { describe, it, expect, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { useWebXR } from './use-webxr';
import { sondearNavegador } from '@/components/xr/shell/sondeo-navegador';

vi.mock('@/components/xr/shell/sondeo-navegador', () => ({
  sondearNavegador: vi.fn(),
}));

describe('useWebXR', () => {
  it('debe manejar soporte VR sí / AR no', async () => {
    (sondearNavegador as any).mockResolvedValue({
      vr: true,
      ar: false,
    });

    const { result } = renderHook(() => useWebXR(null));

    await waitFor(() => {
      expect(result.current.vrSupported).toBe(true);
      expect(result.current.arSupported).toBe(false);
    });
  });

  it('debe manejar soporte sin XR', async () => {
    (sondearNavegador as any).mockResolvedValue({
      vr: false,
      ar: false,
    });

    const { result } = renderHook(() => useWebXR(null));

    await waitFor(() => {
      expect(result.current.vrSupported).toBe(false);
      expect(result.current.arSupported).toBe(false);
    });
  });

  it('debe manejar comprobación pendiente', async () => {
    (sondearNavegador as any).mockResolvedValue({
      vr: null,
      ar: null,
    });

    const { result } = renderHook(() => useWebXR(null));

    await waitFor(() => {
      expect(result.current.vrSupported).toBeNull();
      expect(result.current.arSupported).toBeNull();
    });
  });
});
