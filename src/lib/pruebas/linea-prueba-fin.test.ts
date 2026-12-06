import { describe, it, expect } from "vitest";
import { analizarLineaPruebaFin, veredictoDesdeRegistro, type PruebaFin } from "@/lib/pruebas/linea-prueba-fin";

describe("analizarLineaPruebaFin", () => {
  it("línea válida con claves en orden estándar", () => {
    const linea = "prueba-fin id=abc123 aparato=termometro resultado=bien ms=450";
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeDefined();
    expect(resultado?.id).toBe("abc123");
    expect(resultado?.aparato).toBe("termometro");
    expect(resultado?.resultado).toBe("bien");
    expect(resultado?.ms).toBe(450);
    expect(resultado?.nota).toBeNull();
  });

  it("claves desordenadas", () => {
    const linea = "resultado=bien aparato=termometro id=abc123 ms=450";
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeDefined();
    expect(resultado?.id).toBe("abc123");
    expect(resultado?.aparato).toBe("termometro");
    expect(resultado?.resultado).toBe("bien");
    expect(resultado?.ms).toBe(450);
  });

  it("nota entre comillas con espacios", () => {
    const linea = 'prueba-fin id=abc123 aparato=termometro resultado=bien ms=450 nota="lectura alta"';
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeDefined();
    expect(resultado?.nota).toBe("lectura alta");
  });

  it("campos que faltan devuelve null", () => {
    const linea = "prueba-fin id=abc123 aparato=termometro";
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeNull();
  });

  it("resultado inválido devuelve null", () => {
    const linea = "prueba-fin id=abc123 aparato=termometro resultado=excelente ms=450";
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeNull();
  });

  it("ms negativo devuelve null", () => {
    const linea = "prueba-fin id=abc123 aparato=termometro resultado=bien ms=-10";
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeNull();
  });

  it("ms decimal devuelve null", () => {
    const linea = "prueba-fin id=abc123 aparato=termometro resultado=bien ms=45.5";
    const resultado = analizarLineaPruebaFin(linea);
    expect(resultado).toBeNull();
  });

  it("registro mezclado con líneas del conductor y otros aparatos", () => {
    const texto = "Hola conductor\nprueba-fin id=x1 aparato=termometro resultado=bien ms=100\nprueba-fin id=x2 aparato=otro resultado=mal ms=200\notra línea\n";
    const resultado = veredictoDesdeRegistro(texto, "termometro");
    expect(resultado).toBeDefined();
    expect(resultado?.aparato).toBe("termometro");
    expect(resultado?.resultado).toBe("bien");
    expect(resultado?.ms).toBe(100);
  });

  it("varias líneas válidas y se queda la última", () => {
    const texto = "prueba-fin id=a1 aparato=termometro resultado=bien ms=100\nprueba-fin id=b1 aparato=termometro resultado=mal ms=200\nprueba-fin id=c1 aparato=termometro resultado=parcial ms=300";
    const resultado = veredictoDesdeRegistro(texto, "termometro");
    expect(resultado).toBeDefined();
    expect(resultado?.id).toBe("c1");
    expect(resultado?.aparato).toBe("termometro");
    expect(resultado?.resultado).toBe("parcial");
    expect(resultado?.ms).toBe(300);
  });
});

describe("veredictoDesdeRegistro", () => {
  it("línea que no empieza por prueba-fin devuelve null", () => {
    const linea = "Hola mundo";
    const resultado = veredictoDesdeRegistro(linea, "termometro");
    expect(resultado).toBeNull();
  });

  it("aparato que no coincide devuelve null", () => {
    const texto = "prueba-fin id=x1 aparato=termometro resultado=bien ms=100\nprueba-fin id=y1 aparato=otro resultado=mal ms=200";
    const resultado = veredictoDesdeRegistro(texto, "termometro");
    expect(resultado).toBeDefined();
    expect(resultado?.aparato).toBe("termometro");
    expect(resultado?.id).toBe("x1");
  });
});