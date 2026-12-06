/**
 * Pruebas puras del detector de capacidad Bonsai (tarea CAP1201 · capacidad-1002).
 * Comprueba umbrales exactos y rangos de GB; sin red, disco ni procesos.
 */

import { describe, expect, it } from "vitest";

import {
    MODELOS_TERNARY_BONSAI,
    detectar_capacidad_actual,
    type ModeloTernaryBonsai,
} from "../cap-detector-1201";

const idDe = (modelo: ModeloTernaryBonsai | null): string | null =>
    modelo ? modelo.id : null;

describe("MODELOS_TERNARY_BONSAI · catálogo", () => {
    it("está ordenado por umbral creciente y cada tamaño cabe en su mínimo", () => {
        expect(MODELOS_TERNARY_BONSAI.length).toBeGreaterThan(0);
        let umbralAnterior = 0;
        for (const modelo of MODELOS_TERNARY_BONSAI) {
            expect(modelo.minimoGB).toBeGreaterThan(umbralAnterior);
            expect(modelo.tamanoGB).toBeLessThanOrEqual(modelo.minimoGB);
            expect(modelo.tamanoGB).toBeGreaterThan(0);
            umbralAnterior = modelo.minimoGB;
        }
    });
});

describe("detectar_capacidad_actual · umbrales", () => {
    it("por debajo del primer umbral no hay modelo compatible", () => {
        const resultado = detectar_capacidad_actual(0.49);
        expect(resultado.modelo).toBeNull();
        expect(resultado.disponibleGB).toBe(0.49);
        expect(resultado.motivo).toMatch(/insuficiente/i);
    });

    it("con 0 GB tampoco hay modelo y no lanza", () => {
        expect(idDe(detectar_capacidad_actual(0).modelo)).toBeNull();
    });

    it("el umbral de 0,5 GB es inclusivo y elige la 1.7B", () => {
        expect(idDe(detectar_capacidad_actual(0.5).modelo)).toBe("ternary-bonsai-1.7b");
    });

    it("0,99 GB sigue en la 1.7B", () => {
        expect(idDe(detectar_capacidad_actual(0.99).modelo)).toBe("ternary-bonsai-1.7b");
    });

    it("1 GB elige la 4B", () => {
        expect(idDe(detectar_capacidad_actual(1).modelo)).toBe("ternary-bonsai-4b");
    });

    it("1,99 GB sigue en la 4B", () => {
        expect(idDe(detectar_capacidad_actual(1.99).modelo)).toBe("ternary-bonsai-4b");
    });

    it("2 GB elige la 8B", () => {
        expect(idDe(detectar_capacidad_actual(2).modelo)).toBe("ternary-bonsai-8b");
    });

    it("5,99 GB sigue en la 8B", () => {
        expect(idDe(detectar_capacidad_actual(5.99).modelo)).toBe("ternary-bonsai-8b");
    });

    it("6 GB elige la Ternary Bonsai 2.5 27B", () => {
        expect(idDe(detectar_capacidad_actual(6).modelo)).toBe("ternary-bonsai2.5-27b");
    });

    it("mucho espacio se queda en el modelo mayor del catálogo", () => {
        expect(idDe(detectar_capacidad_actual(512).modelo)).toBe("ternary-bonsai2.5-27b");
    });
});

const rangos = MODELOS_TERNARY_BONSAI.map((modelo, indice) => ({
    id: modelo.id,
    minimo: modelo.minimoGB,
    previo: indice > 0 ? MODELOS_TERNARY_BONSAI[indice - 1].id : null,
}));

describe("detectar_capacidad_actual · rangos de modelos", () => {
    it.each(rangos)(
        "$id se detecta justo en su umbral de $minimo GB",
        ({ id, minimo, previo }) => {
            expect(idDe(detectar_capacidad_actual(minimo).modelo)).toBe(id);
            if (previo !== null) {
                expect(idDe(detectar_capacidad_actual(minimo - 0.01).modelo)).toBe(previo);
            }
        },
    );

    it("el modelo elegido siempre cabe en el espacio disponible", () => {
        for (const gb of [0.5, 1, 2, 6, 32]) {
            const resultado = detectar_capacidad_actual(gb);
            expect(resultado.modelo).not.toBeNull();
            expect(resultado.modelo!.tamanoGB).toBeLessThanOrEqual(gb);
        }
    });

    it("el motivo nombra el modelo y su formato", () => {
        const resultado = detectar_capacidad_actual(2);
        expect(resultado.motivo).toContain("Ternary Bonsai 8B");
        expect(resultado.motivo).toContain("GGUF");
    });
});

describe("detectar_capacidad_actual · entrada inválida", () => {
    it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
        "rechaza %s con un Error en español",
        (valor) => {
            expect(() => detectar_capacidad_actual(valor)).toThrow(/espacio.*finito/i);
        },
    );
});

describe("detectar_capacidad_actual · pureza", () => {
    it("es determinista para la misma entrada", () => {
        expect(detectar_capacidad_actual(8)).toEqual(detectar_capacidad_actual(8));
    });

    it("no convierte en compatible un modelo mayor por redondeo", () => {
        expect(idDe(detectar_capacidad_actual(5.999999).modelo)).toBe("ternary-bonsai-8b");
    });
});
