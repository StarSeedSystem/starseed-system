import { describe, it, expect } from "vitest";
import { normalizarValores } from "../../../scripts/transformacion/normalizar-salidas";

describe("normalizarValores", () => {
    it("recorta cadenas y redondea números a 2 decimales", () => {
        const entrada = {
            nombre: "  hola mundo  ",
            precio: 19.987654,
            cantidad: 3.1,
            activo: true,
        };
        const esperado = {
            nombre: "hola mundo",
            precio: 19.99,
            cantidad: 3.1,
            activo: "true",
        };
        expect(normalizarValores(entrada)).toEqual(esperado);
    });

    it("convierte booleanos a 'true'/'false' y aplana arrays un nivel", () => {
        const entrada = {
            flags: [true, false, true],
            items: [[1, 2], [3, 4]],
            vacio: [],
            anidado: {
                profundo: [true, false],
            },
        };
        const esperado = {
            flags: ["true", "false", "true"],
            items: [1, 2, 3, 4],
            vacio: [],
            anidado: {
                profundo: ["true", "false"],
            },
        };
        expect(normalizarValores(entrada)).toEqual(esperado);
    });

    it("devuelve objeto vacío sin cambios", () => {
        const entrada = {};
        const esperado = {};
        expect(normalizarValores(entrada)).toEqual(esperado);
    });
});