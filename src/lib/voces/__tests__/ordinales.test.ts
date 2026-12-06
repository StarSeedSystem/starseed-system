import { describe, it, expect } from "vitest";
import {
    ordinalSinNumero,
    ordinalCompleto,
    ordinalFormateado,
    ORDINALES_ESP,
} from "../ordinales";

describe("ORDINALES_ESP", () => {
    it("contiene los ordinales del 1 al 10", () => {
        expect(ORDINALES_ESP[1]).toBe("primero");
        expect(ORDINALES_ESP[2]).toBe("segundo");
        expect(ORDINALES_ESP[3]).toBe("tercero");
        expect(ORDINALES_ESP[4]).toBe("cuarto");
        expect(ORDINALES_ESP[5]).toBe("quinto");
        expect(ORDINALES_ESP[6]).toBe("sexto");
        expect(ORDINALES_ESP[7]).toBe("séptimo");
        expect(ORDINALES_ESP[8]).toBe("octavo");
        expect(ORDINALES_ESP[9]).toBe("noveno");
        expect(ORDINALES_ESP[10]).toBe("décimo");
    });
});

describe("ordinalSinNumero", () => {
    it("convierte ordinales 1-10", () => {
        expect(ordinalSinNumero(1)).toBe("primero");
        expect(ordinalSinNumero(2)).toBe("segundo");
        expect(ordinalSinNumero(3)).toBe("tercero");
        expect(ordinalSinNumero(4)).toBe("cuarto");
        expect(ordinalSinNumero(5)).toBe("quinto");
        expect(ordinalSinNumero(6)).toBe("sexto");
        expect(ordinalSinNumero(7)).toBe("séptimo");
        expect(ordinalSinNumero(8)).toBe("octavo");
        expect(ordinalSinNumero(9)).toBe("noveno");
        expect(ordinalSinNumero(10)).toBe("décimo");
    });

    it("convierte ordinales 11-20", () => {
        expect(ordinalSinNumero(11)).toBe("undécimo");
        expect(ordinalSinNumero(12)).toBe("duodécimo");
        expect(ordinalSinNumero(13)).toBe("decimotercero");
        expect(ordinalSinNumero(14)).toBe("decimocuarto");
        expect(ordinalSinNumero(15)).toBe("decimoquinto");
        expect(ordinalSinNumero(16)).toBe("decimosexto");
        expect(ordinalSinNumero(17)).toBe("decimoséptimo");
        expect(ordinalSinNumero(18)).toBe("decimoctavo");
        expect(ordinalSinNumero(19)).toBe("decimonoveno");
    });

    it("convierte ordinales compuestos 21-99", () => {
        expect(ordinalSinNumero(21)).toBe("veintiprimero");
        expect(ordinalSinNumero(22)).toBe("veintisegundo");
        expect(ordinalSinNumero(23)).toBe("veintitercero");
        expect(ordinalSinNumero(24)).toBe("veinticuarto");
        expect(ordinalSinNumero(25)).toBe("veintiquinto");
        expect(ordinalSinNumero(31)).toBe("trigésimoprimero");
        expect(ordinalSinNumero(32)).toBe("trigésimosegundo");
    });

    it("devuelve el número como string para entradas inválidas", () => {
        expect(ordinalSinNumero(0)).toBe("0");
        expect(ordinalSinNumero(-1)).toBe("-1");
        expect(ordinalSinNumero(1001)).toBe("1001");
        expect(ordinalSinNumero(1.5)).toBe("1.5");
    });

    it("maneja el caso de 100", () => {
        expect(ordinalSinNumero(100)).toBe("centésimo");
    });
});

describe("ordinalCompleto", () => {
    it("convierte ordinales con género masculino por defecto", () => {
        expect(ordinalCompleto(1)).toBe("primero");
        expect(ordinalCompleto(21)).toBe("veintiprimero");
        expect(ordinalCompleto(100)).toBe("centésimo");
    });

    it("convierte ordinales con género femenino", () => {
        expect(ordinalCompleto(1, "f")).toBe("primera");
        expect(ordinalCompleto(2, "f")).toBe("segunda");
        expect(ordinalCompleto(100, "f")).toBe("centésima");
    });

    it("devuelve el número como string para entradas inválidas", () => {
        expect(ordinalCompleto(0, "f")).toBe("0");
        expect(ordinalCompleto(1001, "m")).toBe("1001");
        expect(ordinalCompleto(-5)).toBe("-5");
    });
});

describe("ordinalFormateado", () => {
    it("formatea con prefijo º por defecto", () => {
        expect(ordinalFormateado(1)).toBe("1º primero");
        expect(ordinalFormateado(2)).toBe("2º segundo");
        expect(ordinalFormateado(21)).toBe("21º veintiprimero");
    });

    it("formatea con prefijo ª para femenino", () => {
        expect(ordinalFormateado(1, "ª", "f")).toBe("1ª primera");
        expect(ordinalFormateado(2, "ª", "f")).toBe("2ª segunda");
    });

    it("formatea sin prefijo cuando se pasa cadena vacía", () => {
        expect(ordinalFormateado(1, "", "m")).toBe("1 primero");
        expect(ordinalFormateado(21, "", "f")).toBe("21 veintiprimera");
    });

    it("devuelve el número como string para entradas inválidas", () => {
        expect(ordinalFormateado(0, "º", "m")).toBe("0º");
        expect(ordinalFormateado(1001, "º", "m")).toBe("1001º");
    });

    it("maneja el caso de 100º", () => {
        expect(ordinalFormateado(100, "º", "m")).toBe("100º centésimo");
    });

    it("maneja el caso de 1000º", () => {
        expect(ordinalFormateado(1000, "º", "m")).toBe("1000º milésimo");
    });
});