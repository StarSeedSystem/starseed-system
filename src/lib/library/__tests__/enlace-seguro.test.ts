import { describe, it, expect } from "vitest";
import { enlaceSeguro } from "@/lib/library/enlace-seguro";

describe("enlaceSeguro", () => {
  it("acepta https externos", () => {
    expect(enlaceSeguro("https://starseed-os.vercel.app/x")).toBe("https://starseed-os.vercel.app/x");
  });

  it("acepta http solo para localhost", () => {
    expect(enlaceSeguro("http://localhost:3000/a")).toBe("http://localhost:3000/a");
    expect(enlaceSeguro("http://127.0.0.1:9002/x")).toBe("http://127.0.0.1:9002/x");
    expect(enlaceSeguro("http://ejemplo.com/a")).toBeUndefined();
  });

  it("acepta rutas internas de una sola barra", () => {
    expect(enlaceSeguro("/biblioteca/app")).toBe("/biblioteca/app");
  });

  it("rechaza protocolos peligrosos y rutas protocolo-relativas", () => {
    expect(enlaceSeguro("javascript:alert(1)")).toBeUndefined();
    expect(enlaceSeguro("data:text/html,hola")).toBeUndefined();
    expect(enlaceSeguro("//otro-sitio.com")).toBeUndefined();
    expect(enlaceSeguro("/\\otro-sitio.com")).toBeUndefined();
  });

  it("rechaza espacios y caracteres de control", () => {
    expect(enlaceSeguro("https://ejemplo.com/con espacio")).toBeUndefined();
    expect(enlaceSeguro("https://ejemplo.com/a\u0000b")).toBeUndefined();
    expect(enlaceSeguro("java\tscript:alert(1)")).toBeUndefined();
  });

  it("rechaza entradas vacías o que no son cadena", () => {
    expect(enlaceSeguro("")).toBeUndefined();
    expect(enlaceSeguro(null)).toBeUndefined();
    expect(enlaceSeguro(undefined)).toBeUndefined();
  });
});
