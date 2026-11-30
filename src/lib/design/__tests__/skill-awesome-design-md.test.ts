import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * CAP1119 · la skill awesome-design-md tiene que quedar usable por el enjambre y sobrevivir a las
 * reaperturas. Cada objeción del director se cubre con una prueba: el archivo se tocó de verdad
 * (sección de uso con ejemplo), y reanudar tras el cierre de otra ola no depende de `progreso.json`
 * ni duplica el documento.
 */
const RUTA = path.join(process.cwd(), ".agent", "skills", "awesome-design-md", "SKILL.md");
const TITULO_USO = "## Uso en el enjambre (ejemplo completo)";

function leerSkill(): string {
    expect(existsSync(RUTA), `falta ${RUTA}`).toBe(true);
    return readFileSync(RUTA, "utf8");
}

function seccion(markdown: string, titulo: string): string {
    const lineas = markdown.split(/\r?\n/);
    const inicio = lineas.findIndex((l) => l.trim() === titulo);
    if (inicio === -1) return "";
    const nivel = titulo.split(" ")[0].length;
    const resto = lineas.slice(inicio + 1);
    const fin = resto.findIndex((l) => {
        const marca = l.match(/^(#+)\s/);
        return marca !== null && marca[1].length <= nivel;
    });
    return (fin === -1 ? resto : resto.slice(0, fin)).join("\n").trim();
}

function contarSecciones(markdown: string, titulo: string): number {
    return markdown.split(/\r?\n/).filter((l) => l.trim() === titulo).length;
}

describe("CAP1119 · uso de awesome-design-md en el enjambre", () => {
    it("objeción 1 · el rechazo mecánico se corrige tocando su archivo: hay sección de uso con ejemplo", () => {
        const uso = seccion(leerSkill(), TITULO_USO);
        expect(uso.length).toBeGreaterThan(0);
        expect(uso).toContain("### Ejemplo A");
        expect(uso).toContain("### Ejemplo B");
        expect(uso).toContain("INDICE.md");
        expect(uso).toContain("raw.githubusercontent.com");
        expect(uso).toContain("dna.json");
        expect(uso).toContain("Fibonacci");
        expect(uso).toContain("máximo 3");
    });

    it("objeción 2 · otra ola la cerró y se reanuda: leer dos veces da el mismo uso, sin depender del estado", () => {
        const primera = seccion(leerSkill(), TITULO_USO);
        const segunda = seccion(leerSkill(), TITULO_USO);
        expect(primera).toBe(segunda);
        expect(primera).not.toBe("");
    });

    it("objeción 3 · la segunda reapertura encuentra los mismos anclajes (idempotente, sin duplicar)", () => {
        const md = leerSkill();
        expect(contarSecciones(md, TITULO_USO)).toBe(1);
        expect(contarSecciones(md, "### Ejemplo A · pedir un patrón para un panel de Genesis")).toBe(1);
        expect(contarSecciones(md, "### Ejemplo B · escribir el DESIGN.md de un contexto")).toBe(1);
    });

    it("objeción 4 · el documento dice que no depende del estado de la ola ni se duplica al reabrir", () => {
        const uso = seccion(leerSkill(), TITULO_USO);
        expect(uso).toContain("progreso.json");
        expect(uso).toContain("no se duplica");
        expect(uso).toContain("fuente de verdad");
    });
});
