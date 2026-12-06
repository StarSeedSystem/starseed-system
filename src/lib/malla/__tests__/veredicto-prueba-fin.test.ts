import { describe, it, expect } from "vitest";
import { veredictoPruebaFin, LineaRegistro } from "../veredicto-prueba-fin";

describe("veredictoPruebaFin", () => {
  it("retorna sin-veredicto con lista vacía", () => {
    const resultado = veredictoPruebaFin([], "aparato-A", "PR1");
    expect(resultado.estado).toBe("sin-veredicto");
    expect(resultado.motivo).toBe("No se encontró línea de prueba-fin válida");
  });

  it("ignora el conductor y toma la última línea del aparato controlado", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "conductor", texto: "prueba-fin PR1 ok empezó" },
      { aparato: "aparato-A", texto: "prueba-fin PR1 ok iniciando" },
      { aparato: "aparato-A", texto: "prueba-fin PR1 fallo error crítico" },
      { aparato: "aparato-B", texto: "prueba-fin PR1 ok distinto" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("mal");
    expect(resultado.motivo).toBe("error crítico");
  });

  it("no cuenta id de otra prueba", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR2 ok distinto" },
      { aparato: "aparato-A", texto: "prueba-fin PR1 ok correcto" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("bien");
    expect(resultado.motivo).toBe("correcto");
  });

  it("línea mal formada da sin-veredicto", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR1 error" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("sin-veredicto");
    expect(resultado.motivo).toBe("Línea mal formada: se esperaba 'ok' o 'fallo'");
  });

  it("última línea gana, aunque haya líneas posteriores de otro aparato", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR1 ok inicial" },
      { aparato: "aparato-B", texto: "prueba-fin PR1 ok distinto" },
      { aparato: "aparato-B", texto: "prueba-fin PR1 fallo otro" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("bien");
    expect(resultado.motivo).toBe("inicial");
  });

  it("ok con detalle opcional", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR1 ok detalle adicional" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("bien");
    expect(resultado.motivo).toBe("detalle adicional");
  });

  it("fallo con detalle opcional", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR1 fallo falla detectada" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("mal");
    expect(resultado.motivo).toBe("falla detectada");
  });

  it("ok sin detalle usa motivo por defecto", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR1 ok" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("bien");
    expect(resultado.motivo).toBe("Correcto");
  });

  it("fallo sin detalle usa motivo por defecto", () => {
    const lineas: LineaRegistro[] = [
      { aparato: "aparato-A", texto: "prueba-fin PR1 fallo" },
    ];
    const resultado = veredictoPruebaFin(lineas, "aparato-A", "PR1");
    expect(resultado.estado).toBe("mal");
    expect(resultado.motivo).toBe("Fallo");
  });
});
