// @vitest-environment jsdom
/**
 * REV1220-4 · El escaneo ACTIVO de Wi-Fi (CoreWLAN, cada 30 s) puede meter jitter en una llamada por Wi-Fi: la web solo
 * lo pide (`radio_escaneo { activo: true }`) con el espectrograma a la vista y sin llamada activa; con llamada pide
 * `activo: false` (la app devuelve lo último o lo que el sistema ya tiene, sin escanear).
 */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { __reiniciarLlamadas, ponerActiva, type LlamadaActiva } from "@/lib/llamadas/store";

const senalesFijas = vi.hoisted(() => ({ senales: [], estado: "sin-sesion", motivo: "sin sesión en la prueba", cargando: false, actualizar: async () => {} }));
vi.mock("@/lib/senales/espectro/usar-senales-publicadas", () => ({ useSenalesPublicadas: () => senalesFijas }));
vi.mock("@/lib/network/radio-local-cliente", () => ({ esOrigenLocal: () => false, radioLocalEnCache: () => null, obtenerRadioLocal: async () => null }));

afterEach(() => { cleanup(); __reiniciarLlamadas(); delete (window as unknown as { __TAURI__?: unknown }).__TAURI__; });

// Un solo `invoke` para todo el archivo: el puente nativo guarda el primero que ve.
const invoke = vi.fn(async (cmd: string) => {
  if (cmd === "radio_escaneo") return { v: 1, medido_ms: Date.now() - 1000, plataforma: "macos", wifi: { estado: "ok", motivo: "", redes: [] }, ble: null };
  if (cmd === "ble_estado") return { disponible: false, activo: false, radio: "apagada", motivo: "", plataforma: "macos", roles: [], l2cap: false, anunciando: false, con_cuenta: false, vecinos: [], enlaces: [], ultimo_seq: 0, max_cuerpo: 0, limite_mensajes: 0, limite_ventana_ms: 0, paquete_max: 0 };
    throw new Error(`command ${cmd} not found`);
});
const montarApp = () => {
  invoke.mockClear();
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke }, event: { listen: async () => () => {} } };
  return invoke;
};

describe("escaneo activo de Wi-Fi y llamadas (REV1220-4)", () => {
  test("sin llamada: pide el escaneo activo", async () => {
    const invoke = montarApp();
    const { useLecturasEspectro } = await import("@/components/network/use-lecturas-espectro");
    renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("radio_escaneo", { activo: true }));
  });

  test("con una llamada activa: nunca pide el escaneo activo", async () => {
    ponerActiva({ sesionId: "s1", motor: { estado: () => null } } as unknown as LlamadaActiva);
    const invoke = montarApp();
    const { useLecturasEspectro } = await import("@/components/network/use-lecturas-espectro");
    renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(invoke).toHaveBeenCalledWith("radio_escaneo", { activo: false }));
    expect(invoke).not.toHaveBeenCalledWith("radio_escaneo", { activo: true });
  });

  test("decisión pura: activo solo con espectrograma visible y sin llamada", async () => {
    const { escaneoActivoPermitido } = await import("@/components/network/use-lecturas-espectro");
    expect(escaneoActivoPermitido({ visible: true, llamadaActiva: false })).toBe(true);
    expect(escaneoActivoPermitido({ visible: true, llamadaActiva: true })).toBe(false);
    expect(escaneoActivoPermitido({ visible: false, llamadaActiva: false })).toBe(false);
  });
});
