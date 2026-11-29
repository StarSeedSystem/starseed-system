import { describe, expect, it } from "vitest";
import {
  componerSobre,
  contraste,
  FONDO_REFERENCIA,
  leerColor,
  resolverSeleccion,
  SELECCION_DEFECTO,
  seleccionVisible,
} from "../validar-color";

describe("leerColor", () => {
  it("entiende hex, rgb, rgba y hsl", () => {
    expect(leerColor("#fff")).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(leerColor("#0A0F1D")).toEqual({ r: 10, g: 15, b: 29, a: 1 });
    expect(leerColor("rgba(0, 127, 255, 0.42)")).toEqual({ r: 0, g: 127, b: 255, a: 0.42 });
    expect(leerColor("rgb(10 20 30 / 50%)")?.a).toBeCloseTo(0.5);
    expect(leerColor("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0, a: 1 });
  });

  it("vacío, transparent o basura dan null", () => {
    for (const v of ["", "  ", "transparent", "azul", "rgb(1,2)", null, undefined]) {
      expect(leerColor(v as string | null | undefined)).toBeNull();
    }
  });
});

describe("contraste", () => {
  it("blanco sobre negro es 21 y igual sobre igual es 1", () => {
    expect(contraste({ r: 255, g: 255, b: 255 }, { r: 0, g: 0, b: 0 })).toBeCloseTo(21, 0);
    expect(contraste({ r: 9, g: 9, b: 9 }, { r: 9, g: 9, b: 9 })).toBe(1);
  });
  it("componerSobre mezcla por alfa", () => {
    expect(componerSobre({ r: 0, g: 0, b: 0, a: 0.5 }, { r: 255, g: 255, b: 255 }).r).toBeCloseTo(127.5);
  });
});

describe("los colores por defecto ya cumplen 3:1 en claro y oscuro", () => {
  it("claro", () => {
    expect(
      seleccionVisible(SELECCION_DEFECTO.claro.fondo, SELECCION_DEFECTO.claro.texto, FONDO_REFERENCIA.claro),
    ).toBe(true);
  });
  it("oscuro", () => {
    expect(
      seleccionVisible(SELECCION_DEFECTO.oscuro.fondo, SELECCION_DEFECTO.oscuro.texto, FONDO_REFERENCIA.oscuro),
    ).toBe(true);
  });
});

describe("resolverSeleccion", () => {
  it("vacío o transparente: usa el color por defecto del tema", () => {
    expect(resolverSeleccion("", "", true)).toEqual({ ...SELECCION_DEFECTO.oscuro, personalizada: false });
    expect(resolverSeleccion("transparent", "#fff", false).fondo).toBe(SELECCION_DEFECTO.claro.fondo);
  });

  it("casi igual al fondo: lo rechaza", () => {
    const casiFondo = "rgb(12, 17, 31)"; // el fondo oscuro de referencia, apenas distinto
    expect(resolverSeleccion(casiFondo, "#ffffff", true).personalizada).toBe(false);
  });

  it("el azul tenue de antes (0.42 de alfa) no pasaba en oscuro y ahora se sustituye", () => {
    expect(seleccionVisible("rgba(0, 127, 255, 0.42)", "#ffffff", FONDO_REFERENCIA.oscuro)).toBe(false);
    expect(resolverSeleccion("rgba(0, 127, 255, 0.42)", "#ffffff", true).personalizada).toBe(false);
  });

  it("un color propio que sí se ve se respeta", () => {
    const r = resolverSeleccion("rgba(200, 40, 120, 0.9)", "#ffffff", true);
    expect(r.personalizada).toBe(true);
    expect(r.fondo).toBe("rgba(200, 40, 120, 0.9)");
  });

  it("un color propio con texto ilegible se sustituye", () => {
    expect(resolverSeleccion("rgba(255, 255, 0, 1)", "#ffffff", true).personalizada).toBe(false);
  });

  it("usa el fondo medido, no el de referencia", () => {
    // Fondo medido casi igual a la marca azul: ya no se distingue.
    const fondo = { r: 56, g: 152, b: 255 };
    expect(resolverSeleccion("rgba(56, 152, 255, 0.7)", "#ffffff", true, fondo).personalizada).toBe(false);
  });
});
