import { describe, it, expect } from "vitest";
import { enlaceSeguro } from "@/lib/library/enlace-seguro";

describe("enlaceSeguro", () => {
  it("acepta https externos", () => {
    expect(enlaceSeguro("https://starseed-os.vercel.app/x")).toBe("https://starseed-os.vercel.app/x");
  });

  it("acepta http, correo y archivos abiertos en el navegador: son enlaces normales", () => {
    expect(enlaceSeguro("http://localhost:3000/a")).toBe("http://localhost:3000/a");
    expect(enlaceSeguro("http://ejemplo.com/a")).toBe("http://ejemplo.com/a");
    expect(enlaceSeguro("mailto:hola@ejemplo.com")).toBe("mailto:hola@ejemplo.com");
    expect(enlaceSeguro("blob:https://ejemplo.com/1234")).toBe("blob:https://ejemplo.com/1234");
  });

  it("acepta rutas internas de una sola barra", () => {
    expect(enlaceSeguro("/biblioteca/app")).toBe("/biblioteca/app");
  });

  it("rechaza protocolos peligrosos y rutas protocolo-relativas", () => {
    expect(enlaceSeguro("javascript:alert(1)")).toBeUndefined();
    expect(enlaceSeguro("JavaScript:alert(1)")).toBeUndefined();
    expect(enlaceSeguro("data:text/html,hola")).toBeUndefined();
    expect(enlaceSeguro("//otro-sitio.com")).toBeUndefined();
    expect(enlaceSeguro("/\\otro-sitio.com")).toBeUndefined();
  });

  it("corrige los espacios y rechaza los caracteres de control", () => {
    expect(enlaceSeguro("https://ejemplo.com/con espacio.pdf")).toBe("https://ejemplo.com/con%20espacio.pdf");
    expect(enlaceSeguro("/archivos/mi guia.pdf")).toBe("/archivos/mi%20guia.pdf");
    expect(enlaceSeguro("https://ejemplo.com/a\u0000b")).toBeUndefined();
    expect(enlaceSeguro("java\tscript:alert(1)")).toBeUndefined();
  });

  it("rechaza entradas vacías o que no son cadena", () => {
    expect(enlaceSeguro("")).toBeUndefined();
    expect(enlaceSeguro(null)).toBeUndefined();
    expect(enlaceSeguro(undefined)).toBeUndefined();
  });
});
