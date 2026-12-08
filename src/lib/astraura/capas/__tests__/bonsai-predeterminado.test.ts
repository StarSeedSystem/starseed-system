import { describe, it, expect } from "vitest";
import {
  leerCatalogo,
  candidatosDe,
  usable,
  profundidadNeedle,
  type EntradaCapa,
} from "../catalogo";

const entradaBase: EntradaCapa = {
  id: "prueba",
  familia: "familia/prueba",
  capa: "palabra",
  modelo: "Prueba 1B",
  version: "1.0",
  formato: "gguf",
  runtime: "llama-cpp",
  parametros: "1 B",
  disco_mb: 100,
  ram_min_mb: 512,
  sha256: "a".repeat(64),
  fuente_oficial: "https://huggingface.co/familia/prueba",
  espejos: [],
  estado: "recomendado",
  medios: ["web", "pwa", "nativo", "servidor"],
};

describe("candidatosDe · palabra · Bonsai predeterminado", () => {
  it("ordena ternary-bonsai-4b antes que ternary-bonsai-1.7b según la preferencia de la capa", () => {
    const catalogo = leerCatalogo({
      capas: [
        { ...entradaBase, id: "ternary-bonsai-4b", capa: "palabra", disco_mb: 860, medios: ["web", "servidor"] },
        { ...entradaBase, id: "ternary-bonsai-1.7b", capa: "palabra", disco_mb: 370, medios: ["web", "servidor"] },
      ],
    });
    expect(candidatosDe(catalogo, "palabra", "web").map((e) => e.id)).toEqual([
      "ternary-bonsai-4b",
      "ternary-bonsai-1.7b",
    ]);
  });

  it("bonsai-1bit-1.7b va al final por ser la versión 1-bit más ligera", () => {
    const catalogo = leerCatalogo({
      capas: [
        { ...entradaBase, id: "ternary-bonsai-4b", capa: "palabra", disco_mb: 860, medios: ["web", "servidor"] },
        { ...entradaBase, id: "ternary-bonsai-1.7b", capa: "palabra", disco_mb: 370, medios: ["web", "servidor"] },
        { ...entradaBase, id: "bonsai-1bit-1.7b", capa: "palabra", disco_mb: 250, medios: ["web", "servidor"] },
      ],
    });
    expect(candidatosDe(catalogo, "palabra", "web").map((e) => e.id)).toEqual([
      "ternary-bonsai-4b",
      "ternary-bonsai-1.7b",
      "bonsai-1bit-1.7b",
    ]);
  });
});

describe("candidatosDe · profunda · Bonsai predeterminado", () => {
  it("ordena ternary-bonsai2-27b antes que bonsai-1bit-27b según la preferencia de la capa", () => {
    const catalogo = leerCatalogo({
      capas: [
        { ...entradaBase, id: "ternary-bonsai2-27b", capa: "profunda", disco_mb: 5930, medios: ["servidor"] },
        { ...entradaBase, id: "bonsai-1bit-27b", capa: "profunda", disco_mb: 3900, medios: ["servidor"] },
      ],
    });
    expect(candidatosDe(catalogo, "profunda", "servidor").map((e) => e.id)).toEqual([
      "ternary-bonsai2-27b",
      "bonsai-1bit-27b",
    ]);
  });
});

describe("usable · Bonsai predeterminado", () => {
  it("ternary-bonsai-4b es usable con SHA y estado recomendado", () => {
    const catalogo = leerCatalogo({
      capas: [
        { ...entradaBase, id: "ternary-bonsai-4b", capa: "palabra", disco_mb: 860, medios: ["web", "servidor"] },
      ],
    });
    const entrada = catalogo.capas[0] as EntradaCapa;
    expect(usable(entrada)).toBe(true);
  });

  it("bonsai-1bit-1.7b con estado respaldo es usable", () => {
    const catalogo = leerCatalogo({
      capas: [
        { ...entradaBase, id: "bonsai-1bit-1.7b", capa: "palabra", disco_mb: 250, medios: ["web", "servidor"], sha256: "b".repeat(64), estado: "respaldo" },
      ],
    });
    const entrada = catalogo.capas[0] as EntradaCapa;
    expect(usable(entrada)).toBe(true);
  });

  it("nada sin SHA verificado no es usable", () => {
    const entrada = {
      ...entradaBase,
      id: "sin-sha",
      capa: "palabra",
      disco_mb: 100,
      medios: ["web", "servidor"],
      sha256: "",
      estado: "recomendado",
    } as EntradaCapa;
    expect(usable(entrada)).toBe(false);
  });

  it("estado por-verificar no es usable", () => {
    const catalogo = leerCatalogo({
      capas: [
        { ...entradaBase, id: "por-verificar", capa: "palabra", disco_mb: 100, medios: ["web", "servidor"], sha256: "por-verificar" },
      ],
    });
    const entrada = catalogo.capas[0] as EntradaCapa;
    expect(usable(entrada)).toBe(false);
  });
});

describe("profundidadNeedle · con presupuestos diversos", () => {
  it("elige profundidad 20 para presupuesto de 29 MB", () => {
    expect(profundidadNeedle(29)).toBe(20);
  });

  it("elige profundidad 6 para presupuesto de 12 MB", () => {
    expect(profundidadNeedle(12)).toBe(6);
  });

  it("elige profundidad 2 para presupuesto de 8 MB", () => {
    expect(profundidadNeedle(8)).toBe(2);
  });

  it("sin presupuesto suficiente no hay reflejo local", () => {
    expect(profundidadNeedle(0)).toBe(0);
    expect(profundidadNeedle(7)).toBe(0);
  });
});