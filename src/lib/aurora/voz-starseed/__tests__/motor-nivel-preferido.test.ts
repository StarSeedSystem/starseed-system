// src/lib/aurora/voz-starseed/__tests__/motor-nivel-preferido.test.ts
/** Prueba PURA: el nivel que suena respeta lo pedido antes que lo automático. */

import { describe, expect, it } from "vitest";
import { nivelDelTurno } from "../motor";

const AUTO = { preferencia: "auto" as const, automatico: "nube" as const, uso: "conversacion" as const };

describe("nivelDelTurno", () => {
    it("sin elección manda el nivel automático", () => {
        expect(nivelDelTurno(AUTO)).toBe("nube");
    });
    it("el nivel preferido gana al automático", () => {
        expect(nivelDelTurno({ ...AUTO, preferencia: "minima" })).toBe("minima");
        expect(nivelDelTurno({ ...AUTO, preferencia: "alta" })).toBe("alta");
    });
    it("el nivel forzado en el turno gana al preferido", () => {
        expect(nivelDelTurno({ ...AUTO, preferencia: "minima", explicito: "ligera" })).toBe("ligera");
    });
    it("el tope del uso sigue: «estudio» solo para lo largo", () => {
        expect(nivelDelTurno({ ...AUTO, preferencia: "estudio" })).toBe("alta");
        expect(nivelDelTurno({ ...AUTO, preferencia: "estudio", uso: "lectura" })).toBe("estudio");
    });
});
