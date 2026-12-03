import { describe, it, expect } from "vitest";
import { validarSistema, type DatosSistema, type ResultadoSalud } from "../health-check";

describe("validarSistema", () => {
    it("devuelve normal cuando el disco libre es >80%", () => {
        const datos: DatosSistema = { gbDiscoLibre: 90, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(resultado.estado).toBe("normal");
    });

    it("devuelve atencion cuando el disco libre está entre 50% y 80%", () => {
        const datos: DatosSistema = { gbDiscoLibre: 65, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(resultado.estado).toBe("atencion");
    });

    it("devuelve critical cuando el disco libre es <50%", () => {
        const datos: DatosSistema = { gbDiscoLibre: 30, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(resultado.estado).toBe("critical");
    });

    it("maneja valores negativos como critical", () => {
        const datos: DatosSistema = { gbDiscoLibre: -10, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(resultado.estado).toBe("critical");
    });

    it("maneja NaN como critical", () => {
        const datos: DatosSistema = { gbDiscoLibre: NaN, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(resultado.estado).toBe("critical");
    });

    it("maneja valores >100 como normal (cap al 100%)", () => {
        const datos: DatosSistema = { gbDiscoLibre: 150, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(resultado.estado).toBe("normal");
    });

    it("devuelve mensaje descriptivo", () => {
        const datos: DatosSistema = { gbDiscoLibre: 30, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(typeof resultado.mensaje).toBe("string");
        expect(resultado.mensaje.length).toBeGreaterThan(0);
    });

    it("devuelve array de acciones", () => {
        const datos: DatosSistema = { gbDiscoLibre: 30, porcentajeMemoria: 50, procesosActivos: 100 };
        const resultado = validarSistema(datos);
        expect(Array.isArray(resultado.acciones)).toBe(true);
    });
});