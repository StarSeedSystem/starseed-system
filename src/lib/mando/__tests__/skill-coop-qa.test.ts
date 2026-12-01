import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { fusionarEstados, type EstadoSala } from "@/lib/salas/sincronia-sala";

/**
 * CAP1119 · la skill coop-qa queda integrada en el flujo del enjambre.
 *
 * El entregable es `.agent/skills/coop-qa/README.md`. Estas pruebas existen por la reparación de
 * CAP-skill-coop-qa-uso: un run «rechazado» en la nube no cierra la tarea, y que otra ola la marque
 * «rechazada» en progreso.json tampoco es motivo para no repetirla. Se comprueba que el README
 * existe, documenta el método completo y que su ejemplo (salas) de verdad converge.
 */
const RAIZ = path.resolve(__dirname, "../../../..");
const README = path.join(RAIZ, ".agent", "skills", "coop-qa", "README.md");

function leerReadme(): string {
  expect(existsSync(README), "falta .agent/skills/coop-qa/README.md").toBe(true);
  return readFileSync(README, "utf8");
}

describe("CAP1119 · el entregable existe (la reapertura se resuelve escribiendo)", () => {
  it("el README de la skill está en disco y enlaza su origen y su skill hermana", () => {
    const texto = leerReadme();
    expect(texto.length).toBeGreaterThan(1000);
    expect(texto).toContain("# coop-qa");
    expect(texto).toContain("SKILL.md");
    expect(texto).toContain("referencias/automated-qa.md");
    expect(texto).toContain("coop-sync-testing");
  });

  it("documenta el método completo y un ejemplo ejecutable", () => {
    const texto = leerReadme();
    for (const pieza of [
      "Instalaciones aisladas",
      "RESULT: PASS",
      "bot",
      "suite",
      "mutación",
      "lag",
      "npx vitest run",
      "src/lib/salas/sincronia-sala.ts",
    ]) {
      expect(texto, `el README no documenta «${pieza}»`).toContain(pieza);
    }
  });
});

describe("CAP1119 · una tarea rechazada se rehace, no se salta", () => {
  it("el README deja escrito que «rechazada» en progreso.json no cierra la tarea", () => {
    const texto = leerReadme().toLowerCase();
    expect(texto).toContain("rechaz");
    expect(texto).toContain("progreso.json");
    expect(texto).toContain("no se salta");
    expect(texto).toContain("se rehace");
  });
});

describe("CAP1119 · el ejemplo coop-qa sobre salas converge", () => {
  const sala = "sala-prueba";
  const vacia: EstadoSala = { salaId: sala, elementos: {}, reloj: 1 };
  const notaA = { id: "nota-1", tipo: "nota", datos: { texto: "hola" }, actualizadoEn: 100, porDispositivo: "A" };
  const notaB = { id: "nota-1", tipo: "nota", datos: { texto: "adiós" }, actualizadoEn: 200, porDispositivo: "B" };
  const estadoA: EstadoSala = { ...vacia, elementos: { "nota-1": notaA }, reloj: 2 };
  const estadoB: EstadoSala = { ...vacia, elementos: { "nota-1": notaB }, reloj: 2 };

  it("afirma el modo (misma sala, dos clientes) antes del resultado", () => {
    expect(estadoA.salaId).toBe(estadoB.salaId);
    expect(Object.keys(estadoA.elementos)).toHaveLength(1);
    expect(Object.keys(estadoB.elementos)).toHaveLength(1);
  });

  it("converge al mismo estado fusione en el orden que fusione", () => {
    const enA = fusionarEstados(estadoA, estadoB, "A").resultado;
    const enB = fusionarEstados(estadoB, estadoA, "B").resultado;
    expect(enA.elementos["nota-1"].datos).toEqual({ texto: "adiós" });
    expect(enB.elementos["nota-1"].datos).toEqual({ texto: "adiós" });
  });

  it("aguanta retraso, reorden y duplicado (lag y pérdida)", () => {
    const trasPerdida = fusionarEstados(estadoA, estadoB, "A").resultado;
    const trasReorden = fusionarEstados(trasPerdida, estadoA, "A").resultado;
    const trasDuplicado = fusionarEstados(trasReorden, estadoB, "A").resultado;
    expect(trasDuplicado.elementos["nota-1"].datos).toEqual({ texto: "adiós" });
  });

  it("la mutación se ve: una fusión sin regla de tiempo diverge", () => {
    const ingenuo = (local: EstadoSala, remoto: EstadoSala): EstadoSala => ({
      ...local,
      elementos: { ...local.elementos, ...remoto.elementos },
    });
    const a = ingenuo(ingenuo(estadoA, estadoB), estadoA);
    const b = ingenuo(ingenuo(estadoB, estadoA), estadoB);
    expect(a.elementos["nota-1"].datos).not.toEqual(b.elementos["nota-1"].datos);
  });
});
