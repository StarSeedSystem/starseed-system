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

vi.mock("@/lib/network/radios/lecturas-fuentes", async () => {
  const actual = await vi.importActual("@/lib/network/radios/lecturas-fuentes");
  return {
    ...actual,
    lecturasDeSenalesBluetooth: vi.fn(() => []),
  };
});

vi.mock("@/lib/malla/bluetooth-directo-estado", () => ({
  useEstadoBluetooth: vi.fn(() => null),
}));

const radio = vi.hoisted(() => ({ local: false }));
vi.mock("@/lib/network/radio-local-cliente", () => ({
  esOrigenLocal: () => radio.local,
  radioLocalEnCache: () => null,
  obtenerRadioLocal: async () => ({
    at: Date.now(),
    wifi: { actual: null, cercanas: [{ ssid: "x", banda: "2,4 GHz", canal: 6, rssiDbm: -61, ruidoDbm: -92, anchoMHz: 20 }] },
  }),
}));

import { useLecturasEspectro } from "@/components/network/use-lecturas-espectro";
import { useEstadoBluetooth } from "@/lib/malla/bluetooth-directo-estado";
import { lecturasDeSenalesBluetooth } from "@/lib/network/radios/lecturas-fuentes";

afterEach(() => { 
  cleanup(); 
  radio.local = false;
  vi.mocked(useEstadoBluetooth).mockReturnValue(null);
});

describe("useLecturasEspectro", () => {
  test("fuera de la Mac y sin sesión devuelve vacío y explica por qué, sin inventar lecturas ni entrar en bucle", async () => {
    vi.mocked(lecturasDeSenalesBluetooth).mockReturnValue([]);
    vi.mocked(useEstadoBluetooth).mockReturnValue(null);
    const { result } = renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(result.current.fuentes.length).toBe(3));
    expect(result.current.lecturas).toEqual([]);
    expect(result.current.fuentes.map((f) => f.estado)).toEqual(["no-disponible", "no-disponible", "no-disponible"]);
    expect(result.current.fuentes[2].motivo).toBe("solo disponible en la app nativa");
    expect(result.current.version).toBeLessThan(5);
  });

  test("en la propia Mac usa el escaneo de Wi-Fi con su fuente y su hora real", async () => {
    radio.local = true;
    vi.mocked(lecturasDeSenalesBluetooth).mockReturnValue([]);
    vi.mocked(useEstadoBluetooth).mockReturnValue(null);
    const { result } = renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(result.current.lecturas.length).toBe(1));
    const l = result.current.lecturas[0];
    expect(l.frecuenciaKhz).toBe(2_437_000);
    expect(l.potenciaDbm).toBe(-61);
    expect(l.origen).toBe("medida");
    expect(l.fuente).toBe("escaneo de Wi-Fi del sistema");
  });

  test("incluye señales BLE del Bluetooth directo con su fuente y potencia", async () => {
    vi.mocked(useEstadoBluetooth).mockReturnValue({
      activo: true,
      radio: "encendida",
      vecinos: [{ id: "v12345678", rssi: -65, propia: true, neurona: "n1", tipo: "test", servidor: false, visto_hace_ms: 100, enlace: null }],
    });
    vi.mocked(lecturasDeSenalesBluetooth).mockReturnValue([
      { frecuenciaKhz: 2_400_000, anchoKhz: null, potenciaDbm: -65, ruidoDbm: null, fuente: "Bluetooth directo", medidoEn: Date.now(), origen: "medida", propia: true },
    ]);
    const { result } = renderHook(() => useLecturasEspectro());
    await waitFor(() => expect(result.current.lecturas.length).toBe(1));
    const l = result.current.lecturas[0];
    expect(l.frecuenciaKhz).toBe(2_400_000);
    expect(l.potenciaDbm).toBe(-65);
    expect(l.origen).toBe("medida");
    expect(l.fuente).toBe("Bluetooth directo");
    expect(result.current.fuentes[2].estado).toBe("con-lecturas");
    expect(result.current.fuentes[2].lecturas).toBe(1);
  });
});
