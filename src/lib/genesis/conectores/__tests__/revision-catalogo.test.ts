import { describe, it, expect } from "vitest";
import { marcarRevision, contarEstados } from "../revision-catalogo";
import { OpcionCatalogo } from "../catalogo-opciones";

const hoy = "2025-01-15";

describe("marcarRevision", () => {
  it("debe devolver sin-verificar cuando no hay fecha para la opción", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = {};
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: null,
        estado: "sin-verificar",
        diasDesde: null,
        texto: "Sin verificar todavía."
      }
    ]);
  });

  it("debe devolver sin-verificar cuando la fecha está mal formada", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = { a: "malformed" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: null,
        estado: "sin-verificar",
        diasDesde: null,
        texto: "Sin verificar todavía."
      }
    ]);
  });

  it("debe devolver sin-verificar cuando la fecha es futura", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = { a: "2025-01-20" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: null,
        estado: "sin-verificar",
        diasDesde: null,
        texto: "Fecha no válida."
      }
    ]);
  });

  it("debe devolver al-dia cuando la fecha está dentro de maxDias", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = { a: "2025-01-10" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: "2025-01-10",
        estado: "al-dia",
        diasDesde: 5,
        texto: "Verificado 5 días."
      }
    ]);
  });

  it("debe devolver al-dia con singular '1 día' cuando la fecha es ayer", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = { a: "2025-01-14" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: "2025-01-14",
        estado: "al-dia",
        diasDesde: 1,
        texto: "Verificado 1 día."
      }
    ]);
  });

  it("debe devolver a-revisar cuando la fecha es mayor a maxDias", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = { a: "2024-10-01" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: "2024-10-01",
        estado: "a-revisar",
        diasDesde: 106,
        texto: "106 días de la última comprobación; conviene revisarla."
      }
    ]);
  });

  it("debe devolver al-dia cuando la fecha es exactamente maxDias (90 días)", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    // 90 días antes del 2025-01-15 sería approx 2024-10-17
    const fechas: Record<string, string> = { a: "2024-10-17" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: "2024-10-17",
        estado: "al-dia",
        diasDesde: 90,
        texto: "Verificado 90 días."
      }
    ]);
  });

  it("debe devolver a-revisar cuando la fecha es un día más de maxDias", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "a", nombre: "A", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    // 91 días antes del 2025-01-15
    const fechas: Record<string, string> = { a: "2024-10-16" };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado).toEqual([
      {
        id: "a",
        verificado: "2024-10-16",
        estado: "a-revisar",
        diasDesde: 91,
        texto: "91 días de la última comprobación; conviene revisarla."
      }
    ]);
  });

  it("debe mantener el mismo orden que las opciones", () => {
    const opciones: OpcionCatalogo[] = [
      { id: "primera", nombre: "Primera", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" },
      { id: "segunda", nombre: "Segunda", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" },
      { id: "tercera", nombre: "Tercera", tipo: "modelo", papeles: [], gratis: null, requiereCuenta: false, enlaceAlta: null, enlaceClave: null, variables: [], privacidad: "desconocida", licencia: null, verificado: null, fuente: "test" }
    ];
    const fechas: Record<string, string> = {
      primera: "2025-01-10",
      tercera: "2024-10-01"
    };
    const resultado = marcarRevision(opciones, fechas, hoy);
    expect(resultado[0].estado).toBe("al-dia");
    expect(resultado[1].estado).toBe("sin-verificar");
    expect(resultado[2].estado).toBe("a-revisar");
  });
});

describe("contarEstados", () => {
  it("debe contar los estados correctamente", () => {
    const filas: { estado: "al-dia" | "a-revisar" | "sin-verificar" }[] = [
      { estado: "al-dia" },
      { estado: "a-revisar" },
      { estado: "sin-verificar" },
      { estado: "al-dia" },
      { estado: "a-revisar" },
      { estado: "a-revisar" }
    ];
    const resultado = contarEstados(filas);
    expect(resultado).toEqual({
      alDia: 2,
      aRevisar: 3,
      sinVerificar: 1
    });
  });

  it("debe devolver ceros cuando el array está vacío", () => {
    const resultado = contarEstados([]);
    expect(resultado).toEqual({
      alDia: 0,
      aRevisar: 0,
      sinVerificar: 0
    });
  });
});