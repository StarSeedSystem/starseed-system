// @vitest-environment jsdom
/**
 * RadiosAntenasPanel — selector de país para radios por antena (RAD1217).
 * Pruebas TDD: deducir país por zona horaria/idioma y sincronizarlo con regiones.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { deducirPaisDesdeZona } from "@/lib/network/radios/deducir-pais";
import { regionesPorPais } from "@/lib/network/radios/persistencia-ui";
import { getNetworkConfig, setNetworkConfig } from "@/lib/network/neuron-network";
import { RadiosAntenasPanel } from "@/components/network/radios-antenas-panel";

const AHORA = 1_800_000_000_000;

const sinLecturas = () => ({
  lecturas: [], version: 1, ahora: AHORA,
  fuentes: [{ id: "x", etiqueta: "Prueba", estado: "no-disponible", motivo: "sin fuente", lecturas: 0 }],
});

function montar(useLecturas = sinLecturas, neuronId = "n1") {
  return render(<RadiosAntenasPanel neuronId={neuronId} useLecturas={useLecturas} />);
}

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  try { localStorage.clear(); } catch { /* noop */ }
});

describe("radios-pais-1217 · deducirPaisDesdeZona", () => {
  test("deduce MX de America/Mexico_City", () => {
    expect(deducirPaisDesdeZona("America/Mexico_City")).toBe("MX");
  });

  test("deduce US de America/Chicago", () => {
    expect(deducirPaisDesdeZona("America/Chicago")).toBe("US");
  });

  test("deduce ES de Europe/Madrid", () => {
    expect(deducirPaisDesdeZona("Europe/Madrid")).toBe("ES");
  });

  test("deduce JP de Asia/Tokyo", () => {
    expect(deducirPaisDesdeZona("Asia/Tokyo")).toBe("JP");
  });

  test("devuelve undefined para null/undefined", () => {
    expect(deducirPaisDesdeZona(null as any)).toBeUndefined();
    expect(deducirPaisDesdeZona(undefined as any)).toBeUndefined();
  });

  test("deduce US de America/New_York por idioma inglés", () => {
    expect(deducirPaisDesdeZona("America/New_York", "en")).toBe("US");
  });

  test("deduce MX de America/Mexico_City por idioma español", () => {
    expect(deducirPaisDesdeZona("America/Mexico_City", "es")).toBe("MX");
  });

  test("deduce ES de Europe/Madrid por idioma español", () => {
    expect(deducirPaisDesdeZona("Europe/Madrid", "es")).toBe("ES");
  });

  test("zona America/* no listada infere US como fallback", () => {
    expect(deducirPaisDesdeZona("America/NonExistent")).toBe("US");
  });
});

describe("radios-pais-1217 · regionesPorPais", () => {
  test("MX da LoRa US (902-928 MHz) y Wi-Fi US", () => {
    const r = regionesPorPais("MX");
    expect(r.regionLora).toBe("US");
    expect(r.regionWifi).toBe("US");
    expect(r.conocida).toBe(true);
  });

  test("US da LoRa US y Wi-Fi US", () => {
    const r = regionesPorPais("US");
    expect(r.regionLora).toBe("US");
    expect(r.regionWifi).toBe("US");
    expect(r.conocida).toBe(true);
  });

  test("JP da LoRa JP y Wi-Fi JP", () => {
    const r = regionesPorPais("JP");
    expect(r.regionLora).toBe("JP");
    expect(r.regionWifi).toBe("JP");
    expect(r.conocida).toBe(true);
  });

  test("ES da LoRa EU_868 y Wi-Fi EU", () => {
    const r = regionesPorPais("ES");
    expect(r.regionLora).toBe("EU_868");
    expect(r.regionWifi).toBe("EU");
    expect(r.conocida).toBe(true);
  });

  test("FR (UE) da LoRa EU_868 y Wi-Fi EU", () => {
    const r = regionesPorPais("FR");
    expect(r.regionLora).toBe("EU_868");
    expect(r.regionWifi).toBe("EU");
    expect(r.conocida).toBe(true);
  });

  test("país desconocido da EU como fallback y avisa", () => {
    const r = regionesPorPais("XX");
    expect(r.regionLora).toBe("EU_868");
    expect(r.regionWifi).toBe("EU");
    expect(r.conocida).toBe(false);
  });

  test("undefined país da EU como fallback y avisa", () => {
    const r = regionesPorPais(undefined);
    expect(r.regionLora).toBe("EU_868");
    expect(r.regionWifi).toBe("EU");
    expect(r.conocida).toBe(false);
  });
});

