import { describe, it, expect } from "vitest";
import {
    encajeBonsai,
    resumenEncaje,
    CANDIDATOS_BONSAI,
    type Neurona,
} from "../encaje-bonsai";

describe("encaje-bonsai", () => {
    describe("tipos y candidatos", () => {
        it("exporta el tipo Neurona con sus cuatro valores", () => {
            const neuronas: Neurona[] = ["servidor", "computadora", "movil", "web"];
            expect(neuronas).toHaveLength(4);
        });

        it("CANDIDATOS_BONSAI contiene los cinco modelos especificados", () => {
            const ids = CANDIDATOS_BONSAI.map((c) => c.id);
            expect(ids).toContain("bonsai-2.5-27b");
            expect(ids).toContain("bonsai-2-9b");
            expect(ids).toContain("bonsai-2-4b");
            expect(ids).toContain("bonsai-2-2b");
            expect(ids).toContain("bonsai-1.7b-onnx");
        });

        it("cada candidato tiene las propiedades requeridas", () => {
            for (const c of CANDIDATOS_BONSAI) {
                expect(c).toHaveProperty("id");
                expect(c).toHaveProperty("nombre");
                expect(c).toHaveProperty("tamanoMb");
                expect(c).toHaveProperty("neuronaMinima");
            }
        });
    });

    describe("encajeBonsai", () => {
        it("neurona servidor con 18 GB libres elige 27B", () => {
            const resultado = encajeBonsai({ neurona: "servidor", memoriaLibreMb: 18000 });
            expect(resultado.cabe).toBe(true);
            expect(resultado.modelo).toBe("bonsai-2.5-27b");
        });

        it("neurona servidor con 3 GB libres elige 9B", () => {
            const resultado = encajeBonsai({ neurona: "servidor", memoriaLibreMb: 3000 });
            expect(resultado.cabe).toBe(true);
            expect(resultado.modelo).toBe("bonsai-2-9b");
        });

        it("neurona movil con 700 MB elige 2B", () => {
            const resultado = encajeBonsai({ neurona: "movil", memoriaLibreMb: 700 });
            expect(resultado.cabe).toBe(true);
            expect(resultado.modelo).toBe("bonsai-2-2b");
        });

        it("neurona computadora con 1200 MB elige 4B", () => {
            const resultado = encajeBonsai({ neurona: "computadora", memoriaLibreMb: 1200 });
            expect(resultado.cabe).toBe(true);
            expect(resultado.modelo).toBe("bonsai-2-4b");
        });

        it("neurona web elige ONNX", () => {
            const resultado = encajeBonsai({ neurona: "web", memoriaLibreMb: 600 });
            expect(resultado.cabe).toBe(true);
            expect(resultado.modelo).toBe("bonsai-1.7b-onnx");
        });

        it("memoria insuficiente devuelve cabe false con sugerenciaRemota true", () => {
            const resultado = encajeBonsai({ neurona: "servidor", memoriaLibreMb: 100 });
            expect(resultado.cabe).toBe(false);
            expect(resultado.sugerenciaRemota).toBe(true);
            expect(resultado.motivo).toBeDefined();
        });

        it("memoria muy baja en móvil devuelve cabe false", () => {
            const resultado = encajeBonsai({ neurona: "movil", memoriaLibreMb: 10 });
            expect(resultado.cabe).toBe(false);
            expect(resultado.sugerenciaRemota).toBe(true);
        });
    });

    describe("resumenEncaje", () => {
        it("cuenta y ordena por tamaño descendente", () => {
            const lista = [
                { modelo: "bonsai-2-9b", cabe: true },
                { modelo: "bonsai-2-4b", cabe: true },
                { modelo: "bonsai-2-9b", cabe: true },
                { modelo: "bonsai-1.7b-onnx", cabe: true },
                { modelo: null, cabe: false },
            ];
            const resumen = resumenEncaje(lista);
            expect(resumen).toHaveLength(3);
            expect(resumen[0].modelo).toBe("bonsai-2-9b");
            expect(resumen[0].count).toBe(2);
            expect(resumen[1].modelo).toBe("bonsai-2-4b");
            expect(resumen[1].count).toBe(1);
            expect(resumen[2].modelo).toBe("bonsai-1.7b-onnx");
            expect(resumen[2].count).toBe(1);
        });

        it("solo cuenta modelos que caben (cabe true)", () => {
            const lista = [
                { modelo: "bonsai-2-9b", cabe: true },
                { modelo: "bonsai-2-4b", cabe: true },
                { modelo: null, cabe: false },
                { modelo: "bonsai-2-9b", cabe: true },
            ];
            const resumen = resumenEncaje(lista);
            expect(resumen).toHaveLength(2);
            expect(resumen[0].count).toBe(2);
            expect(resumen[1].count).toBe(1);
        });
    });
});
