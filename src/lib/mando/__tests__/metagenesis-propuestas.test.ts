/**
 * MGX1220P1–P5 · Las propuestas visuales aprobadas por Maggasukha (20-12) en lo que es dato puro:
 * la sección nueva «Crear enjambre» (P3) y el acento Trinity de cada tema (P4).
 * Plan: architecture/metagenesis-rediseno-1220.md §4.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
    ACENTO_DE_TEMA,
    TEMAS_METAGENESIS,
    resolverPestana,
    seccionesDeTema,
    temaDeSeccion,
} from "../metagenesis-temas";

const SRC = path.join(__dirname, "..", "..", "..");

describe("P3 · Crear enjambre como sección", () => {
    it("es una sección propia de «Enjambre y agentes» y se abre por su value y por sus alias", () => {
        expect(resolverPestana("crear-enjambre")).toBe("crear-enjambre");
        expect(temaDeSeccion("crear-enjambre")?.id).toBe("enjambre");
        expect(resolverPestana("crear")).toBe("crear-enjambre");
        expect(resolverPestana("nuevo-enjambre")).toBe("crear-enjambre");
    });

    it("Oficina 3D sigue existiendo (mismo value) y el enjambre no pasa de 5 secciones", () => {
        expect(resolverPestana("oficina")).toBe("oficina");
        expect(temaDeSeccion("oficina")?.id).toBe("tareas");
        expect(seccionesDeTema("enjambre").length).toBeLessThanOrEqual(5);
    });

    it("el asistente ya no va fijo al final de las páginas: vive en su sección", () => {
        for (const archivo of ["app/(app)/metagenesis/page.tsx", "components/genesis/consola-metagenesis.tsx"]) {
            const texto = readFileSync(path.join(SRC, archivo), "utf8");
            expect(texto, archivo).not.toContain("<CrearEnjambre");
        }
        const consola = readFileSync(path.join(SRC, "components/mando/centro-mando.tsx"), "utf8");
        expect(consola).toContain("<CrearEnjambre");
        expect(consola).toContain("Crear enjambre →");
    });
});

describe("P4 · Acento Trinity por tema", () => {
    it("cada tema tiene su acento, por familias", () => {
        for (const t of TEMAS_METAGENESIS) expect(ACENTO_DE_TEMA[t.id], t.id).toBeDefined();
        expect(ACENTO_DE_TEMA.direccion).toBe("zenith");
        expect(ACENTO_DE_TEMA.conocimiento).toBe("zenith");
        expect(ACENTO_DE_TEMA.tareas).toBe("horizonte");
        expect(ACENTO_DE_TEMA.enjambre).toBe("horizonte");
        expect(ACENTO_DE_TEMA.versiones).toBe("logica");
        expect(ACENTO_DE_TEMA.herramientas).toBe("logica");
        expect(ACENTO_DE_TEMA.red).toBe("logica");
        expect(ACENTO_DE_TEMA.configuracion).toBe("ancla");
    });
});