describe("radios-pais-1217 · selector de país en el panel", () => {
  beforeEach(() => {
    setNetworkConfig("n1", { role: "router", country: "MX" });
  });

  test("muestra el selector de país por defecto", () => {
    montar();
    expect(screen.getByLabelText("País de la neurona")).toBeTruthy();
  });

  test("muestra el país guardado y sincroniza regiones LoRa/Wi-Fi", () => {
    setNetworkConfig("n1", { role: "router", country: "MX" });
    montar();
    const select = screen.getByLabelText("País de la neurona") as HTMLSelectElement;
    expect(select.value).toBe("MX");

    const regionLora = screen.getByLabelText("Región LoRa de la neurona") as HTMLSelectElement;
    expect(regionLora.value).toBe("US");

    const regionWifi = screen.getByLabelText("Región Wi-Fi de la neurona") as HTMLSelectElement;
    expect(regionWifi.value).toBe("US");
  });

  test("cambiar el país actualiza regiones LoRa y Wi-Fi", () => {
    setNetworkConfig("n1", { role: "router", country: "MX" });
    montar();

    fireEvent.change(screen.getByLabelText("País de la neurona"), { target: { value: "ES" } });

    const regionLora = screen.getByLabelText("Región LoRa de la neurona") as HTMLSelectElement;
    expect(regionLora.value).toBe("EU_868");

    const regionWifi = screen.getByLabelText("Región Wi-Fi de la neurona") as HTMLSelectElement;
    expect(regionWifi.value).toBe("EU");
  });

  test("cambiar el país actualiza la región LoRa (US 902-928 MHz)", () => {
    setNetworkConfig("n1", { role: "router", country: "MX" });
    const { container } = montar();

    fireEvent.change(screen.getByLabelText("País de la neurona"), { target: { value: "US" } });

    const regionLora = screen.getByLabelText("Región LoRa de la neurona") as HTMLSelectElement;
    expect(regionLora.value).toBe("US");
  });
});

describe("radios-pais-1217 · integración con regiones", () => {
  test("MX da LoRa US (902-928 MHz) y Wi-Fi US", () => {
    setNetworkConfig("n1", { role: "router", country: "MX" });
    const { container } = montar();

    const regionLora = screen.getByLabelText("Región LoRa de la neurona") as HTMLSelectElement;
    expect(regionLora.value).toBe("US");

    const regionWifi = screen.getByLabelText("Región Wi-Fi de la neurona") as HTMLSelectElement;
    expect(regionWifi.value).toBe("US");
  });

  test("JP cambia las regiones a JP", () => {
    setNetworkConfig("n1", { role: "router", country: "JP" });
    const { container } = montar();

    fireEvent.change(screen.getByLabelText("País de la neurona"), { target: { value: "JP" } });

    const regionLora = screen.getByLabelText("Región LoRa de la neurona") as HTMLSelectElement;
    expect(regionLora.value).toBe("JP");

    const regionWifi = screen.getByLabelText("Región Wi-Fi de la neurona") as HTMLSelectElement;
    expect(regionWifi.value).toBe("JP");
  });

  test("ES cambia las regiones a EU_868/EU", () => {
    setNetworkConfig("n1", { role: "router", country: "ES" });
    const { container } = montar();

    fireEvent.change(screen.getByLabelText("País de la neurona"), { target: { value: "ES" } });

    const regionLora = screen.getByLabelText("Región LoRa de la neurona") as HTMLSelectElement;
    expect(regionLora.value).toBe("EU_868");

    const regionWifi = screen.getByLabelText("Región Wi-Fi de la neurona") as HTMLSelectElement;
    expect(regionWifi.value).toBe("EU");
  });
});