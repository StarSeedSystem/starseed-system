import { describe, it, expect } from "vitest";
import {
  margenSeguridadGb,
  cabeEnAparato,
  elegirModelo,
  repartirPorAparato,
  type ClaseAparato,
  type ModeloLocal,
  type Aparato,
  type Reparto,
} from "../encaje-modelos";

describe("margenSeguridadGb", () => {
  it("devuelve 2 para servidor", () => {
    expect(margenSeguridadGb("servidor")).toBe(2);
  });

  it("devuelve 1 para computadora", () => {
    expect(margenSeguridadGb("computadora")).toBe(1);
  });

  it("devuelve 0.5 para telefono", () => {
    expect(margenSeguridadGb("telefono")).toBe(0.5);
  });

  it("devuelve 0.25 para web", () => {
    expect(margenSeguridadGb("web")).toBe(0.25);
  });
});

describe("cabeEnAparato", () => {
  it("respeta el margen exacto en el límite", () => {
    const aparato: Aparato = { clase: "telefono", ramLibreGb: 4.0 };
    const modelo: ModeloLocal = { id: "m1", nombre: "Modelo 1", tamanoGb: 3.5 };
    expect(cabeEnAparato(aparato, modelo)).toBe(true);
  });

  it("devuelve false cuando supera el margen por 0.01", () => {
    const aparato: Aparato = { clase: "telefono", ramLibreGb: 4.0 };
    const modelo: ModeloLocal = { id: "m1", nombre: "Modelo 1", tamanoGb: 3.51 };
    expect(cabeEnAparato(aparato, modelo)).toBe(false);
  });

  it("funciona con servidor", () => {
    const aparato: Aparato = { clase: "servidor", ramLibreGb: 10.0 };
    const modelo: ModeloLocal = { id: "m1", nombre: "Modelo 1", tamanoGb: 8.0 };
    expect(cabeEnAparato(aparato, modelo)).toBe(true);
  });

  it("funciona con web", () => {
    const aparato: Aparato = { clase: "web", ramLibreGb: 1.0 };
    const modelo: ModeloLocal = { id: "m1", nombre: "Modelo 1", tamanoGb: 0.75 };
    expect(cabeEnAparato(aparato, modelo)).toBe(true);
  });
});

describe("elegirModelo", () => {
  it("escoge el mayor que cabe y no el primero", () => {
    const aparato: Aparato = { clase: "computadora", ramLibreGb: 8.0 };
    const catalogo: readonly ModeloLocal[] = [
      { id: "m1", nombre: "Pequeño", tamanoGb: 2.0 },
      { id: "m2", nombre: "Mediano", tamanoGb: 5.0 },
      { id: "m3", nombre: "Grande", tamanoGb: 6.0 },
    ];
    const resultado = elegirModelo(aparato, catalogo);
    expect(resultado?.id).toBe("m3");
  });

  it("devuelve null con catálogo vacío", () => {
    const aparato: Aparato = { clase: "computadora", ramLibreGb: 8.0 };
    const catalogo: readonly ModeloLocal[] = [];
    expect(elegirModelo(aparato, catalogo)).toBeNull();
  });

  it("devuelve null cuando no cabe ninguno", () => {
    const aparato: Aparato = { clase: "telefono", ramLibreGb: 2.0 };
    const catalogo: readonly ModeloLocal[] = [
      { id: "m1", nombre: "Grande", tamanoGb: 3.0 },
    ];
    expect(elegirModelo(aparato, catalogo)).toBeNull();
  });

  it("con empate de tamanoGb gana el primero del catálogo", () => {
    const aparato: Aparato = { clase: "computadora", ramLibreGb: 8.0 };
    const catalogo: readonly ModeloLocal[] = [
      { id: "m1", nombre: "Primero", tamanoGb: 5.0 },
      { id: "m2", nombre: "Segundo", tamanoGb: 5.0 },
    ];
    const resultado = elegirModelo(aparato, catalogo);
    expect(resultado?.id).toBe("m1");
  });
});

describe("repartirPorAparato", () => {
  it("deja en remoto al aparato sin modelo y conserva el orden", () => {
    const aparatos: readonly Aparato[] = [
      { clase: "computadora", ramLibreGb: 8.0 },
      { clase: "telefono", ramLibreGb: 2.0 },
      { clase: "servidor", ramLibreGb: 16.0 },
    ];
    const catalogo: readonly ModeloLocal[] = [
      { id: "m1", nombre: "Modelo 1", tamanoGb: 5.0 },
    ];
    const resultado = repartirPorAparato(aparatos, catalogo);
    expect(resultado).toHaveLength(3);
    expect(resultado[0].ejecucion).toBe("local");
    expect(resultado[0].modeloId).toBe("m1");
    expect(resultado[1].ejecucion).toBe("remoto");
    expect(resultado[1].modeloId).toBeNull();
    expect(resultado[2].ejecucion).toBe("local");
    expect(resultado[2].modeloId).toBe("m1");
  });

  it("no muta el catálogo de entrada", () => {
    const aparatos: readonly Aparato[] = [
      { clase: "computadora", ramLibreGb: 8.0 },
    ];
    const catalogo: ModeloLocal[] = [
      { id: "m1", nombre: "Modelo 1", tamanoGb: 5.0 },
    ];
    repartirPorAparato(aparatos, catalogo);
    expect(catalogo).toHaveLength(1);
    expect(catalogo[0].id).toBe("m1");
  });
});

describe("caso de coma flotante", () => {
  it("0.1 + 0.2 no debe colar un modelo que no cabe", () => {
    const aparato: Aparato = { clase: "web", ramLibreGb: 0.54 };
    const modelo: ModeloLocal = { id: "m1", nombre: "Modelo 1", tamanoGb: 0.1 + 0.2 };
    expect(cabeEnAparato(aparato, modelo)).toBe(false);
  });
});