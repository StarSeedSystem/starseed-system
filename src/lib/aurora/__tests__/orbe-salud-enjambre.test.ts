import { describe, expect, it } from "vitest";
import {
  PICO_SPIKINESS_S,
  UMBRAL_ATASCO_S,
  atascadoSegunSalud,
  paramsSaludEnjambre,
} from "@/lib/aurora/orbe-salud-enjambre";

const latido = (fase: string, quietoSegundos?: number) => ({ fase, quietoSegundos });

describe("atascadoSegunSalud", () => {
  it("un trabajador en escritura con el umbral del vigilante sin escribir está atascado", () => {
    expect(atascadoSegunSalud(latido("escribiendo", UMBRAL_ATASCO_S))).toBe(true);
    expect(atascadoSegunSalud(latido("escribiendo", UMBRAL_ATASCO_S - 1))).toBe(false);
  });

  it("la quietud en verificación (tsc, tests, revisión) no es atasco", () => {
    for (const fase of ["tsc", "tests", "revision", "integrando", "hecho"]) {
      expect(atascadoSegunSalud(latido(fase, PICO_SPIKINESS_S))).toBe(false);
    }
  });

  it("sin saber cuánto lleva quieto, no se da por atascado", () => {
    expect(atascadoSegunSalud(latido("escribiendo"))).toBe(false);
    expect(atascadoSegunSalud({})).toBe(false);
  });
});

describe("paramsSaludEnjambre", () => {
  it("enjambre al día: sin turbulencia ni filo, simétrico y respirando", () => {
    const p = paramsSaludEnjambre([latido("escribiendo", 5), latido("escribiendo", 20), latido("tsc", 400)]);
    expect(p).toEqual({ turbulence: 0, spikiness: 0, symmetry: 1, hueShift: 0.5, breath: 1 });
  });

  it("turbulence alto = trabajadores atascados (el ejemplo del informe)", () => {
    const p = paramsSaludEnjambre([
      latido("escribiendo", UMBRAL_ATASCO_S + 100),
      latido("escribiendo", 30),
      latido("escribiendo", 10),
    ]);
    expect(p.turbulence).toBeCloseTo(1 / 3);
    expect(p.symmetry).toBeCloseTo(2 / 3);
    expect(p.breath).toBeCloseTo(2 / 3);
  });

  it("spikiness sube con el atasco más viejo: el pico llega a PICO_SPIKINESS_S sin escribir", () => {
    const p = paramsSaludEnjambre([latido("escribiendo", PICO_SPIKINESS_S)]);
    expect(p.turbulence).toBe(1);
    expect(p.spikiness).toBe(1);
    expect(p.breath).toBe(0);
    expect(p.symmetry).toBe(1);
  });

  it("sin latidos el enjambre está en reposo: sin respiración y sin turbulencia", () => {
    expect(paramsSaludEnjambre([])).toEqual({ turbulence: 0, spikiness: 0, symmetry: 1, hueShift: 0.5, breath: 0 });
    expect(paramsSaludEnjambre(undefined)).toEqual(paramsSaludEnjambre([]));
    expect(paramsSaludEnjambre(null)).toEqual(paramsSaludEnjambre([]));
  });

  it("el vector cabe siempre en 0..1 y hueShift queda neutro (sin lectura de salud)", () => {
    const ruidos = paramsSaludEnjambre([latido("escribiendo", 9_999), latido("esperando proveedor", 10_000)]);
    for (const v of [ruidos.turbulence, ruidos.spikiness, ruidos.symmetry, ruidos.hueShift, ruidos.breath]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    expect(ruidos.hueShift).toBe(0.5);
    expect(ruidos.turbulence).toBe(1);
  });
});
