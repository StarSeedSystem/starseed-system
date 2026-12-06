import { describe, expect, it } from "vitest";
import {
  agruparPorFamilia,
  pruebasDeNeurona,
  pruebasSinManos,
  resumirCatalogo,
  type PruebaCatalogo,
} from "./resumen-catalogo";

const catalogo: PruebaCatalogo[] = [
  { id: "P001", familia: "Fuerza", quienPuede: ["Neurona-A", "Neurona-B"], requiereManos: true },
  { id: "P002", familia: "Fuerza", quienPuede: ["Neurona-A"], requiereManos: true },
  { id: "P003", familia: "Fuerza", quienPuede: ["Neurona-C"], requiereManos: false },
  { id: "P004", familia: "Agilidad", quienPuede: ["Neurona-A", "Neurona-C"], requiereManos: undefined },
  { id: "P005", familia: "Agilidad", quienPuede: ["Neurona-B"], requiereManos: true },
  { id: "P006", familia: "Inteligencia", quienPuede: [], requiereManos: false },
  { id: "P007", familia: "Inteligencia", quienPuede: ["Neurona-A"], requiereManos: undefined },
  { id: "P002", familia: "Fuerza", quienPuede: ["Neurona-A"], requiereManos: true },
];

describe("agruparPorFamilia", () => {
  it("cuenta pruebas por familia", () => {
    const resultado = agruparPorFamilia(catalogo);
    expect(resultado).toEqual({ Fuerza: 4, Agilidad: 2, Inteligencia: 2 });
  });

  it("devuelve objeto vacío para catálogo vacío", () => {
    expect(agruparPorFamilia([])).toEqual({});
  });
});

describe("pruebasDeNeurona", () => {
  it("filtra pruebas que la neurona puede hacer", () => {
    const resultado = pruebasDeNeurona(catalogo, "Neurona-A");
    expect(resultado.length).toBeGreaterThan(0);
    expect(resultado.every((p) => p.quienPuede.includes("Neurona-A"))).toBe(true);
  });

  it("devuelve vacío si la neurona no puede hacer ninguna prueba", () => {
    expect(pruebasDeNeurona(catalogo, "Neurona-Z")).toEqual([]);
  });

  it("devuelve vacío para catálogo vacío", () => {
    expect(pruebasDeNeurona([], "Neurona-A")).toEqual([]);
  });
});

describe("pruebasSinManos", () => {
  it("filtra pruebas con requiereManos distinto de true", () => {
    const resultado = pruebasSinManos(catalogo);
    expect(resultado.every((p) => p.requiereManos !== true)).toBe(true);
  });

  it("devuelve vacío para catálogo vacío", () => {
    expect(pruebasSinManos([])).toEqual([]);
  });
});

describe("resumirCatalogo", () => {
  it("calcula total, familias, sinManos, huerfanas y duplicadas", () => {
    const resultado = resumirCatalogo(catalogo);
    expect(resultado.total).toBe(8);
    expect(resultado.familias).toBe(3);
    expect(resultado.sinManos).toBe(4);
    expect(resultado.huerfanas).toEqual(["P006"]);
    expect(resultado.duplicadas).toEqual(["P002"]);
  });

  it("devuelve ceros y vacíos para catálogo vacío", () => {
    const resultado = resumirCatalogo([]);
    expect(resultado).toEqual({
      total: 0,
      familias: 0,
      sinManos: 0,
      huerfanas: [],
      duplicadas: [],
    });
  });
});

describe("inmutabilidad", () => {
  it("no muta la entrada de agruparPorFamilia", () => {
    const original = [{ id: "X1", familia: "Test", quienPuede: [] }];
    const copia = [...original];
    agruparPorFamilia(original);
    expect(original).toEqual(copia);
  });

  it("no muta la entrada de pruebasDeNeurona", () => {
    const original = [{ id: "X1", familia: "Test", quienPuede: ["N1"] }];
    const copia = JSON.parse(JSON.stringify(original));
    pruebasDeNeurona(original, "N1");
    expect(original).toEqual(copia);
  });

  it("no muta la entrada de pruebasSinManos", () => {
    const original = [{ id: "X1", familia: "Test", quienPuede: [], requiereManos: true }];
    const copia = JSON.parse(JSON.stringify(original));
    pruebasSinManos(original);
    expect(original).toEqual(copia);
  });

  it("no muta la entrada de resumirCatalogo", () => {
    const original = [{ id: "X1", familia: "Test", quienPuede: [] }];
    const copia = JSON.parse(JSON.stringify(original));
    resumirCatalogo(original);
    expect(original).toEqual(copia);
  });
});