import { describe, it, expect } from "vitest";

import { cronometroPrimerSonido } from "@/lib/aurora/cronometro-primer-sonido";

/**
 * Cronómetro del primer sonido del banco de pruebas A/B de voz: anota UNA
 * sola vez los ms desde que se pide la síntesis hasta que suena el primer
 * audio (semántica «primer-sonido» de `medidas-voz.ts`), con reloj inyectado.
 * Puro: sin red, sin disco, sin reloj de verdad.
 */
describe("cronometroPrimerSonido", () => {
    it("anota UNA vez los ms desde el inicio hasta el primer sonido", () => {
        let reloj = 100;
        const c = cronometroPrimerSonido(100, () => reloj);
        reloj = 160;
        expect(c.anotar()).toBe(60);
        expect(c.valor()).toBe(60);
    });

    it("las llamadas siguientes no reanotan ni cambian el valor", () => {
        let reloj = 0;
        const c = cronometroPrimerSonido(0, () => reloj);
        reloj = 250;
        expect(c.anotar()).toBe(250);
        reloj = 4000; // la locución entera ya no puede inflar la medida
        expect(c.anotar()).toBeNull();
        expect(c.valor()).toBe(250);
    });

    it("sin anotar, el valor es null (aún no ha sonado)", () => {
        const c = cronometroPrimerSonido(10, () => 99);
        expect(c.valor()).toBeNull();
    });

    it("redondea a ms enteros y nunca baja de 0", () => {
        const c = cronometroPrimerSonido(100, () => 160.6);
        expect(c.anotar()).toBe(61);
        const relojoAtras = cronometroPrimerSonido(100, () => 90);
        expect(relojoAtras.anotar()).toBe(0);
    });

    it("cada cronómetro es independiente", () => {
        let reloj = 0;
        const a = cronometroPrimerSonido(0, () => reloj);
        const b = cronometroPrimerSonido(5, () => reloj);
        reloj = 50;
        expect(a.anotar()).toBe(50);
        expect(b.anotar()).toBe(45);
    });
});
