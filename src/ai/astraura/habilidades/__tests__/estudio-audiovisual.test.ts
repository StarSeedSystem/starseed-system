import { describe, it, expect } from "vitest";
import { HABILIDADES_AUDIOVISUAL, ATRIBUCIONES_AUDIOVISUAL, comoCapacidadAudiovisual, MAX_PALABRAS_RESUMEN, MAX_PALABRAS_TARJETA, contarPalabras } from "../estudio-audiovisual";
import { HABILIDADES_AUDIOVISUAL as HABILIDADES_ELEGIBLES } from "../elegir-habilidad";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

const RAIZ = process.cwd();

describe("HABILIDADES_AUDIOVISUAL (estudio-audiovisual.ts)", () => {
  it("tiene 15 intenciones audiovisuales", () => {
    expect(HABILIDADES_AUDIOVISUAL).toHaveLength(15);
  });
});

describe("estructura de cada habilidad", () => {
  it("cada intención tiene id único", () => {
    const ids = HABILIDADES_AUDIOVISUAL.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("cada habilidad tiene todos los campos obligatorios (sin rutaCompleta)", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      expect(h.id).toBeDefined();
      expect(h.nombre).toBeDefined();
      expect(h.cuando).toBeDefined();
      expect(h.tarjeta).toBeDefined();
      expect(h.resumen).toBeDefined();
      expect(h.herramienta).toBeDefined();
      expect(h.nodo).toBeDefined();
      expect(h.invocacion).toBeDefined();
      expect(h.licencia).toBeDefined();
    }
  });
});

describe("cuando cumple formato", () => {
  it("cada cuando empieza con 'Cuando '", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      expect(h.cuando).toMatch(/^Cuando /);
    }
  });
});

describe("límites de palabras", () => {
  it("cada tarjeta ≤ MAX_PALABRAS_TARJETA palabras", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      const count = contarPalabras(h.tarjeta);
      expect(count).toBeGreaterThan(0);
      expect(count).toBeLessThanOrEqual(MAX_PALABRAS_TARJETA);
    }
  });

  it("cada resumen ≤ MAX_PALABRAS_RESUMEN palabras", () => {
    for (const h of HABILIDADES_AUDIOVISUAL) {
      const count = contarPalabras(h.resumen);
      expect(count).toBeLessThanOrEqual(MAX_PALABRAS_RESUMEN);
    }
  });
});

describe("rutaCompleta (desde elegir-habilidad.ts)", () => {
  it("rutaCompleta es string no vacío para cada habilidad elegible", () => {
    for (const h of HABILIDADES_ELEGIBLES) {
      expect(h.rutaCompleta).toBeDefined();
      expect(typeof h.rutaCompleta).toBe("string");
      expect(h.rutaCompleta.length).toBeGreaterThan(0);
    }
  });

  it("rutaCompleta apunta a archivo existente", () => {
    for (const h of HABILIDADES_ELEGIBLES) {
      const rutaAbsoluta = resolve(RAIZ, h.rutaCompleta);
      expect(existsSync(rutaAbsoluta)).toBe(true);
    }
  }
  );
});

describe("comoCapacidadAudiovisual", () => {
  it("adapta a SkillCapability con id y label", () => {
    const h = HABILIDADES_AUDIOVISUAL[0];
    const capacidad = comoCapacidadAudiovisual(h, "tarjeta");
    expect(capacidad.id).toBe(h.id);
    expect(capacidad.label).toBe(h.nombre);
  });

  it("incluye licencia en systemPrompt", () => {
    const h = HABILIDADES_AUDIOVISUAL[0];
    const capacidad = comoCapacidadAudiovisual(h, "tarjeta");
    expect(capacidad.systemPrompt).toContain(h.licencia);
  });
});

describe("atribuciones", () => {
  it("ATRIBUCIONES_AUDIOVISUAL tiene entrada para cada intención", () => {
    const ids = HABILIDADES_AUDIOVISUAL.map((h) => h.id);
    for (const id of ids) {
      expect(ATRIBUCIONES_AUDIOVISUAL[id as keyof typeof ATRIBUCIONES_AUDIOVISUAL]).toBeDefined();
    }
  });
});