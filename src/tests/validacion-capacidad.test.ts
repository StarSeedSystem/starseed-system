import { describe, it, expect } from "vitest";
import { validar } from "../lib/validacion-capacidad";

describe("validar capacidad-1002", () => {
    it("debe fallar con datos nulos o indefinidos", () => {
        const resultado = validar(null);
        expect(resultado.válido).toBe(false);
        expect(resultado.errores).toContain("Los datos deben ser un objeto no nulo.");
    });

    it("debe fallar con datos de tipo incorrecto", () => {
        const resultado = validar("no es un objeto");
        expect(resultado.válido).toBe(false);
        expect(resultado.errores).toContain("Los datos deben ser un objeto no nulo.");
    });

    it("debe aceptar datos válidos dentro del rango", () => {
        const datos = { id: 1, capacidad: 500 };
        const resultado = validar(datos);
        expect(resultado.válido).toBe(true);
        expect(resultado.errores).toHaveLength(0);
    });

    it("debe detectar tipo incorrecto para campos internos", () => {
        const datos = { id: "uno", capacidad: 500 };
        const resultado = validar(datos);
        expect(resultado.válido).toBe(false);
        expect(resultado.errores).toContain("El campo 'id' debe ser un número.");
    });

    it("debe detectar valores fuera de los límites de capacidad", () => {
        const datos = { id: 1, capacidad: 1500 };
        const resultado = validar(datos);
        expect(resultado.válido).toBe(false);
        expect(resultado.errores).toContain("El campo 'capacidad' debe ser un número entre 0 y 1000.");
    });
});
