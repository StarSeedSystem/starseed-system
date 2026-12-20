// @vitest-environment jsdom
/**
 * RAD1217B · el espectrograma dice de dónde salen sus datos, y el gancho usa el escaneo nativo de la app cuando lo hay.
 * Sin red ni app real: la app se simula con un `window.__TAURI__` mínimo.
 */
import { cleanup, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Espectrograma } from "@/components/network/radios/espectrograma";
import type { LecturasEspectroEstado } from "@/components/network/radios/tipos-ui";
import { SIN_ESCANEO_NATIVO } from "@/lib/network/radios";

// Un objeto FIJO: uno nuevo en cada render haría que el gancho viera «lecturas nuevas» sin parar
const senalesFijas = vi.hoisted(() => ({ senales: [], estado: "sin-sesion", motivo: "sin sesión en la prueba", cargando: false, actualizar: async () => {} }));
vi.mock("@/lib/senales/espectro/usar-senales-publicadas", () => ({ useSenalesPublicadas: () => senalesFijas }));
vi.mock("@/lib/network/radio-local-cliente", () => ({ esOrigenLocal: () => false, radioLocalEnCache: () => null, obtenerRadioLocal: async () => null }));

afterEach(() => { cleanup(); delete (window as unknown as { __TAURI__?: unknown }).__TAURI__; });

const AHORA = 1_800_000_000_000;
const base = (origen: LecturasEspectroEstado["origen"], conLectura: boolean): LecturasEspectroEstado => ({
  lecturas: conLectura ? [{ frecuenciaKhz: 2_437_000, anchoKhz: 20_000, potenciaDbm: -50, fuente: "escaneo nativo Wi-Fi · Mac", medidoEn: AHORA - 1000, origen: "medida" }] : [],
  fuentes: [{ id: "wifi-nativo", etiqueta: "Escaneo nativo de Wi-Fi", estado: conLectura ? "con-lecturas" : "no-disponible", motivo: conLectura ? "redes cercanas medidas por la app (Mac)" : SIN_ESCANEO_NATIVO, lecturas: conLectura ? 1 : 0 }],
  version: 1, ahora: AHORA, origen,
});

describe("Espectrograma · mensaje de la fuente", () => {
  test("con escaneo nativo lo nombra y pinta la cascada real", () => {
    render(<Espectrograma lecturas={base({ nativo: true, texto: "escaneo nativo Wi-Fi · Mac" }, true)} regionLora="EU_868" />);
    const o = screen.getByTestId("espectro-origen");
    expect(o.textContent).toBe("Datos de: escaneo nativo Wi-Fi · Mac");
    expect(o.getAttribute("data-nativo")).toBe("si");
    expect(screen.getByTestId("espectro-cascada").getAttribute("data-simulada")).toBe("no");
  });

  test("sin escaneo nativo lo dice, pide abrir la app y no pinta nada como real", () => {
    render(<Espectrograma lecturas={base({ nativo: false, texto: SIN_ESCANEO_NATIVO }, false)} regionLora="EU_868" />);
    expect(screen.getByTestId("espectro-origen").textContent).toBe("Datos de: sin escaneo nativo en este medio: abre la app de StarSeed OS");
    expect(screen.getByTestId("espectro-origen").getAttribute("data-nativo")).toBe("no");
    expect(screen.getByTestId("sin-lecturas-espectro")).toBeTruthy();
    expect(screen.queryByTestId("espectro-cascada")).toBeNull();
  });
});

describe("useLecturasEspectro · escaneo nativo de la app", () => {
  test("dentro de la app usa radio_escaneo y ble_estado, y el origen lo dice", async () => {
    const ahora = Date.now();
    const invoke = vi.fn(async (cmd: string) => {
      if (cmd === "radio_escaneo") return { v: 1, medido_ms: ahora - 1000, plataforma: "macos", wifi: { estado: "ok", motivo: "", redes: [{ canal: 6, banda: "2,4 GHz", ancho_mhz: 20, rssi_dbm: -52 }] }, ble: { estado: "ok", motivo: "", dispositivos: [] } };
      if (cmd === "ble_estado") return { disponible: true, activo: true, radio: "encendida", motivo: "", plataforma: "macos", roles: [], l2cap: false, anunciando: false, con_cuenta: false, vecinos: [], enlaces: [], ultimo_seq: 0, max_cuerpo: 0, limite_mensajes: 0, limite_ventana_ms: 0, paquete_max: 0 };
      throw new Error(`command ${cmd} not found`);
    });
    (window as unknown as { __TAURI__: unknown }).__TAURI__ = { core: { invoke }, event: { listen: async () => () => {} } };
    const { useLecturasEspectro } = await import("@/components/network/use-lecturas-espectro");
    const { result } = renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(result.current.lecturas.length).toBe(1));
    expect(result.current.lecturas[0]).toMatchObject({ frecuenciaKhz: 2_437_000, potenciaDbm: -52, fuente: "escaneo nativo Wi-Fi · Mac", origen: "medida" });
    expect(result.current.origen).toEqual({ nativo: true, texto: "escaneo nativo Wi-Fi · Mac" });
    expect(invoke).toHaveBeenCalledWith("radio_escaneo", { activo: true }); // REV1220-4
  });

  test("una app sin la orden nueva lo dice en vez de inventar", async () => {
    const { leerEscaneoDeApp } = await import("@/components/network/use-lecturas-espectro");
    const r = await leerEscaneoDeApp(async () => ({ ok: false, motivo: "Command radio_escaneo not found" }));
    expect(r.escaneo).toBeNull();
    expect(r.motivo).toContain("aún no trae el escaneo nativo");
  });
});
