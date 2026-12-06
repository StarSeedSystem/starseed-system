import { describe, it, expect } from "vitest";
import {
    leerConfiguracion,
    obtenerParametrosPorDefecto,
    obtenerReglasValidacion,
    validarParametros,
    ConfiguracionCapacidad1002,
    ParametrosPorDefecto,
} from "../../lib/capacidad-1002";

describe("Módulo capacidad-1002", () => {
    describe("leerConfiguracion", () => {
        it("debe leer la configuración completa", () => {
            const config = leerConfiguracion();
            expect(config).toBeDefined();
            expect(config.nombre).toBe("capacidad-1002");
            expect(config.version).toBe("1.0.0");
        });

        it("debe devolver un objeto con las propiedades correctas", () => {
            const config = leerConfiguracion();
            expect(config).toHaveProperty("nombre");
            expect(config).toHaveProperty("version");
            expect(config).toHaveProperty("parametrosPorDefecto");
            expect(config).toHaveProperty("reglasValidacion");
        });
    });

    describe("obtenerParametrosPorDefecto", () => {
        it("debe devolver los parámetros por defecto", () => {
            const params = obtenerParametrosPorDefecto();
            expect(params.maxAgentes).toBe(10);
            expect(params.memoriaMaximaMB).toBe(512);
            expect(params.tiempoLatidoSegundos).toBe(300);
            expect(params.habilitarHistorial).toBe(true);
            expect(params.consumoSupabaseLIMITE_DIA).toBe(1000);
        });
    });

    describe("obtenerReglasValidacion", () => {
        it("debe devolver las reglas de validación", () => {
            const reglas = obtenerReglasValidacion();
            expect(reglas).toHaveProperty("maxAgentesDebeSerEnteroPositivo");
            expect(reglas).toHaveProperty("memoriaMaximaDebeSerMultipleDe100");
            expect(reglas).toHaveProperty("tiempoLatidoRangoValido");
            expect(reglas).toHaveProperty("habilitarHistorialBooleano");
            expect(reglas).toHaveProperty("consumoSupabaseLIMITE_DIAEnteroPositivo");
        });
    });

    describe("validarParametros", () => {
        it("debe aceptar parámetros válidos", () => {
            const errores = validarParametros({
                maxAgentes: 10,
                memoriaMaximaMB: 512,
                tiempoLatidoSegundos: 300,
                habilitarHistorial: true,
                consumoSupabaseLIMITE_DIA: 1000,
            });
            expect(errores).toEqual([]);
        });

        it("debe rechazar maxAgentes negativo", () => {
            const errores = validarParametros({ maxAgentes: -1 });
            expect(errores.length).toBeGreaterThan(0);
        });

        it("debe rechazar memoriaMaximaMB no múltiplo de 100", () => {
            const errores = validarParametros({ memoriaMaximaMB: 250 });
            expect(errores.length).toBeGreaterThan(0);
        });

        it("debe rechazar tiempoLatidoSegundos fuera de rango", () => {
            const erroresFueraDeRango = validarParametros({ tiempoLatidoSegundos: 30 });
            expect(erroresFueraDeRango.length).toBeGreaterThan(0);

            const erroresDemasiadoAlto = validarParametros({ tiempoLatidoSegundos: 1000 });
            expect(erroresDemasiadoAlto.length).toBeGreaterThan(0);
        });
    });
});