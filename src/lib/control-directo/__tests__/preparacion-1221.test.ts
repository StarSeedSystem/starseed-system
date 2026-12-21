import { describe, it, expect } from "vitest";
import { estadoPreparacion } from "../preparacion";
import type { PuertosNativo } from "./preparacion-1221.types";

describe("estadoPreparacion", () => {
  it("con puertos falsos de Mac (accesibilidad sí, grabación no) devuelve eso", async () => {
    // Simulando puerto nativo
    const puertos: PuertosNativo = {
      accesibilidad: "si",
      grabacion: "no",
      microfono: "si"
    };
    const resultado = await estadoPreparacion(puertos);
    expect(resultado.plataforma).toBe("macos");
    expect(resultado.permisos.accesibilidad).toBe("si");
    expect(resultado.permisos.grabacion).toBe("no");
    expect(resultado.permisos.microfono).toBe("si");
    expect(resultado.puertaPropia).toBe(false);
  });

  it("sin puerto nativo devuelve no-aplica y no lanza", async () => {
    const resultado = await estadoPreparacion(null);
    expect(resultado.permisos.accesibilidad).toBe("no-aplica");
    expect(resultado.puertaPropia).toBe(false);
  });

  it("microfono denegado devuelve no", async () => {
    const puertos: PuertosNativo = {
      accesibilidad: "si",
      grabacion: "si",
      microfono: "no"
    };
    const resultado = await estadoPreparacion(puertos);
    expect(resultado.permisos.microfono).toBe("no");
  });
});
