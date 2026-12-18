// @vitest-environment jsdom
/**
 * useLecturasEspectro (RADUI1216, revisión): el gancho REAL que alimenta el espectrograma, que las demás pruebas sustituían.
 * Sin red ni Supabase: las dos fuentes van simuladas; se comprueba que no inventa lecturas, que no entra en bucle y que
 * dice por qué una fuente no aporta.
 */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

const senalesFijas = { senales: [], estado: "sin-sesion", motivo: "no hay sesión en la prueba", cargando: false, actualizar: async () => {} };
vi.mock("@/lib/senales/espectro/usar-senales-publicadas", () => ({ useSenalesPublicadas: () => senalesFijas }));
const radio = vi.hoisted(() => ({ local: false }));
vi.mock("@/lib/network/radio-local-cliente", () => ({
  esOrigenLocal: () => radio.local,
  radioLocalEnCache: () => null,
  obtenerRadioLocal: async () => ({
    at: Date.now(),
    wifi: { actual: null, cercanas: [{ ssid: "x", banda: "2,4 GHz", canal: 6, rssiDbm: -61, ruidoDbm: -92, anchoMHz: 20 }] },
  }),
}));
const nativasFijas = { signals: [], ble: { support: "unsupported", adapter: false, scanning: false, detections: [], error: null, detail: "" }, loadingNeurons: false, unavailable: [{ id: "wifi-bt-sistema", label: "Wi-Fi y Bluetooth del sistema", reason: "app nativa no instalada" }], refresh: () => {} };
vi.mock("@/components/mesh/use-detected-signals", () => ({ useDetectedSignals: () => nativasFijas }));

import { useLecturasEspectro } from "@/components/network/use-lecturas-espectro";

afterEach(() => { cleanup(); radio.local = false; });

describe("useLecturasEspectro", () => {
  test("fuera de la Mac y sin sesión devuelve vacío y explica por qué, sin inventar lecturas ni entrar en bucle", async () => {
    const { result } = renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(result.current.fuentes.length).toBe(4));
    expect(result.current.lecturas).toEqual([]);
    expect(result.current.fuentes.map((f) => f.estado)).toEqual(["no-disponible", "no-disponible", "no-disponible", "no-disponible"]);
    expect(result.current.fuentes[1].motivo).toContain("no hay sesión en la prueba");
    expect(result.current.version).toBeLessThan(5);
  });

  test("en la propia Mac usa el escaneo de Wi-Fi con su fuente y su hora real", async () => {
    radio.local = true;
    const { result } = renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(result.current.lecturas.length).toBe(1));
    const l = result.current.lecturas[0];
    expect(l.frecuenciaKhz).toBe(2_437_000);
    expect(l.potenciaDbm).toBe(-61);
    expect(l.origen).toBe("medida");
    expect(l.fuente).toBe("escaneo de Wi-Fi del sistema");
  });
});
