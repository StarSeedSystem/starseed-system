import { describe, it, expect } from "vitest";
import { vistaBucle, type FaseBucle } from "@/lib/mando/bucle-automejora";

const FASES: FaseBucle[] = [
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

describe("vistaBucle: fases del bucle de automejora", () => {
    it("devuelve fase desconocida para entrada nula", () => {
        const r = vistaBucle(null);
        expect(r.fase).toBe("desconocida");
        expect(r.titulo).toBe("Sin datos del bucle");
        expect(r.explicacion).toBeTruthy();
        expect(r.iteracion).toBe(0);
        expect(r.maxIteraciones).toBe(8);
        expect(r.progreso).toBe(0);
        expect(r.parado).toBe(false);
        expect(r.motivoParo).toBeNull();
        expect(r.accionDelDueno).toBeNull();
    });

    it("devuelve fase desconocida para entrada undefined", () => {
        const r = vistaBucle(undefined);
        expect(r.fase).toBe("desconocida");
        expect(r.titulo).toBe("Sin datos del bucle");
    });

    it("devuelve fase desconocida para texto plano", () => {
        const r = vistaBucle("algo");
        expect(r.fase).toBe("desconocida");
        expect(r.titulo).toBe("Sin datos del bucle");
    });

    it("devuelve fase desconocida para fase inventada", () => {
        const r = vistaBucle({ fase: "inventada" });
        expect(r.fase).toBe("desconocida");
        expect(r.titulo).toBe("Sin datos del bucle");
    });

    it("cada fase conocida produce título distinto", () => {
        const titulos = new Set<string>();
        for (const fase of FASES) {
            const r = vistaBucle({ fase, iteracion: 1 });
            expect(titulos.has(r.titulo)).toBe(false);
            titulos.add(r.titulo);
        }
        expect(titulos.size).toBe(FASES.length);
    });

    it("fase verde pide acción del dueño", () => {
        const r = vistaBucle({ fase: "verde", iteracion: 3 });
        expect(r.fase).toBe("verde");
        expect(r.accionDelDueno).toBeTruthy();
        expect(r.accionDelDueno).toContain("aprueba");
    });

    it("fase esperando-integracion pide acción del dueño", () => {
        const r = vistaBucle({ fase: "esperando-integracion", iteracion: 3 });
        expect(r.fase).toBe("esperando-integracion");
        expect(r.accionDelDueno).toBeTruthy();
        expect(r.accionDelDueno).toContain("Revisa");
    });

    it("fase parado usa motivo del estado si es texto", () => {
        const r = vistaBucle({ fase: "parado", motivo: "Tope de iteraciones alcanzado" });
        expect(r.fase).toBe("parado");
        expect(r.parado).toBe(true);
        expect(r.motivoParo).toBe("Tope de iteraciones alcanzado");
    });

    it("fase parado sin motivo usa texto por defecto", () => {
        const r = vistaBucle({ fase: "parado" });
        expect(r.parado).toBe(true);
        expect(r.motivoParo).toBe("Se detuvo el bucle.");
    });

    it("iteración negativa se convierte en 0", () => {
        const r = vistaBucle({ fase: "espera-candidata", iteracion: -5 });
        expect(r.iteracion).toBe(0);
    });

    it("iteración no numérica se convierte en 0", () => {
        const r = vistaBucle({ fase: "espera-candidata", iteracion: "abc" });
        expect(r.iteracion).toBe(0);
    });

    it("progreso va de 0 a 1 en el camino feliz", () => {
        const ordenFeliz: FaseBucle[] = [
            "espera-candidata",
            "promoviendo",
            "actualizando",
            "precondiciones",
            "probando",
            "evaluando",
            "verde",
            "analizando",
            "esperando-integracion",
        ];
        for (let i = 0; i < ordenFeliz.length; i++) {
            const r = vistaBucle({ fase: ordenFeliz[i], iteracion: 1 });
            let esperado = i / (ordenFeliz.length - 1);
            if (ordenFeliz[i] === "analizando") {
                esperado = 5 / (ordenFeliz.length - 1);
            }
            expect(r.progreso).toBeCloseTo(esperado, 2);
        }
    });

    it("analizando cuenta como evaluando para el progreso", () => {
        const rEval = vistaBucle({ fase: "evaluando", iteracion: 1 });
        const rAnal = vistaBucle({ fase: "analizando", iteracion: 1 });
        expect(rAnal.progreso).toBeCloseTo(rEval.progreso, 2);
    });

    it("parado conserva último conocido si viene faseAnterior", () => {
        const r = vistaBucle({ fase: "parado", faseAnterior: "verde", iteracion: 3 });
        const rVerde = vistaBucle({ fase: "verde", iteracion: 3 });
        expect(r.progreso).toBeCloseTo(rVerde.progreso, 2);
    });

    it("parado sin faseAnterior usa progreso 0", () => {
        const r = vistaBucle({ fase: "parado" });
        expect(r.progreso).toBe(0);
    });

    it("maxIteraciones es siempre 8", () => {
        for (const fase of FASES) {
            const r = vistaBucle({ fase, iteracion: 1 });
            expect(r.maxIteraciones).toBe(8);
        }
    });

    it("títulos en español sencillo para cada fase", () => {
        const r = vistaBucle({ fase: "espera-candidata", iteracion: 1 });
        expect(r.titulo).toContain("Espera");

        const r2 = vistaBucle({ fase: "promoviendo", iteracion: 1 });
        expect(r2.titulo).toContain("Promoviendo");

        const r3 = vistaBucle({ fase: "actualizando", iteracion: 1 });
        expect(r3.titulo).toContain("Actualizando");

        const r4 = vistaBucle({ fase: "precondiciones", iteracion: 1 });
        expect(r4.titulo).toContain("Precondiciones");

        const r5 = vistaBucle({ fase: "probando", iteracion: 1 });
        expect(r5.titulo).toContain("Probando");

        const r6 = vistaBucle({ fase: "evaluando", iteracion: 1 });
        expect(r6.titulo).toContain("Evaluando");

        const r7 = vistaBucle({ fase: "verde", iteracion: 1 });
        expect(r7.titulo).toContain("verde");

        const r8 = vistaBucle({ fase: "analizando", iteracion: 1 });
        expect(r8.titulo).toContain("Analizando");

        const r9 = vistaBucle({ fase: "esperando-integracion", iteracion: 1 });
        expect(r9.titulo).toContain("Esperando");

        const r10 = vistaBucle({ fase: "parado", iteracion: 1 });
        expect(r10.titulo).toContain("Parado");
    });

    it("explicaciones no vacías para cada fase", () => {
        for (const fase of FASES) {
            const r = vistaBucle({ fase, iteracion: 1 });
            expect(r.explicacion.length).toBeGreaterThan(0);
        }
    });
});