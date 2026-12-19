// @vitest-environment jsdom
/**
 * RAD1217A: la región de radios sale del país real de la neurona y el país se puede elegir.
 * Sin red ni disco del usuario: lecturas inyectadas y `localStorage` limpio en cada prueba.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RadiosAntenasPanel } from "@/components/network/radios-antenas-panel";
import type { LecturasEspectroEstado } from "@/components/network/radios/tipos-ui";
import { getNetworkConfig } from "@/lib/network/neuron-network";
import { paisDelAparato, regionesPorPais } from "@/lib/network/radios";

const VACIO: LecturasEspectroEstado = { lecturas: [], version: 1, ahora: 1_800_000_000_000, fuentes: [] };
const sinLecturas = () => VACIO;

beforeEach(() => { vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); try { localStorage.clear(); } catch { /* noop */ } });

describe("país del aparato", () => {
  test("México deduce LoRa US 902–928 y Wi-Fi US", () => {
    expect(paisDelAparato("America/Mexico_City", "es-ES")).toBe("MX");
    expect(regionesPorPais("MX")).toMatchObject({ regionLora: "US", regionWifi: "US", conocida: true });
  });
  test("sin zona conocida usa la región del idioma; sin nada queda sin país", () => {
    expect(paisDelAparato("Etc/UTC", "es-MX")).toBe("MX");
    expect(paisDelAparato("Etc/UTC", "es")).toBeUndefined();
  });
});

describe("RadiosAntenasPanel · país", () => {
  test("sin país guardado, el panel lo deduce del aparato y no sale «EU 868»", () => {
    render(<RadiosAntenasPanel neuronId="n1" useLecturas={sinLecturas} aparato={{ zona: "America/Mexico_City", idioma: "es-MX" }} />);
    expect((screen.getByLabelText("País de la neurona") as HTMLSelectElement).value).toBe("MX");
    expect((screen.getByLabelText("Región LoRa") as HTMLSelectElement).value).toBe("US");
    expect((screen.getByLabelText("Región Wi-Fi") as HTMLSelectElement).value).toBe("US");
  });
  test("aparato sin país: el selector queda vacío y se dice", () => {
    render(<RadiosAntenasPanel neuronId="n1" useLecturas={sinLecturas} aparato={{ zona: "Etc/UTC", idioma: "es" }} />);
    expect((screen.getByLabelText("País de la neurona") as HTMLSelectElement).value).toBe("");
    expect(screen.getByTestId("aviso-sin-pais")).toBeTruthy();
  });
  test("elegir otro país guarda `country` y cambia las regiones", () => {
    render(<RadiosAntenasPanel neuronId="n1" useLecturas={sinLecturas} aparato={{ zona: "America/Mexico_City", idioma: "es-MX" }} />);
    fireEvent.change(screen.getByLabelText("País de la neurona"), { target: { value: "ES" } });
    expect(getNetworkConfig("n1").country).toBe("ES");
    expect((screen.getByLabelText("Región LoRa") as HTMLSelectElement).value).toBe("EU_868");
    expect((screen.getByLabelText("Región Wi-Fi") as HTMLSelectElement).value).toBe("EU");
  });
});
