import { describe, it, expect } from "vitest";
import { repartirModelo, type Censo, type Aparato } from "../reparto-por-aparato";

describe("repartirModelo", () => {
  it("servidor de 24 GB con 18 libres elige 27B", () => {
    const censo: Censo = { ramTotalGb: 24, ramLibreGb: 18, tipo: "servidor" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("Ternary Bonsai 2.5 27B");
    expect(resultado.local).toBe(true);
  });

  it("servidor de 12 GB con 5,8 libres elige 9B", () => {
    const censo: Censo = { ramTotalGb: 12, ramLibreGb: 5.8, tipo: "servidor" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("Ternary Bonsai 2 9B");
    expect(resultado.local).toBe(true);
  });

  it("computadora de 8 GB con 2,5 libres elige 4B", () => {
    const censo: Censo = { ramTotalGb: 8, ramLibreGb: 2.5, tipo: "computadora" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("Ternary Bonsai 2 4B");
    expect(resultado.local).toBe(true);
  });

  it("móvil de 3 GB con 1 GB elige 2B", () => {
    const censo: Censo = { ramTotalGb: 3, ramLibreGb: 1, tipo: "movil" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("Ternary Bonsai 2 2B");
    expect(resultado.local).toBe(true);
  });

  it("web con 0,4 libres elige 1.7B ONNX", () => {
    const censo: Censo = { ramTotalGb: 0.5, ramLibreGb: 0.4, tipo: "web" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("Ternary Bonsai 1.7B ONNX");
    expect(resultado.local).toBe(true);
  });

  it("servidor con 0,2 libres devuelve remoto", () => {
    const censo: Censo = { ramTotalGb: 8, ramLibreGb: 0.2, tipo: "servidor" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("remoto");
    expect(resultado.local).toBe(false);
    expect(resultado.motivo).toBe("sin memoria suficiente para modelo local");
  });

  it("censo con ramLibreGb negativo devuelve remoto con motivo 'censo inválido'", () => {
    const censo: Censo = { ramTotalGb: 8, ramLibreGb: -1, tipo: "servidor" };
    const resultado = repartirModelo(censo);
    expect(resultado.modelo).toBe("remoto");
    expect(resultado.local).toBe(false);
    expect(resultado.motivo).toBe("censo inválido");
  });

  it("repartirModelo no muta el censo recibido", () => {
    const censo: Censo = { ramTotalGb: 24, ramLibreGb: 18, tipo: "servidor" };
    const censoOriginal = { ...censo };
    repartirModelo(censo);
    expect(censo).toEqual(censoOriginal);
  });
});