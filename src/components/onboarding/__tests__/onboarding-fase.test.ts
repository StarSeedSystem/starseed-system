import { describe, expect, it } from "vitest";

import { faseDelRito } from "../Onboarding";

describe("faseDelRito", () => {
    it("mientras el estado no se conoce no declara el rito pendiente", () => {
        expect(faseDelRito(null)).toBe("comprobando");
        expect(faseDelRito(undefined)).toBe("comprobando");
    });

    it("lo completado no vuelve a abrirse", () => {
        expect(faseDelRito({ completed: true, skipped: false })).toBe("completado");
        expect(faseDelRito({ completed: true, skipped: true })).toBe("completado");
    });

    it("lo pospuesto no vuelve a abrirse en bucle", () => {
        expect(faseDelRito({ completed: false, skipped: true })).toBe("pospuesto");
    });

    it("solo sin completar ni posponer queda pendiente", () => {
        expect(faseDelRito({ completed: false, skipped: false })).toBe("pendiente");
    });
});
