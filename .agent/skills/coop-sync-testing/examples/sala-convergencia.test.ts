/**
 * Ejemplo de uso de la skill coop-sync-testing: convergencia de una sala.
 *
 * Patrón fake-world-testing.md: estado puro, sin red, sin disco y sin reloj de
 * sistema. Dos neuronas editan la misma nota y una la borra; los oráculos son
 * convergencia, lápida que no resucita y prioridad de malla correcta.
 *
 * Correr: npx vitest run --config vitest-examples.config.ts \
 *   .agent/skills/coop-sync-testing/examples/sala-convergencia.test.ts
 */

import { describe, it, expect } from "vitest";
import {
  fusionarEstados,
  prioridadDeElemento,
  type ElementoSala,
  type EstadoSala,
} from "@/lib/salas/sincronia-sala";

function sala(elementos: ElementoSala[]): EstadoSala {
  return {
    salaId: "sala-demo",
    reloj: 0,
    elementos: Object.fromEntries(elementos.map((e) => [e.id, e])),
  };
}

const nota = (texto: string, en: number, dev: string): ElementoSala => ({
  id: "nota-1",
  tipo: "nota",
  datos: { texto },
  actualizadoEn: en,
  porDispositivo: dev,
});

describe("ejemplo: convergencia de una sala", () => {
  it("el orden de fusión no cambia el ganador (la edición más nueva)", () => {
    const mia = sala([nota("mía", 10, "neurona-a")]);
    const suya = sala([nota("suya", 20, "neurona-b")]);

    const a = fusionarEstados(mia, suya, "neurona-a").resultado;
    const b = fusionarEstados(suya, mia, "neurona-b").resultado;

    expect(a.elementos["nota-1"].datos).toEqual({ texto: "suya" });
    expect(b.elementos["nota-1"].datos).toEqual({ texto: "suya" });
  });

  it("la lápida más nueva no resucita con una edición vieja", () => {
    const borrada = sala([{ ...nota("x", 20, "neurona-b"), borrado: true }]);
    const vieja = sala([nota("vieja", 5, "neurona-c")]);

    const { resultado } = fusionarEstados(borrada, vieja, "neurona-a");

    expect(resultado.elementos["nota-1"].borrado).toBe(true);
    expect(prioridadDeElemento(resultado.elementos["nota-1"])).toBe(1);
  });
});
