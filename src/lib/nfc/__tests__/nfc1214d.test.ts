import { describe, it, expect } from "vitest";
import { type Decision, sugerirPorNeurona } from "../aprendizaje-decisiones";

describe("sugerirPorNeurona", () => {
  const ahora = new Date("2026-12-15").getTime();
  const unDia = 24 * 60 * 60 * 1000;

  it("no sugiere nada si hay menos de 3 decisiones", () => {
    const decisiones: Decision[] = [
      { neuronaId: "n1", accion: "aceptada", en: ahora },
      { neuronaId: "n1", accion: "aceptada", en: ahora - unDia },
    ];
    expect(sugerirPorNeurona(decisiones, ahora)).toEqual([]);
  });

  it("sugiere 'recordar' si todas las decisiones son aceptadas", () => {
    const decisiones: Decision[] = [
      { neuronaId: "n1", accion: "aceptada", en: ahora },
      { neuronaId: "n1", accion: "aceptada", en: ahora - unDia },
      { neuronaId: "n1", accion: "aceptada", en: ahora - 2 * unDia },
    ];
    const sugerencias = sugerirPorNeurona(decisiones, ahora);
    expect(sugerencias).toHaveLength(1);
    expect(sugerencias[0]).toEqual({
      neuronaId: "n1",
      sugerencia: "recordar",
      confianza: 1,
      motivo: "La aceptaste 3 veces seguidas.",
    });
  });

  it("sugiere 'ignorar' si la mayoría son rechazadas/ignoradas", () => {
    const decisiones: Decision[] = [
      { neuronaId: "n2", accion: "ignorada", en: ahora },
      { neuronaId: "n2", accion: "ignorada", en: ahora - unDia },
      { neuronaId: "n2", accion: "rechazada", en: ahora - 2 * unDia },
      { neuronaId: "n2", accion: "aceptada", en: ahora - 3 * unDia },
    ];
    // 3 rechazadas+ignoradas de 4 = 0.75 (no llega a 0.8)
    // Wait, requirement is >= 0.8
    // Let's adjust to be exactly 0.8
    decisiones.push({ neuronaId: "n2", accion: "ignorada", en: ahora - 4 * unDia });
    // 4/5 = 0.8
    const sugerencias = sugerirPorNeurona(decisiones, ahora);
    expect(sugerencias).toHaveLength(1);
    expect(sugerencias[0].sugerencia).toBe("ignorar");
  });
});
