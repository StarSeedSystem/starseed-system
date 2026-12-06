import { describe, it, expect } from "vitest";

import {
  formatearTamano,
  textoConsentimiento,
  estadoHuella,
} from "./consentimiento-descarga";

describe("formatearTamano", () => {
  it("devuelve '0 B' para 0 bytes", () => {
    expect(formatearTamano(0)).toBe("0 B");
  });

  it("devuelve bytes para valores < 1024", () => {
    expect(formatearTamano(500)).toBe("500 B");
    expect(formatearTamano(1)).toBe("1 B");
  });

  it("formatea KB con coma decimal", () => {
    expect(formatearTamano(1024)).toBe("1 KB");
    expect(formatearTamano(1536)).toBe("1,5 KB");
  });

  it("formatea MB con coma decimal", () => {
    expect(formatearTamano(1024 * 1024)).toBe("1 MB");
    expect(formatearTamano((1.5 * 1024 * 1024))).toBe("1,5 MB");
    expect(formatearTamano(676457349)).toBe("0,63 GB");
  });

  it("formatea GB con coma decimal", () => {
    expect(formatearTamano(5.99 * 1024 * 1024 * 1024)).toBe("5,99 GB");
    expect(formatearTamano(7.67 * 1024 * 1024 * 1024)).toBe("7,67 GB");
    expect(formatearTamano(0.63 * 1024 * 1024 * 1024)).toBe("0,63 GB");
  });

  it("muestra GB sin decimales cuando es entero", () => {
    const entero = 1 * 1024 * 1024 * 1024;
    expect(formatearTamano(entero)).toBe("1 GB");
  });
});

describe("textoConsentimiento", () => {
  it("genera frase clara con tamaño y licencia", () => {
    const resultado = textoConsentimiento({
      nombre: "Bonsai v1",
      bytes: 5 * 1024 * 1024 * 1024,
      licencia: "MIT",
    });
    expect(resultado).toContain("Bonsai v1");
    expect(resultado).toContain("5 GB");
    expect(resultado).toContain("MIT");
  });
});

describe("estadoHuella", () => {
  it("devuelve 'pendiente' cuando calculada es null", () => {
    expect(estadoHuella("abc123", null)).toBe("pendiente");
    expect(estadoHuella("a".repeat(64), null)).toBe("pendiente");
  });

  it("devuelve 'verificada' para huellas idénticas (case-insensitive)", () => {
    const huella = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    expect(estadoHuella(huella, huella.toUpperCase())).toBe("verificada");
    expect(estadoHuella(huella, huella)).toBe("verificada");
  });

  it("devuelve 'distinta' para huellas diferentes", () => {
    expect(estadoHuella("abc", "def")).toBe("distinta");
    expect(estadoHuella("a".repeat(64), "b".repeat(64))).toBe("distinta");
  });

  it("devuelve 'distinta' cuando la longitud no es 64", () => {
    expect(estadoHuella("short", "a".repeat(64))).toBe("distinta");
    expect(estadoHuella("a".repeat(64), "short")).toBe("distinta");
  });

  it("devuelve 'verificada' para huella en mayúsculas", () => {
    const huellaMin = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    expect(estadoHuella(huellaMin, huellaMin.toUpperCase())).toBe("verificada");
  });
});