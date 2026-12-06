/**
 * TESTS DE ASIGNACIÓN DE CAPACIDAD (Tarea CA1201 · capacidad-1002)
 * Función pura `calcularAsignacion`: reparto greedy de RAM maximizando modelos servidos.
 */

import { describe, expect, it } from "vitest";

import { calcularAsignacion, type Solicitud } from "@/lib/capacity-allocator";

const s = (modeloId: string, ramSolicitadaGB: number): Solicitud => ({ modeloId, ramSolicitadaGB });

describe("calcularAsignacion · casos base", () => {
    it("sin solicitudes deja todo el límite sobrante", () => {
        expect(calcularAsignacion([], 16)).toEqual({ asignadas: 0, rechazadas: 0, sobranteGB: 16, detalle: [] });
    });

    it("una solicitud que cabe exacta consume todo el límite", () => {
        expect(calcularAsignacion([s("m1", 16)], 16)).toEqual({
            asignadas: 1, rechazadas: 0, sobranteGB: 0, detalle: [{ modeloId: "m1", cantidad: 1 }],
        });
    });
});

describe("calcularAsignacion · algoritmo greedy", () => {
    it("prefiere las solicitudes pequeñas para servir a más modelos", () => {
        // Límite 10: greedy por tamaño sirve 2+3+4 = 9 y deja fuera el 8.
        const r = calcularAsignacion([s("grande", 8), s("mediano", 4), s("chico", 2), s("medio", 3)], 10);
        expect(r.asignadas).toBe(3);
        expect(r.rechazadas).toBe(1);
        expect(r.sobranteGB).toBe(1);
        // El detalle respeta el orden de primera aparición en la entrada.
        expect(r.detalle).toEqual([
            { modeloId: "mediano", cantidad: 1 },
            { modeloId: "chico", cantidad: 1 },
            { modeloId: "medio", cantidad: 1 },
        ]);
    });

    it("agrupa por modelo y cuenta cuántas instancias se sirven", () => {
        const r = calcularAsignacion([s("m1", 3), s("m1", 3), s("m2", 5)], 10);
        expect(r.asignadas).toBe(2);
        expect(r.rechazadas).toBe(1);
        expect(r.sobranteGB).toBe(4);
        expect(r.detalle).toEqual([{ modeloId: "m1", cantidad: 2 }]);
    });

    it("se detiene cuando ya no cabe ninguna solicitud restante", () => {
        const r = calcularAsignacion([s("a", 6), s("b", 6), s("c", 6)], 10);
        expect(r.asignadas).toBe(1);
        expect(r.rechazadas).toBe(2);
        expect(r.sobranteGB).toBe(4);
    });
});

describe("calcularAsignacion · solicitudes inválidas", () => {
    it("rechaza RAM negativa o cero sin consumir el límite", () => {
        const r = calcularAsignacion([s("negativa", -4), s("cero", 0), s("buena", 2)], 10);
        expect(r.asignadas).toBe(1);
        expect(r.rechazadas).toBe(2);
        expect(r.sobranteGB).toBe(8);
        expect(r.detalle).toEqual([{ modeloId: "buena", cantidad: 1 }]);
    });

    it("rechaza la solicitud que por sí sola supera el límite total", () => {
        const r = calcularAsignacion([s("enorme", 20), s("pequena", 4)], 10);
        expect(r.asignadas).toBe(1);
        expect(r.rechazadas).toBe(1);
        expect(r.sobranteGB).toBe(6);
        expect(r.detalle).toEqual([{ modeloId: "pequena", cantidad: 1 }]);
    });

    it("rechaza valores no finitos (NaN e Infinity)", () => {
        const r = calcularAsignacion([s("nan", Number.NaN), s("infinito", Number.POSITIVE_INFINITY), s("valida", 5)], 10);
        expect(r.asignadas).toBe(1);
        expect(r.rechazadas).toBe(2);
        expect(r.sobranteGB).toBe(5);
    });

    it("con límite cero o negativo rechaza todo y no deja sobrante negativo", () => {
        expect(calcularAsignacion([s("m1", 1)], 0)).toEqual({ asignadas: 0, rechazadas: 1, sobranteGB: 0, detalle: [] });
        const negativo = calcularAsignacion([s("m1", 1)], -8);
        expect(negativo.asignadas).toBe(0);
        expect(negativo.rechazadas).toBe(1);
        expect(negativo.sobranteGB).toBe(0);
    });
});

describe("calcularAsignacion · pureza e invariantes", () => {
    it("no muta el arreglo de entrada", () => {
        const original: Solicitud[] = [s("a", 8), s("b", 2), s("c", 3)];
        const copia = original.map((x) => ({ ...x }));
        calcularAsignacion(original, 10);
        expect(original).toEqual(copia);
    });

    it("asignadas + rechazadas siempre suma el total de solicitudes", () => {
        const entrada = [s("a", 4), s("b", -1), s("c", 100), s("d", 0), s("e", 1)];
        const r = calcularAsignacion(entrada, 5);
        expect(r.asignadas + r.rechazadas).toBe(entrada.length);
    });

    it("usa tolerancia de coma flotante para no perder un ajuste exacto", () => {
        const r = calcularAsignacion([s("a", 0.1), s("b", 0.2)], 0.3);
        expect(r.asignadas).toBe(2);
        expect(r.rechazadas).toBe(0);
        expect(r.sobranteGB).toBeCloseTo(0, 9);
    });
});
