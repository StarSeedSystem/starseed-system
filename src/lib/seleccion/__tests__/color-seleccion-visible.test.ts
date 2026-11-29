import { describe, expect, it } from "vitest";
import {
    contrasteEntre,
    parsearColorCss,
    resolverFondoSeleccion,
    type FondoSeleccionSeguro,
} from "../colores-seleccion";

const CLARO = { r: 255, g: 255, b: 255 };
const OSCURO = { r: 11, g: 11, b: 15 };

function rgbDe(fondo: string): { r: number; g: number; b: number } {
    const parsed = parsearColorCss(fondo);
    if (!parsed) throw new Error(`Fondo no parseable: ${fondo}`);
    return { r: parsed.r, g: parsed.g, b: parsed.b };
}

function contrasteConFondos(seguro: FondoSeleccionSeguro): number {
    const color = rgbDe(seguro.fondo);
    return Math.min(contrasteEntre(color, CLARO), contrasteEntre(color, OSCURO));
}

describe("colores-seleccion · la marca de selección siempre se ve", () => {
    it("acepta valores vacíos, transparentes o inválidos y devuelve un fondo con contraste ≥ 3:1", () => {
        const valores = [undefined, null, "", "   ", "transparent", "rgba(0, 0, 0, 0)", "no-es-un-color"];
        for (const valor of valores) {
            const seguro = resolverFondoSeleccion(valor);
            expect(seguro.contrasteMinimo).toBeGreaterThanOrEqual(3);
            expect(contrasteConFondos(seguro)).toBeGreaterThanOrEqual(3);
        }
    });

    it("corrige colores de marca demasiado claros para fondo claro (ámbar) sin perder el tono", () => {
        const seguro = resolverFondoSeleccion("#FFBF00");
        expect(seguro.contrasteMinimo).toBeGreaterThanOrEqual(3);
        const color = rgbDe(seguro.fondo);
        // El ámbar se oscurece hasta entrar en la banda segura, no se sustituye por azul.
        expect(color.r).toBeGreaterThan(color.b);
        expect(color.g).toBeGreaterThan(color.b);
    });

    it("mantiene el azul de marca legible sobre claro y oscuro", () => {
        const seguro = resolverFondoSeleccion("#007FFF");
        expect(seguro.contrasteMinimo).toBeGreaterThanOrEqual(3);
        const color = rgbDe(seguro.fondo);
        expect(color.b).toBeGreaterThan(color.r);
        expect(seguro.texto).toBe("#FFFFFF");
    });

    it("parsea hex, rgb y rgba modernos, y rechaza lo que no es un color", () => {
        expect(parsearColorCss("#abc")).toMatchObject({ r: 170, g: 187, b: 204, a: 1 });
        expect(parsearColorCss("rgb(10, 20, 30)")).toMatchObject({ r: 10, g: 20, b: 30, a: 1 });
        expect(parsearColorCss("rgba(10 20 30 / 0.5)")).toMatchObject({ r: 10, g: 20, b: 30, a: 0.5 });
        expect(parsearColorCss("hsl(210 80% 50%)")).toBeNull();
        expect(parsearColorCss("")).toBeNull();
        expect(parsearColorCss("transparent")).toBeNull();
    });

    it("calcula contraste WCAG coherente en los extremos", () => {
        expect(contrasteEntre(CLARO, OSCURO)).toBeGreaterThan(19);
        expect(contrasteEntre(CLARO, CLARO)).toBeCloseTo(1, 5);
    });
});
