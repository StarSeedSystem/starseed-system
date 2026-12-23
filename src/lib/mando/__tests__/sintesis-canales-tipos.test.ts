import { describe, expect, it } from "vitest";

import { haceCuanto, ordenSintesis } from "@/lib/mando/sintesis-canales-tipos";

describe("órdenes de las síntesis por canal", () => {
    it("acepta una frase en un canal con síntesis", () => {
        expect(ordenSintesis({ canal: "contactos", texto: "  pausa   una semana " })).toEqual({ canal: "contactos", texto: "pausa una semana" });
    });
    it("rechaza otro canal, un texto vacío o demasiado largo", () => {
        for (const c of [null, { canal: "general", texto: "pausa" }, { canal: "principal", texto: "" }, { canal: "principal", texto: "x".repeat(301) }]) {
            expect(ordenSintesis(c)).toHaveProperty("error");
        }
    });
    it("dice cuánto hace del último contacto", () => {
        expect([haceCuanto(null), haceCuanto(1000), haceCuanto(300_000), haceCuanto(7_200_000)]).toEqual(["sin contacto todavía", "ahora mismo", "hace 5 min", "hace 2 h"]);
    });
});
