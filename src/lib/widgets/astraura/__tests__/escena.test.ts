import { describe, expect, it } from "vitest";
import { HUECO, esDiminuto, repartirAtajos, repartirEscena, repartirHilo } from "../escena";
import type { Diseno } from "../disenos";

const DISENOS: Diseno[] = ["minimo", "conversacion", "acciones", "voz"];

describe("reparto del widget de Astraura", () => {
    it.each(DISENOS)("%s: nada pasa del borde en ningún tamaño", (diseno) => {
        for (const tactil of [false, true]) for (let ancho = 80; ancho <= 900; ancho += 23) for (let alto = 80; alto <= 700; alto += 19) {
            const e = repartirEscena({ ancho, alto, tactil, diseno });
            const donde = `${diseno} ${ancho}x${alto} tactil=${tactil}`;
            const cromo = e.altoTitulo + e.altoPie + (e.altoTitulo ? HUECO : 0) + (e.altoPie ? HUECO : 0);
            expect(e.tam, donde).toBeGreaterThanOrEqual(40);
            if (e.apaisado) {
                expect(e.tam, donde).toBeLessThanOrEqual(alto);
                expect(e.tam + HUECO * 2 + e.anchoCuerpo, donde).toBeLessThanOrEqual(ancho);
                expect(cromo - HUECO, donde).toBeLessThanOrEqual(alto);
            } else {
                expect(e.tam, donde).toBeLessThanOrEqual(ancho);
                expect(e.tam + cromo, donde).toBeLessThanOrEqual(alto);
            }
        }
    });

    it("la Protomolécula es grande en el tamaño de fábrica (antes, 44 px)", () => {
        for (const diseno of DISENOS) {
            expect(repartirEscena({ ancho: 380, alto: 260, tactil: false, diseno }).tam).toBeGreaterThanOrEqual(140);
            expect(repartirEscena({ ancho: 285, alto: 390, tactil: false, diseno }).tam).toBeGreaterThanOrEqual(130);
        }
    });

    it("solo es diminuto por debajo de 120 px de lado", () => {
        expect(esDiminuto(119, 400)).toBe(true);
        expect(esDiminuto(150, 150)).toBe(false);
    });

    it("los atajos que se pintan caben enteros", () => {
        for (let ancho = 90; ancho < 700; ancho += 31) for (let alto = 0; alto < 300; alto += 13) for (const tactil of [false, true]) {
            const r = repartirAtajos(ancho, alto, tactil);
            const filas = r.soloIconos ? Math.min(1, r.caben) : r.caben / r.columnas;
            expect(filas ? filas * (r.altoAtajo + 6) - 6 : 0).toBeLessThanOrEqual(alto);
            if (r.soloIconos) expect(r.caben ? r.caben * (r.altoAtajo + 6) - 6 : 0).toBeLessThanOrEqual(ancho);
        }
    });

    it("la charla enseña más turnos cuanto más alto, sin pasar de los que hay", () => {
        expect(repartirHilo(40, 6).turnos).toBe(1);
        expect(repartirHilo(240, 6).turnos).toBeGreaterThan(2);
        expect(repartirHilo(900, 2).turnos).toBe(2);
    });
});
