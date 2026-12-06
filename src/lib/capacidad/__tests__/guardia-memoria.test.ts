import { describe, it, expect } from "vitest";
import { evaluarCarga, puedeCargarEnParalelo, MARGEN_MINIMO_GB, Veredicto, EstadoMemoria } from "../guardia-memoria";

function memoria(total: number, libre: number, swap: number, procesos: number): EstadoMemoria {
  return { ramTotalGb: total, ramLibreGb: libre, swapUsadoGb: swap, procesosPesados: procesos };
}

describe("evaluarCarga", () => {
  it("admite cuando 8 GB total, 5 libres y modelo de 2 GB", () => {
    const estado = memoria(8, 5, 1, 1);
    const resultado = evaluarCarga(estado, 2);
    expect(resultado.veredicto).toBe("admitir");
    expect(resultado.holguraGb).toBeCloseTo(1.5, 2);
  });

  it("espera por el margen cuando 8 GB con 2 libres y modelo de 2 GB", () => {
    const estado = memoria(8, 2, 1, 1);
    const resultado = evaluarCarga(estado, 2);
    expect(resultado.veredicto).toBe("esperar");
    expect(resultado.motivo).toContain("margen");
  });

  it("cede a la malla cuando 8 GB con 1 libre, modelo de 4 GB y swap de 3 GB", () => {
    const estado = memoria(8, 1, 3, 1);
    const resultado = evaluarCarga(estado, 4);
    expect(resultado.veredicto).toBe("ceder-a-la-malla");
  });

  it("espera con holgura 0 y motivo 'estado inválido' cuando ramLibreGb es NaN", () => {
    const estado = memoria(8, NaN, 1, 1) as unknown as EstadoMemoria;
    const resultado = evaluarCarga(estado, 2);
    expect(resultado.veredicto).toBe("esperar");
    expect(resultado.holguraGb).toBe(0);
    expect(resultado.motivo).toBe("estado inválido");
  });

  it("calcula holgura a dos decimales", () => {
    const estado = memoria(8, 4.333, 1, 1);
    const resultado = evaluarCarga(estado, 2);
    expect(resultado.holguraGb).toBeCloseTo(0.83, 2);
  });
});

describe("puedeCargarEnParalelo", () => {
  it("devuelve true con dos copias que caben y procesosPesados menor que 3", () => {
    const estado = memoria(8, 6, 1, 2);
    const resultado = puedeCargarEnParalelo(estado, 2, 2);
    expect(resultado).toBe(true);
  });

  it("devuelve false cuando procesosPesados es 3", () => {
    const estado = memoria(8, 5, 1, 3);
    const resultado = puedeCargarEnParalelo(estado, 2, 2);
    expect(resultado).toBe(false);
  });

  it("devuelve false con copias 0", () => {
    const estado = memoria(8, 5, 1, 1);
    const resultado = puedeCargarEnParalelo(estado, 2, 0);
    expect(resultado).toBe(false);
  });

  it("devuelve false con copias 5", () => {
    const estado = memoria(8, 5, 1, 1);
    const resultado = puedeCargarEnParalelo(estado, 2, 5);
    expect(resultado).toBe(false);
  });
});