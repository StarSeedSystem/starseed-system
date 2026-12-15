import { describe, it, expect } from "vitest";
import {
  marcarRevision,
  contarEstados,
  ResultadoRevision,
} from "../revision-catalogo";
import { OpcionCatalogo } from "../catalogo-opciones";

describe("marcarRevision", () => {
  const opciones: OpcionCatalogo[] = [
    { id: "op1", nombre: "Opción 1", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "local", licencia: null, verificado: null, fuente: "test" },
    { id: "op2", nombre: "Opción 2", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "local", licencia: null, verificado: null, fuente: "test" },
  ];

  it("devuelve sin-verificar cuando no hay fecha", () => {
    const fechas: Record<string, string> = {};
    const resultado = marcarRevision(opciones, fechas, "2026-12-15", 90);

    expect(resultado[0]).toEqual({
      id: "op1",
      verificado: null,
      estado: "sin-verificar",
      diasDesde: null,
      texto: "Sin verificar todavía.",
    });
  });

  it("devuelve sin-verificar cuando la fecha está mal formada", () => {
    const fechas = { op1: "2026/12/15" };
    const resultado = marcarRevision(opciones, fechas, "2026-12-15", 90);

    expect(resultado[0].estado).toBe("sin-verificar");
    expect(resultado[0].texto).toBe("Sin verificar todavía.");
  });

  it("devuelve sin-verificar cuando la fecha está en el futuro", () => {
    const fechas = { op1: "2027-01-01" };
    const resultado = marcarRevision(opciones, fechas, "2026-12-15", 90);

    expect(resultado[0].estado).toBe("sin-verificar");
    expect(resultado[0].texto).toBe("Sin verificar todavía.");
  });

  it("marca como al-dia cuando la fecha está dentro del límite", () => {
    const fechas = { op1: "2026-12-01" };
    const resultado = marcarRevision(opciones, fechas, "2026-12-15", 90);

    expect(resultado[0].estado).toBe("al-dia");
    expect(resultado[0].verificado).toBe("2026-12-01");
    expect(resultado[0].diasDesde).toBe(14);
    expect(resultado[0].texto).toBe("Verificado hace 14 días.");
  });

  it("marca como a-revisar cuando la fecha excede el límite", () => {
    const fechas = { op1: "2026-09-01" };
    const resultado = marcarRevision(opciones, fechas, "2026-12-15", 90);

    expect(resultado[0].estado).toBe("a-revisar");
    expect(resultado[0].diasDesde).toBe(105);
    expect(resultado[0].texto).toBe(
      "Hace 105 días de la última comprobación; conviene revisarla."
    );
  });

  it("usa singular cuando son 1 día", () => {
    const fechas = { op1: "2026-12-14" };
    const resultado = marcarRevision(opciones, fechas, "2026-12-15", 90);

    expect(resultado[0].diasDesde).toBe(1);
    expect(resultado[0].texto).toBe("Verificado hace 1 día.");
  });
});

describe("contarEstados", () => {
  it("cuenta correctamente los estados", () => {
    const filas: ResultadoRevision[] = [
      { id: "a", verificado: "2026-12-01", estado: "al-dia", diasDesde: 14, texto: "" },
      { id: "b", verificado: "2026-09-01", estado: "a-revisar", diasDesde: 106, texto: "" },
      { id: "c", verificado: null, estado: "sin-verificar", diasDesde: null, texto: "" },
      { id: "d", verificado: "2026-12-10", estado: "al-dia", diasDesde: 5, texto: "" },
      { id: "e", verificado: "2026-08-01", estado: "a-revisar", diasDesde: 136, texto: "" },
    ];

    const resultado = contarEstados(filas);

    expect(resultado.alDia).toBe(2);
    expect(resultado.aRevisar).toBe(2);
    expect(resultado.sinVerificar).toBe(1);
  });

  it("devuelve ceros para array vacío", () => {
    const resultado = contarEstados([]);

    expect(resultado).toEqual({ alDia: 0, aRevisar: 0, sinVerificar: 0 });
  });
});