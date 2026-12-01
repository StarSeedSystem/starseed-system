/**
 * Pruebas de reparación: CAP-skill-coop-sync-testing-usob
 *
 * Cada caso cubre una objeción literal del director y demuestra que la tarea
 * toca su archivo implicado con contenido real y utilizable por el enjambre.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const RAIZ = process.cwd();
const README = path.join(RAIZ, ".agent/skills/coop-sync-testing/README.md");

function leerReadme(): string {
  return readFileSync(README, "utf8");
}

describe("CAP-skill-coop-sync-testing-usob · reparación de objeciones", () => {
  it("toca el archivo implicado: existe .agent/skills/coop-sync-testing/README.md (no rechazo mecánico por alcance vacío)", () => {
    expect(existsSync(README)).toBe(true);
    const texto = leerReadme();
    expect(texto.length).toBeGreaterThan(600);
  });

  it("documenta el uso de la skill coop-sync-testing para el enjambre (no se reescribe como tarea sin entrega)", () => {
    const texto = leerReadme();
    expect(texto).toMatch(/coop-sync-testing/i);
    expect(texto).toMatch(/enjambre/i);
    expect(texto).toMatch(/StarSeed/i);
  });

  it("incluye un ejemplo concreto de uso con Vitest/TypeScript puro (reparación verificable)", () => {
    const texto = leerReadme();
    expect(texto).toMatch(/vitest/i);
    expect(texto).toMatch(/sincronia-sala|fusionarEstados/);
    expect(texto).toMatch(/import\s*\{[^}]*describe[^}]*\}\s*from\s*["']vitest["']/);
    expect(texto).toMatch(/import\s*\{[^}]*it[^}]*\}\s*from\s*["']vitest["']/);
    expect(texto).toMatch(/import\s*\{[^}]*expect[^}]*\}\s*from\s*["']vitest["']/);
  });

  it("cubre los conceptos clave portables a StarSeed: semilla, oráculos/invariantes, épocas o lápidas, y caos de red", () => {
    const texto = leerReadme();
    expect(texto).toMatch(/semilla/i);
    expect(texto).toMatch(/oráculo|invariante/i);
    expect(texto).toMatch(/época|lapida|lápida/i);
    expect(texto).toMatch(/caos|pérdida|reorden|duplicad/i);
  });

  it("no expone claves ni rutas absolutas del disco del usuario", () => {
    const texto = leerReadme();
    expect(texto).not.toMatch(/sk-[A-Za-z0-9]{20,}/);
    expect(texto).not.toMatch(/\/Users\/alex\/Documents/);
    expect(texto).not.toMatch(/AIza[0-9A-Za-z\-_]{20,}/);
  });
});
