// @vitest-environment jsdom
/**
 * RouterCenter + sección «Radios por antena» (RADUI1216): la pestaña Router sigue mostrando lo de siempre
 * y suma la sección nueva, sin tocar red ni Supabase (el lector de espectro va simulado con un vacío honesto).
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@/components/network/use-lecturas-espectro", () => {
  const vacio = { lecturas: [], version: 1, ahora: 1_800_000_000_000, fuentes: [{ id: "x", etiqueta: "Prueba", estado: "no-disponible", motivo: "sin fuente en la prueba", lecturas: 0 }] };
  return { useLecturasEspectro: () => vacio };
});

import { RouterCenter } from "@/components/network/router-center";
import { getNetworkConfig } from "@/lib/network/neuron-network";

afterEach(() => {
  cleanup();
  try { localStorage.clear(); } catch { /* noop */ }
});

describe("RouterCenter con radios por antena", () => {
  test("sigue mostrando lo anterior y suma la sección de radios, en automático y sin lecturas", () => {
    render(<RouterCenter neuronId="n-prueba" />);
    expect(screen.getByText("Routers de la malla")).toBeTruthy();
    expect(screen.getByTestId("radios-antenas-panel")).toBeTruthy();
    expect(screen.getByTestId("interruptor-detector").getAttribute("aria-checked")).toBe("true");
    expect(screen.getByTestId("sin-lecturas-espectro").textContent).toContain("Sin lecturas reales de espectro en este aparato");
  });

  test("las antenas del inventario de la pestaña aparecen como tarjetas y los datos viejos de la neurona se conservan", () => {
    localStorage.setItem("starseed.network.roles.v1", JSON.stringify({ "n-prueba": { role: "router", lanCidr: "10.0.0.0/24" } }));
    localStorage.setItem("starseed.network.antennas.v1", JSON.stringify([{ id: "a9", kind: "wifi-ap", label: "AP del salón", band: "5 GHz" }]));
    render(<RouterCenter neuronId="n-prueba" />);
    expect(screen.getByLabelText("Antena AP del salón")).toBeTruthy();
    fireEvent.click(screen.getByTestId("interruptor-detector"));
    const cfg = getNetworkConfig("n-prueba");
    expect(cfg.role).toBe("router");
    expect(cfg.lanCidr).toBe("10.0.0.0/24");
    expect((cfg.radios as { detectorActivo: boolean }).detectorActivo).toBe(false);
  });
});
