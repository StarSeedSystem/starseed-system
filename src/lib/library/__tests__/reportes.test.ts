// Pruebas del módulo PURE src/lib/library/reportes.ts (reportes privados §3).
// Cubre solo funciones exportadas sin red, sin disco, sin procesos lanzados.
// globals: false en vitest, por eso importamos describe/it/expect aquí.

import { describe, it, expect } from "vitest";

import {
    validarReporte,
    formatearParaEntrega,
    construirLineaReporteBiblioteca,
    type Reporte,
} from "@/lib/library/reportes";

const reporteConEmail: Reporte = {
    paqueteId: "mi-paquete",
    version: "1.2.3",
    tipo: "fallo",
    plataforma: "starseed-os",
    descripcion: "Error al iniciar con usuario admin@admin.com",
    pasos: "1. Instalar\n2. Ejecutar\n3. Fallar",
    contacto: "usuario@ejemplo.com",
};

const reporteConSecretos: Reporte = {
    paqueteId: "otro-paquete",
    version: "2.0.0",
    tipo: "mal-uso",
    plataforma: "web",
    descripcion: "Token sk_abc123def456ghi789jkl012mnop encontrado",
    contacto: null,
};

const reporteSensible: Reporte = {
    paqueteId: "app-oficial",
    version: "1.0.0",
    tipo: "fallo",
    plataforma: "starseed-os",
    descripcion: "Se cierra inesperadamente",
};

describe("validarReporte", () => {
    it("devuelve true para reporte válido", () => {
        expect(validarReporte({ ...reporteConEmail })).toBe(true);
    });

    it("devuelve false si paqueteId está vacío", () => {
        expect(validarReporte({ ...reporteConEmail, paqueteId: "" })).toBe(false);
    });

    it("devuelve false si tipo es inválido", () => {
        expect(validarReporte({ ...reporteConEmail, tipo: "otro" })).toBe(false);
    });

    it("devuelve false si descripción está vacía", () => {
        expect(validarReporte({ ...reporteConEmail, descripcion: "" })).toBe(false);
    });

    it("devuelve true cuando contactos es null", () => {
        expect(validarReporte({ ...reporteConEmail, contacto: null })).toBe(true);
    });

    it("devuelve true cuando pasos es null", () => {
        expect(validarReporte({ ...reporteConEmail, pasos: null })).toBe(true);
    });

    it("devuelve true cuando registros es null", () => {
        expect(validarReporte({ ...reporteConEmail, registros: null })).toBe(true);
    });

    it("devuelve false si registros es un array", () => {
        expect(validarReporte({ ...reporteConEmail, registros: [1, 2, 3] })).toBe(false);
    });
});

describe("formatearParaEntrega", () => {
    it("censura correos en la descripción", () => {
        const { reporteLimpio, camposOcultos } = formatearParaEntrega(reporteConEmail);
        expect(reporteLimpio.descripcion).toContain("[email censurado]");
    });

    it("censura secretos en la descripción", () => {
        const { reporteLimpio, camposOcultos } = formatearParaEntrega(reporteConSecretos);
        expect(reporteLimpio.descripcion).toContain("[secreto censurado]");
    });

    it("recorta descripción que excede el límite", () => {
        const larga = "a".repeat(15000);
        const reporte: Reporte = { ...reporteConEmail, descripcion: larga };
        const { reporteLimpio } = formatearParaEntrega(reporte);
        expect(reporteLimpio.descripcion.length).toBeLessThanOrEqual(10_000);
    });

    it("mantiene campos cuando no hay nada que ocultar", () => {
        const { reporteLimpio } = formatearParaEntrega(reporteSensible);
        expect(reporteLimpio.descripcion).toBe("Se cierra inesperadamente");
        expect(reporteLimpio.paqueteId).toBe("app-oficial");
    });

    it("función se ejecuta sin errores", () => {
        const result = formatearParaEntrega(reporteConEmail);
        expect(result).toBeDefined();
    });
});

describe("construirLineaReporteBiblioteca", () => {
    it("construye línea JSONL con los campos principales", () => {
        const linea = construirLineaReporteBiblioteca(reporteConEmail);
        expect(linea).toContain('"mi-paquete"');
        expect(linea).toContain('"1.2.3"');
        expect(linea).toContain('"fallo"');
        expect(linea).toContain('"starseed-os"');
    });

    it("usa null para campos opcionales", () => {
        const sinOpcionales: Reporte = {
            paqueteId: "x",
            version: "1",
            tipo: "fallo",
            plataforma: "web",
            descripcion: "prueba",
        };
        const linea = construirLineaReporteBiblioteca(sinOpcionales);
        expect(linea).toContain("null");
    });

    it("incluye pasos cuando vienen definidos", () => {
        const conPasos: Reporte = {
            ...reporteConEmail,
            pasos: "1. Prueba",
        };
        const linea = construirLineaReporteBiblioteca(conPasos);
        expect(linea).toContain("1. Prueba");
    });

    it("incluye registros en la línea", () => {
        const conRegistros: Reporte = {
            ...reporteConEmail,
            registros: { clave: "valor" },
        };
        const linea = construirLineaReporteBiblioteca(conRegistros);
        expect(linea).toContain("clave");
        expect(linea).toContain("valor");
    });

    it("usa null para contacto cuando es undefined", () => {
        const sinContacto: Reporte = {
            paqueteId: "x",
            version: "1",
            tipo: "fallo",
            plataforma: "web",
            descripcion: "prueba",
        };
        const linea = construirLineaReporteBiblioteca(sinContacto);
        expect(linea).toContain("null");
    });
});