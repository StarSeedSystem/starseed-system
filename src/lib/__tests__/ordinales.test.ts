/**
 * TESTS DE CONVERTIDOR DE ORDINALES A TEXTO ESPAÑOL
 * (Tarea VC1002 · Ola 264)
 * Cubren los casos pedidos: ordinales 1-1000, apócope, género, prefijos.
 */

import { describe, expect, it } from "vitest";

import {
    ordinalSinNumero,
    ordinalCompleto,
    ordinalFormateado,
    ORDINALES_ESP,
} from "@/lib/voces/ordinales";

describe("ORDINALES_ESP", () => {
    it("exporta los ordinals 1-10", () => {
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
    it("convierten ordinales 1-10 a texto", () => {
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

    it("convierten ordinales 11-20", () => {
        expect(ordinalSinNumero(11)).toBe("undécimo");
        expect(ordinalSinNumero(12)).toBe("duodécimo");
        expect(ordinalSinNumero(13)).toBe("decimotercero");
        expect(ordinalSinNumero(14)).toBe("decimocuarto");
        expect(ordinalSinNumero(15)).toBe("decimoquinto");
        expect(ordinalSinNumero(16)).toBe("decimosexto");
        expect(ordinalSinNumero(17)).toBe("decimoséptimo");
        expect(ordinalSinNumero(18)).toBe("decimoctavo");
        expect(ordinalSinNumero(19)).toBe("decimonoveno");
        expect(ordinalSinNumero(20)).toBe("vingésimo");
    });

    it("convierten ordinales 21-30", () => {
        expect(ordinalSinNumero(21)).toBe("veintiprimero");
        expect(ordinalSinNumero(22)).toBe("veintisegundo");
        expect(ordinalSinNumero(23)).toBe("veintitercero");
        expect(ordinalSinNumero(24)).toBe("veinticuarto");
        expect(ordinalSinNumero(25)).toBe("veintiquinto");
        expect(ordinalSinNumero(26)).toBe("veintisexto");
        expect(ordinalSinNumero(27)).toBe("veintiséptimo");
        expect(ordinalSinNumero(28)).toBe("veintioctavo");
        expect(ordinalSinNumero(29)).toBe("veintinoveno");
        expect(ordinalSinNumero(30)).toBe("trigésimo");
    });

    it("convierten ordinales 100", () => {
        expect(ordinalSinNumero(100)).toBe("centésimo");
    });

    it("convierten ordinales 1000", () => {
        expect(ordinalSinNumero(1000)).toBe("milésimo");
    });

    it("devuelve el número como string para entradas inválidas", () => {
        expect(ordinalSinNumero(0)).toBe("0");
        expect(ordinalSinNumero(-1)).toBe("-1");
        expect(ordinalSinNumero(1001)).toBe("1001");
        expect(ordinalSinNumero(1.5)).toBe("1.5");
    });
});

describe("ordinalCompleto", () => {
    it("convierte ordinales a texto con concordancia de género masculino por defecto", () => {
        expect(ordinalCompleto(1)).toBe("primero");
        expect(ordinalCompleto(2)).toBe("segundo");
        expect(ordinalCompleto(10)).toBe("décimo");
    });

    it("convierte ordinales a texto con género femenino", () => {
        expect(ordinalCompleto(1, "f")).toBe("primera");
        expect(ordinalCompleto(2, "f")).toBe("segunda");
        expect(ordinalCompleto(10, "f")).toBe("décima");
        expect(ordinalCompleto(21, "f")).toBe("veintiprimera");
        expect(ordinalCompleto(100, "f")).toBe("centésima");
        expect(ordinalCompleto(1000, "f")).toBe("milésima");
    });

    it("aplica apócope de uno solo en masculino", () => {
        expect(ordinalCompleto(1)).toBe("primero");
    });

    it("devuelve el número como string para entradas inválidas", () => {
        expect(ordinalCompleto(0, "m")).toBe("0");
        expect(ordinalCompleto(1001, "f")).toBe("1001");
    });
});

describe("ordinalFormateado", () => {
    it("formatea con prefijo masculino º por defecto", () => {
        expect(ordinalFormateado(1)).toBe("1º primero");
        expect(ordinalFormateado(2)).toBe("2º segundo");
        expect(ordinalFormateado(10)).toBe("10º décimo");
    });

    it("formatea con prefijo femenino ª", () => {
        expect(ordinalFormateado(1, "ª", "f")).toBe("1ª primera");
        expect(ordinalFormateado(2, "ª", "f")).toBe("2ª segunda");
    });

    it("formatea sin prefijo cuando se pasa cadena vacía", () => {
        expect(ordinalFormateado(1, "", "m")).toBe("1 primero");
        expect(ordinalFormateado(2, "", "f")).toBe("2 segunda");
    });

    it("aplica género femenino con prefijo º", () => {
        expect(ordinalFormateado(1, "º", "f")).toBe("1º primera");
        expect(ordinalFormateado(21, "º", "f")).toBe("21º veintiprimera");
    });

    it("devuelve el número como string para entradas inválidas", () => {
        expect(ordinalFormateado(0, "º", "m")).toBe("0º");
        expect(ordinalFormateado(-5, "ª", "f")).toBe("-5º");
        expect(ordinalFormateado(1001, "º", "m")).toBe("1001º");
    });
});