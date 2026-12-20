// @vitest-environment jsdom
/**
 * REV1220-1 · Elegir la región LoRa en el selector queda marcado «a mano» y sobrevive a volver a montar el panel; elegir
 * país pone la región del país y quita la marca.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { RadiosAntenasPanel } from "@/components/network/radios-antenas-panel";
import type { LecturasEspectroEstado } from "@/components/network/radios/tipos-ui";
import { getNetworkConfig, setNetworkConfig } from "@/lib/network/neuron-network";

const VACIO: LecturasEspectroEstado = { lecturas: [], version: 1, ahora: 1_800_000_000_000, fuentes: [] };
const sinLecturas = () => VACIO;

beforeEach(() => { vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); try { localStorage.clear(); } catch { /* noop */ } });

describe("RadiosAntenasPanel · región LoRa elegida a mano", () => {
  test("Argentina + EU_868 elegido a mano sigue en EU_868 al volver a montar el panel", () => {
    setNetworkConfig("n1", { country: "AR" });
    const r1 = render(<RadiosAntenasPanel neuronId="n1" useLecturas={sinLecturas} aparato={{ zona: "Etc/UTC", idioma: "es" }} />);
    expect((screen.getByLabelText("Región LoRa") as HTMLSelectElement).value).toBe("ANZ");
    fireEvent.change(screen.getByLabelText("Región LoRa"), { target: { value: "EU_868" } });
    const guardado = getNetworkConfig("n1").radios as { regionLoraAMano?: boolean; config: { regionLora: string } };
    expect(guardado.config.regionLora).toBe("EU_868");
    expect(guardado.regionLoraAMano).toBe(true);
    r1.unmount();
    for (let i = 0; i < 2; i++) {
      const r = render(<RadiosAntenasPanel neuronId="n1" useLecturas={sinLecturas} aparato={{ zona: "Etc/UTC", idioma: "es" }} />);
      expect((screen.getByLabelText("Región LoRa") as HTMLSelectElement).value).toBe("EU_868");
      r.unmount();
    }
  });

  test("elegir país vuelve a la región del país y quita la marca «a mano»", () => {
    setNetworkConfig("n1", { country: "AR" });
    render(<RadiosAntenasPanel neuronId="n1" useLecturas={sinLecturas} aparato={{ zona: "Etc/UTC", idioma: "es" }} />);
    fireEvent.change(screen.getByLabelText("Región LoRa"), { target: { value: "EU_868" } });
    fireEvent.change(screen.getByLabelText("País de la neurona"), { target: { value: "US" } });
    const guardado = getNetworkConfig("n1").radios as { regionLoraAMano?: boolean; config: { regionLora: string } };
    expect(guardado.config.regionLora).toBe("US");
    expect(guardado.regionLoraAMano).toBeFalsy();
  });
});
