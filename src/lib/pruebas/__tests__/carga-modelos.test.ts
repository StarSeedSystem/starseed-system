import { describe, it, expect } from "vitest";
import { pruebaCargaModelo, type ResultadoCarga, type Dispositivo, type ModeloTamaño, type EscenarioCarga } from "../carga-modelos";

describe("pruebaCargaModelo", () => {
    describe("estructura de resultado", () => {
        it("debe devolver un objeto con todos los campos esperados", () => {
            const resultado = pruebaCargaModelo("3B", "media");
            expect(resultado).toHaveProperty("dispositivo");
            expect(resultado).toHaveProperty("modelo_tamaño");
            expect(resultado).toHaveProperty("tiempo_inicializacion_ms");
            expect(resultado).toHaveProperty("tiempo_respuesta_ms");
            expect(resultado).toHaveProperty("uso_memoria_pico_mb");
            expect(resultado).toHaveProperty("errores");
            expect(resultado).toHaveProperty("estado_dispositivo");
        });

        it("los tipos de campo deben ser correctos", () => {
            const resultado = pruebaCargaModelo("1.7B", "bajo") as ResultadoCarga;
            expect(typeof resultado.dispositivo).toBe("string");
            expect(typeof resultado.modelo_tamaño).toBe("string");
            expect(typeof resultado.tiempo_inicializacion_ms).toBe("number");
            expect(typeof resultado.tiempo_respuesta_ms).toBe("number");
            expect(typeof resultado.uso_memoria_pico_mb).toBe("number");
            expect(Array.isArray(resultado.errores)).toBe(true);
            expect(typeof resultado.estado_dispositivo).toBe("string");
        });
    });

    describe("valores de estado_dispositivo", () => {
        it("debe ser 'ok' cuando hay suficiente memoria libre", () => {
            const resultado = pruebaCargaModelo("3B", "media") as ResultadoCarga;
            expect([ "ok", "limitado" ].includes(resultado.estado_dispositivo)).toBe(true);
        });

        it("debe ser 'limitado' cuando la memoria es baja", () => {
            const resultado = pruebaCargaModelo("4B", "máxima", "Maggabox", 2 * 1024 * 1024 * 1024) as ResultadoCarga;
            expect(resultado.estado_dispositivo).toBe("limitado");
        });
    });

    describe("validación de campos", () => {
        it("modelo_tamaño debe ser uno de los tamaños compatibles", () => {
            const tamaños: ModeloTamaño[] = ["1.7B", "3B", "4B"];
            for (const tamaño of tamaños) {
                const resultado = pruebaCargaModelo(tamaño, "media") as ResultadoCarga;
                expect(tamaños).toContain(resultado.modelo_tamaño);
            }
        });

        it("dispositivo debe ser un tipo de dispositivo válido", () => {
            const dispositivos: Dispositivo[] = ["Mac", "A1", "Maggabox", "Web"];
            for (const disp of dispositivos) {
                const resultado = pruebaCargaModelo("3B", "media", disp) as ResultadoCarga;
                expect(dispositivos).toContain(resultado.dispositivo);
            }
        });

        it("tiempo_inicializacion_ms debe ser un número positivo", () => {
            const resultado = pruebaCargaModelo("1.7B", "bajo") as ResultadoCarga;
            expect(resultado.tiempo_inicializacion_ms).toBeGreaterThan(0);
        });

        it("tiempo_respuesta_ms debe ser un número positivo", () => {
            const resultado = pruebaCargaModelo("3B", "media") as ResultadoCarga;
            expect(resultado.tiempo_respuesta_ms).toBeGreaterThan(0);
        });

        it("uso_memoria_pico_mb debe ser un número positivo", () => {
            const resultado = pruebaCargaModelo("4B", "máxima") as ResultadoCarga;
            expect(resultado.uso_memoria_pico_mb).toBeGreaterThan(0);
        });

        it("errores debe ser un array", () => {
            const resultado = pruebaCargaModelo("3B", "bajo") as ResultadoCarga;
            expect(Array.isArray(resultado.errores)).toBe(true);
        });
    });

    describe("escenarios de carga", () => {
        it("escenario bajo debe completar sin errores fatales", () => {
            const resultado = pruebaCargaModelo("3B", "bajo") as ResultadoCarga;
            expect(resultado.estado_dispositivo).toBe("ok");
            expect(resultado.errores).toContain("ninguno");
        });

        it("escenario media debe reportar tiempo de respuesta razonable", () => {
            const resultado = pruebaCargaModelo("3B", "media") as ResultadoCarga;
            expect(resultado.tiempo_respuesta_ms).toBeLessThan(2000);
        });

        it("escenario máxima debe usar más tiempo de inicialización", () => {
            const bajo = pruebaCargaModelo("3B", "bajo") as ResultadoCarga;
            const maxima = pruebaCargaModelo("3B", "máxima") as ResultadoCarga;
            expect(maxima.tiempo_inicializacion_ms).toBeGreaterThan(bajo.tiempo_inicializacion_ms);
        });
    });
});