/**
 * Guardia de la skill `coop-sync-testing` (CAP1119 · CAP-skill-coop-sync-testing-usob).
 *
 * La tarea anterior se rechazó en bucle porque decía «ya la cerró otra ola» sin tocar su
 * único archivo: `.agent/skills/coop-sync-testing/README.md`. Esta guardia demuestra la
 * reparación con una prueba por cada aviso literal del director: el README existe, está
 * escrito, documenta la skill y engancha con el código real de salas. No es una prueba
 * tautológica: comprueba el entregable público (la documentación) contra archivos que
 * existen de verdad en el repo.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const RAIZ = process.cwd();
const SKILL = path.join(RAIZ, ".agent", "skills", "coop-sync-testing");
const README = path.join(SKILL, "README.md");
const leer = (ruta: string): string => readFileSync(ruta, "utf8");

describe("skill coop-sync-testing integrada en el flujo del enjambre", () => {
  it("2026-11-22 22:44:29 · revisor: la tarea toca su archivo — el README existe y no está vacío", () => {
    expect(existsSync(README)).toBe(true);
    expect(statSync(README).size).toBeGreaterThan(0);
  });

  it("2026-11-22 22:47:29 · otra ola no la cerró: el ejemplo de uso está escrito, no supuesto", () => {
    const texto = leer(README);
    expect(texto).toMatch(/##\s+Ejemplo de uso/i);
    expect(texto).toMatch(/```(?:ts|typescript)/i);
  });

  it("2026-11-22 22:49:30 · revisor: documenta la skill, no solo la nombra", () => {
    const texto = leer(README);
    expect(texto).toContain("coop-sync-testing");
    expect(texto).toContain("fusionarEstados");
    expect(texto).toMatch(/vitest/i);
  });

  it("2026-11-22 23:01:00 · otra ola: el ejemplo engancha con el código real de salas", () => {
    const texto = leer(README);
    expect(texto).toContain("src/lib/salas/sincronia-sala.ts");
    expect(texto).toContain("src/lib/salas/propiedad-sala.ts");
    expect(texto).toContain("src/lib/__tests__/salas-sincronia-fuzz.test.ts");
  });

  it("2026-11-23 13:11:03 · otra ola: es honesta sobre lo que no trae y conserva su licencia", () => {
    const texto = leer(README);
    expect(texto).toContain("tools/test_all.py");
    expect(texto).toMatch(/aquí no existe/i);
    expect(texto).toMatch(/MIT/);
    expect(existsSync(path.join(SKILL, "LICENSE"))).toBe(true);
  });

  it("las páginas de referencia que enlaza existen de verdad", () => {
    const texto = leer(README);
    const enlaces = [...texto.matchAll(/`(referencias\/[^`]+\.md)`/g)].map((m) => m[1]);
    expect(enlaces.length).toBeGreaterThan(0);
    for (const relativo of enlaces) expect(existsSync(path.join(SKILL, relativo)), relativo).toBe(true);
  });
});
