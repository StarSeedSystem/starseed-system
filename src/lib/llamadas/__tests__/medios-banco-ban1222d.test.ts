/**
 * BAN1222D · medios de prueba solo para el banco y solo con la página oculta.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cerrarMediosSinteticos, permitirMediosSinteticos, tocanMediosSinteticos } from "../medios-banco";

describe("BAN1222D · medios de prueba del banco", () => {
    afterEach(() => cerrarMediosSinteticos());

    it("sin ventana del banco, nunca (aunque la página esté oculta)", () => {
        expect(tocanMediosSinteticos(true, 1_000)).toBe(false);
    });
    it("con la ventana del banco y la página oculta, sí", () => {
        permitirMediosSinteticos(60_000, 1_000);
        expect(tocanMediosSinteticos(true, 2_000)).toBe(true);
    });
    it("con la página a la vista, nunca: se piden los medios de verdad", () => {
        permitirMediosSinteticos(60_000, 1_000);
        expect(tocanMediosSinteticos(false, 2_000)).toBe(false);
    });
    it("la ventana caduca sola y no pasa de 2 min", () => {
        permitirMediosSinteticos(10 * 60_000, 0);
        expect(tocanMediosSinteticos(true, 119_000)).toBe(true);
        expect(tocanMediosSinteticos(true, 121_000)).toBe(false);
    });
    it("cerrarla la apaga", () => {
        permitirMediosSinteticos(60_000, 0);
        cerrarMediosSinteticos();
        expect(tocanMediosSinteticos(true, 1)).toBe(false);
    });
});
