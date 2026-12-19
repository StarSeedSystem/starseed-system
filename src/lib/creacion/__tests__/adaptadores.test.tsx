import { describe, it, expect } from "vitest";
import {
    obtenerAdaptador,
    tieneAdaptador,
    idsConAdaptador,
    crearComponentePerezoso,
} from "../adaptadores";

describe("adaptadores de herramientas de creación", () => {
    it("devuelve adaptador para cada herramienta registrada", () => {
        const ids = [
            "estudio",
            "design-canvas",
            "pizarra",
            "pizarras",
            "protomolecula",
            "escena",
            "tabla",
            "convertir",
            "documento",
            "presentacion",
            "lienzo",
            "publicar",
            "fragua",
            "editor",
        ];

        for (const id of ids) {
            const adaptador = obtenerAdaptador(id);
            expect(adaptador).toBeDefined();
            expect(adaptador?.id).toBe(id);
            expect(typeof adaptador?.cargar).toBe("function");
        }
    });

    it("no encuentra adaptador para id inexistente", () => {
        expect(obtenerAdaptador("no-existe")).toBeUndefined();
        expect(tieneAdaptador("no-existe")).toBe(false);
    });

    it("tieneAdaptador devuelve true para todos los registrados", () => {
        const ids = idsConAdaptador();
        expect(ids.length).toBeGreaterThan(0);

        for (const id of ids) {
            expect(tieneAdaptador(id)).toBe(true);
        }
    });

    it("idsConAdaptador incluye todas las herramientas requeridas", () => {
        const ids = idsConAdaptador();

        const requeridos = [
            "estudio",
            "design-canvas",
            "pizarra",
            "pizarras",
            "protomolecula",
            "escena",
            "tabla",
            "convertir",
            "documento",
            "presentacion",
            "lienzo",
            "publicar",
            "fragua",
            "editor",
        ];

        for (const r of requeridos) {
            expect(ids).toContain(r);
        }
    });

    it("crearComponentePerezoso devuelve null para id sin adaptador", () => {
        expect(crearComponentePerezoso("no-existe")).toBeNull();
    });

    it("crearComponentePerezoso devuelve componente dinámico para id válido", () => {
        const Componente = crearComponentePerezoso("estudio");
        expect(Componente).not.toBeNull();
    });

    it("adaptadores son insensibles a mayúsculas", () => {
        expect(obtenerAdaptador("ESTUDIO")).toBeDefined();
        expect(obtenerAdaptador("Design-Canvas")).toBeDefined();
        expect(tieneAdaptador("PIZARRA")).toBe(true);
    });
});
