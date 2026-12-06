import { describe, expect, it } from "vitest";
import {
    agruparPorFamilia,
    huerfanas,
    duplicadas,
    pruebasDeNeurona,
    pruebasSinManos,
    resumirCatalogo,
    type PruebaCatalogo,
} from "./resumen-catalogo";

describe("resumen-catalogo", () => {
    const catalogo: PruebaCatalogo[] = [
        { id: "P001", familia: "Física", quienPuede: ["NeuronaA", "NeuronaB"] },
        { id: "P002", familia: "Física", quienPuede: ["NeuronaA"] },
        { id: "P003", familia: "Mental", quienPuede: ["NeuronaB"] },
        { id: "P004", familia: "Mental", quienPuede: ["NeuronaC"], requiereManos: true },
        { id: "P005", familia: "Espiritual", quienPuede: [] },
        { id: "P006", familia: "Espiritual", quienPuede: ["NeuronaA"] },
        { id: "P001", familia: "Física", quienPuede: ["NeuronaA", "NeuronaB"] },
    ];

    it("agrupa pruebas por familia", () => {
        const resultado = agruparPorFamilia(catalogo);
        expect(resultado).toEqual({
            Física: 3,
            Mental: 2,
            Espiritual: 2,
        });
    });

    it("filtra pruebas por neurona", () => {
        const resultado = pruebasDeNeurona(catalogo, "NeuronaA");
        expect(resultado.map(p => p.id)).toEqual(["P001", "P002", "P006", "P001"]);
    });

    it("devuelve pruebas sin requerir manos", () => {
        const resultado = pruebasSinManos(catalogo);
        expect(resultado.map(p => p.id).sort()).toEqual(["P001", "P001", "P002", "P003", "P005", "P006"]);
    });

    it("identifica pruebas huérfanas", () => {
        const resultado = huerfanas(catalogo);
        expect(resultado).toEqual(["P005"]);
    });

    it("identifica pruebas duplicadas", () => {
        const resultado = duplicadas(catalogo);
        expect(resultado).toEqual(["P001"]);
    });

    it("resumen del catálogo", () => {
        const resultado = resumirCatalogo(catalogo);
        expect(resultado.total).toBe(7);
        expect(resultado.familias).toBe(3);
        expect(resultado.sinManos).toBe(6);
        expect(resultado.huerfanas).toEqual(["P005"]);
        expect(resultado.duplicadas).toEqual(["P001"]);
    });

    it("no muta la entrada", () => {
        const original = JSON.stringify(catalogo);
        agruparPorFamilia(catalogo);
        pruebasDeNeurona(catalogo, "NeuronaA");
        pruebasSinManos(catalogo);
        resumirCatalogo(catalogo);
        huerfanas(catalogo);
        duplicadas(catalogo);
        expect(JSON.stringify(catalogo)).toBe(original);
    });

    it("maneja catálogo vacío", () => {
        expect(agruparPorFamilia([])).toEqual({});
        expect(pruebasDeNeurona([], "NeuronaA")).toEqual([]);
        expect(pruebasSinManos([])).toEqual([]);
        expect(huerfanas([])).toEqual([]);
        expect(duplicadas([])).toEqual([]);
        expect(resumirCatalogo([])).toEqual({ total: 0, familias: 0, sinManos: 0, huerfanas: [], duplicadas: [] });
    });
});