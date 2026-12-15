import { describe, it, expect } from "vitest";

import { vistaBucle, type FaseBucle } from "../bucle-automejora";

describe("FaseBucle", () => {
    it("define las 10 fases exactas del bucle de automejora", () => {
        const fases: FaseBucle[] = [
            "espera-candidata",
            "promoviendo",
            "actualizando",
            "precondiciones",
            "probando",
            "evaluando",
            "verde",
            "analizando",
            "esperando-integracion",
            "parado",
        ];
        expect(fases).toHaveLength(10);
    });
});

describe("vistaBucle", () => {
    describe("entrada nula o texto", () => {
        it("devuelve fase desconocida con entrada null", () => {
            const r = vistaBucle(null);
            expect(r.fase).toBe("desconocida");
            expect(r.titulo).toBe("Sin datos del bucle");
            expect(r.iteracion).toBe(0);
        });

        it("devuelve fase desconocida con texto arbitrario", () => {
            const r = vistaBucle("texto cualquiera");
            expect(r.fase).toBe("desconocida");
            expect(r.titulo).toBe("Sin datos del bucle");
        });
    });

    describe("fase espera-candidata", () => {
        it("muestra título y explicación para espera-candidata", () => {
            const r = vistaBucle({ fase: "espera-candidata" });
            expect(r.fase).toBe("espera-candidata");
            expect(r.titulo).toBe("Esperando candidata");
            expect(r.explicacion).toBe("Hay una versión nueva disponible; el bucle está revisándola.");
        });
    });

    describe("fase promoviendo", () => {
        it("muestra título y explicación para promoviendo", () => {
            const r = vistaBucle({ fase: "promoviendo" });
            expect(r.fase).toBe("promoviendo");
            expect(r.titulo).toBe("Promoviendo a prueba");
            expect(r.explicacion).toBe("La candidata se publica en el canal de pruebas.");
        });
    });

    describe("fase actualizando", () => {
        it("muestra título y explicación para actualizando", () => {
            const r = vistaBucle({ fase: "actualizando" });
            expect(r.fase).toBe("actualizando");
            expect(r.titulo).toBe("Actualizando aparatos");
            expect(r.explicacion).toBe("Los aparatos reciben la capa de prueba vía la malla o conexión directa.");
        });
    });

    describe("fase precondiciones", () => {
        it("muestra título y explicación para precondiciones", () => {
            const r = vistaBucle({ fase: "precondiciones" });
            expect(r.fase).toBe("precondiciones");
            expect(r.titulo).toBe("Verificando precondiciones");
            expect(r.explicacion).toBe("Se comprueban espacio en disco, aparatos con censo vivo y permisos de diagnóstico.");
        });
    });

    describe("fase probando", () => {
        it("muestra título y explicación para probando", () => {
            const r = vistaBucle({ fase: "probando" });
            expect(r.fase).toBe("probando");
            expect(r.titulo).toBe("Ejecutando pruebas de la ronda");
            expect(r.explicacion).toBe(
                "Las pruebas se lanzan y se espera su resultado."
            );
        });
    });

    describe("fase evaluando", () => {
        it("muestra título y explicación para evaluando", () => {
            const r = vistaBucle({ fase: "evaluando" });
            expect(r.fase).toBe("evaluando");
            expect(r.titulo).toBe("Evaluando resultados");
            expect(r.explicacion).toBe(
                "Se analizan los veredictos de cada prueba y se calcula si hay regresión."
            );
        });
    });

    describe("fase verde", () => {
        it("muestra título y explicación para verde", () => {
            const r = vistaBucle({ fase: "verde" });
            expect(r.fase).toBe("verde");
            expect(r.titulo).toBe("Todo en verde");
            expect(r.explicacion).toBe(
                "La versión pasó todas las pruebas; falta tu aprobación."
            );
            expect(r.accionDelDueno).toBe(
                "Revisa y aprueba la versión cuando quieras."
            );
        });
    });

    describe("fase analizando", () => {
        it("muestra título y explicación para analizando", () => {
            const r = vistaBucle({ fase: "analizando" });
            expect(r.fase).toBe("analizando");
            expect(r.titulo).toBe("Analizando propuestas de mejora");
            expect(r.explicacion).toBe(
                "Modelos locales y reglas generan propuestas para arreglar fallos o mejorar."
            );
        });
    });

    describe("fase esperando-integracion", () => {
        it("muestra título, explicación y acción del dueño", () => {
            const r = vistaBucle({ fase: "esperando-integracion" });
            expect(r.fase).toBe("esperando-integracion");
            expect(r.titulo).toBe("Esperando integración");
            expect(r.explicacion).toBe(
                "Las tareas de automejora están lista para integrarse en main."
            );
            expect(r.accionDelDueno).toBe(
                "Revisa y aprueba la versión cuando quieras."
            );
        });
    });

    describe("fase parado", () => {
        it("muestra título, explicación y motivo cuando hay motivo", () => {
            const r = vistaBucle({ fase: "parado", motivo: "Tope máximo de iteraciones alcanzado" });
            expect(r.fase).toBe("parado");
            expect(r.titulo).toBe("Bucle detenido");
            expect(r.explicacion).toBe("Tope máximo de iteraciones alcanzado");
            expect(r.motivoParo).toBe("Tope máximo de iteraciones alcanzado");
            expect(r.parado).toBe(true);
        });

        it("usa texto por defecto cuando no hay motivo", () => {
            const r = vistaBucle({ fase: "parado" });
            expect(r.fase).toBe("parado");
            expect(r.motivoParo).toBe("Se detuvo el bucle.");
        });
    });

    describe("progreso", () => {
        it("devuelve progreso 0 para espera-candidata", () => {
            const r = vistaBucle({ fase: "espera-candidata" });
            expect(r.progreso).toBe(0);
        });

        it("devuelve progreso 0.5 para verde", () => {
            const r = vistaBucle({ fase: "verde" });
            expect(r.progreso).toBeCloseTo(0.5, 2);
        });

        it("devuelve progreso 1 para esperando-integracion", () => {
            const r = vistaBucle({ fase: "esperando-integracion" });
            expect(r.progreso).toBe(1);
        });

        it("conserva último progreso conocido para parado", () => {
            const r = vistaBucle({ fase: "parado", faseAnterior: "verde" });
            expect(r.progreso).toBeCloseTo(0.5, 2);
        });

        it("devuelve progreso 0 para parado sin fase anterior", () => {
            const r = vistaBucle({ fase: "parado" });
            expect(r.progreso).toBe(0);
        });
    });

    describe("iteracion", () => {
        it("devuelve iteracion negativa como 0", () => {
            const r = vistaBucle({ fase: "espera-candidata", iteracion: -5 });
            expect(r.iteracion).toBe(0);
        });

        it("devuelve iteracion como 0 cuando no es numérica", () => {
            const r = vistaBucle({ fase: "espera-candidata", iteracion: "abc" as unknown as number });
            expect(r.iteracion).toBe(0);
        });
    });

    describe("fase inventada", () => {
        it("devuelve desconocida para fase no reconocida", () => {
            const r = vistaBucle({ fase: "fase-inventada" });
            expect(r.fase).toBe("desconocida");
            expect(r.titulo).toBe("Sin datos del bucle");
        });
    });
});