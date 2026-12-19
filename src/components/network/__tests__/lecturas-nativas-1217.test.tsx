// @vitest-environment jsdom
/**
 * Prueba de regresión para RAD1217B: las lecturas reales del escaneo Wi-Fi y BLE
 * deben llegar al espectrograma.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { Espectrograma } from "@/components/network/radios/espectrograma";
import type { LecturasEspectroEstado } from "@/components/network/radios/tipos-ui";

const AHORA = 1_800_000_000_000;

describe("Regresión RAD1217B: Integración de lecturas nativas", () => {
  afterEach(cleanup);

  test("el espectrograma muestra lecturas reales de Wi-Fi con su fuente nativa", () => {
    const estado: LecturasEspectroEstado = {
      version: 1,
      ahora: AHORA,
      lecturas: [
        { frecuenciaKhz: 2_437_000, anchoKhz: 20_000, potenciaDbm: -61, fuente: "escaneo de Wi-Fi del sistema", medidoEn: AHORA - 1000, origen: "medida" },
      ],
      fuentes: [
        { id: "wifi-sistema", etiqueta: "Escaneo de Wi-Fi del sistema", estado: "con-lecturas", motivo: "ok", lecturas: 1 },
      ],
    };
    render(<Espectrograma lecturas={estado} regionLora="EU" />);
    
    expect(screen.getByTestId("espectro-cascada")).toBeTruthy();
    expect(screen.queryByTestId("sin-lecturas-espectro")).toBeNull();
    
    const resumen = screen.getByTestId("espectro-resumen").textContent ?? "";
    expect(resumen).toMatch(/visto por: escaneo de Wi-Fi del sistema/);
  });
});
