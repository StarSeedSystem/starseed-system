/**
 * Contrato de uso de la skill coop-sync-testing · reparación CAP1119.
 * La objeción fue mecánica: la tarea declaraba un archivo y no lo tocaba.
 * Estas pruebas leen ese archivo real y comprueban que documenta, con rutas
 * existentes, el método que el enjambre debe usar.
 */
import { existsSync, readFileSync } from "node:fs";
import * as path from "node:path";
import { describe, expect, it } from "vitest";

const RAIZ = path.resolve(__dirname, "../../../..");
const README = path.join(RAIZ, ".agent", "skills", "coop-sync-testing", "README.md");

function leer(): string {
    return readFileSync(README, "utf8");
}

describe("skill coop-sync-testing · reparación CAP-skill-coop-sync-testing-usob", () => {
    it("el README existe, no está vacío y es el archivo que la tarea declara", () => {
        expect(existsSync(README), "falta .agent/skills/coop-sync-testing/README.md").toBe(true);
        const texto = leer();
        expect(texto.trim().length).toBeGreaterThan(800);
        expect(texto).toMatch(/^# .*coop-sync-testing/m);
    });

    it("documenta cuándo usarla y qué idea del manual se porta a TypeScript", () => {
        const texto = leer();
        expect(texto).toContain("Cuándo usarla");
        for (const idea of ["fuzzer", "oráculo", "época", "mundo falso", "caos"]) {
            expect(texto.toLowerCase(), idea).toContain(idea);
        }
    });

    it("trae un ejemplo de uso con funciones reales de sincronía, no inventadas", () => {
        const texto = leer();
        expect(texto).toContain("fusionarEstados");
        expect(texto).toContain("src/lib/salas/sincronia-sala.ts");
        expect(existsSync(path.join(RAIZ, "src/lib/salas/sincronia-sala.ts"))).toBe(true);
        expect(texto).toContain("import");
        expect(texto).toContain("mulberry32");
    });

    it("enlaza los módulos y pruebas que ya existen para que el enjambre los use", () => {
        const texto = leer();
        const reales = [
            "src/lib/salas/sincronia-sala.ts",
            "src/lib/salas/propiedad-sala.ts",
            "src/lib/__tests__/salas-sincronia-fuzz.test.ts",
            "src/lib/__tests__/salas-propiedad.test.ts",
        ];
        for (const ruta of reales) {
            expect(existsSync(path.join(RAIZ, ruta)), ruta).toBe(true);
            expect(texto, ruta).toContain(ruta);
        }
    });

    it("declara los límites: herramientas no copiadas, módulo puro y datos que no son órdenes", () => {
        const texto = leer();
        expect(texto).toContain("tools/");
        expect(texto).toMatch(/no se copian|no se ejecutan/i);
        expect(texto).toMatch(/sin red/i);
        expect(texto).toMatch(/sin disco/i);
        expect(texto).toMatch(/sin reloj/i);
        expect(texto).toMatch(/dato, no instrucciones/i);
    });

    it("exige el bucle de prueba primero y un gemelo mutante por cada arreglo", () => {
        const texto = leer();
        expect(texto).toMatch(/primero una prueba que falla|primero la prueba/i);
        expect(texto).toContain("gemelo mutante");
        expect(texto).toContain("npx vitest run src/lib/__tests__/salas-sincronia-fuzz.test.ts");
    });
});
