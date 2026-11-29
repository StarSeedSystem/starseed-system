/** PRU1128A · validación pura del resultado de una orden `prueba-control` y del nombre del archivo del buzón. */
import { describe, expect, it } from "vitest";
import { leerResultadoPrueba, nombreResultadoPrueba } from "../resultado-prueba";

const valido = { tipo: "resultado-prueba", id: "prueba-ctrl-001", resultado: { ok: true, motivo: "aceptada" } };

describe("leerResultadoPrueba", () => {
    it("acepta la forma exacta y recorta el motivo a 120", () => {
        expect(leerResultadoPrueba(valido)).toEqual({ tipo: "resultado-prueba", id: "prueba-ctrl-001", resultado: { ok: true, motivo: "aceptada" } });
        const largo = leerResultadoPrueba({ ...valido, resultado: { ok: false, motivo: "x".repeat(200) } });
        expect(largo?.resultado.motivo).toHaveLength(120);
    });

    it("rechaza lo que no es del tipo, sin id, sin ok o sin motivo", () => {
        expect(leerResultadoPrueba(null)).toBeNull();
        expect(leerResultadoPrueba({ ...valido, tipo: "otra" })).toBeNull();
        expect(leerResultadoPrueba({ tipo: "resultado-prueba", resultado: { ok: true, motivo: "x" } })).toBeNull();
        expect(leerResultadoPrueba({ ...valido, resultado: { motivo: "x" } })).toBeNull();
        expect(leerResultadoPrueba({ ...valido, resultado: { ok: true } })).toBeNull();
    });

    it("rechaza ids con barra, barra invertida, espacio o vacío", () => {
        for (const id of ["a/b", "a\\b", "a b", "", "x".repeat(65)]) {
            expect(leerResultadoPrueba({ ...valido, id })).toBeNull();
        }
    });

    it("limpia caracteres de control del motivo", () => {
        const r = leerResultadoPrueba({ ...valido, resultado: { ok: false, motivo: "fallo\nsegundo\ttercero" } });
        expect(r?.resultado.motivo).toBe("fallo segundo tercero");
    });
});

describe("nombreResultadoPrueba", () => {
    it("construye <id>.resultado.json solo con un id válido", () => {
        expect(nombreResultadoPrueba("prueba-ctrl-001")).toBe("prueba-ctrl-001.resultado.json");
        expect(nombreResultadoPrueba("a/b")).toBeNull();
        expect(nombreResultadoPrueba("a\\b")).toBeNull();
        expect(nombreResultadoPrueba("a b")).toBeNull();
        expect(nombreResultadoPrueba("")).toBeNull();
    });
});
