/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · coop-qa — lag y pérdida simulada en decisión de transporte (CAP1119).
 * ---------------------------------------------------------------------------
 * Playbook regla 9: "Lag and loss runs". Simula condiciones adversas en la
 * lógica pura de transporte: fluctuación de alcanzabilidad, timeouts, reintentos.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect } from "vitest";

import {
    elegirTransporte,
    type Sala,
    type Alcanzabilidad,
    type DecisionTransporte,
} from "@/lib/salas/sala";

function alcance(c: Partial<Alcanzabilidad> = {}): Alcanzabilidad {
    return { internet: false, servidorPrivado: false, malla: false, ...c };
}

function mkSala(cambios: Partial<Sala> = {}): Sala {
    return {
        id: "sala-test",
        tipo: "pizarra",
        titulo: "Sala de prueba",
        visibilidad: "privada",
        transporte: "local",
        miembros: {},
        creadaEn: 1_757_000_000_000,
        ...cambios,
    };
}

function expectTransporte(
    s: Sala,
    a: Alcanzabilidad,
    esperado: DecisionTransporte["transporte"],
    mensajeParcial?: string
): void {
    const d = elegirTransporte(s, a);
    expect(d.transporte).toBe(esperado);
    if (mensajeParcial) expect(d.motivo).toContain(mensajeParcial);
}

describe("coop-qa · lag: fluctuación de malla (simula red inestable)", () => {
    const s = mkSala({ visibilidad: "privada" }); // sin servidor privado

    it("malla ON → malla-p2p", () => {
        expectTransporte(s, alcance({ internet: true, malla: true }), "malla-p2p");
    });

    it("malla OFF → servidor-publico (con internet)", () => {
        expectTransporte(s, alcance({ internet: true, malla: false }), "servidor-publico");
    });

    it("malla ON de nuevo → malla-p2p (recuperación)", () => {
        expectTransporte(s, alcance({ internet: true, malla: true }), "malla-p2p");
    });

    it("internet OFF, malla ON → malla-p2p (solo malla)", () => {
        expectTransporte(s, alcance({ internet: false, malla: true }), "malla-p2p");
    });

    it("todo OFF → local", () => {
        expectTransporte(s, alcance({}), "local", "NO se está sincronizando");
    });
});

describe("coop-qa · lag: servidor privado inestable", () => {
    const s = mkSala({ visibilidad: "privada", servidorUrl: "https://srv.inestable.local" });

    it("servidor privado disponible → servidor-privado", () => {
        expectTransporte(
            s,
            alcance({ internet: true, servidorPrivado: true, malla: true }),
            "servidor-privado",
            "no salen de tu servidor"
        );
    });

    it("servidor privado CAE (privado=false) → malla-p2p (con malla)", () => {
        expectTransporte(
            s,
            alcance({ internet: true, servidorPrivado: false, malla: true }),
            "malla-p2p"
        );
    });

    it("servidor privado VUELVE → servidor-privado", () => {
        expectTransporte(
            s,
            alcance({ internet: true, servidorPrivado: true, malla: true }),
            "servidor-privado"
        );
    });

    it("servidor privado CAE, malla TAMBIÉN cae → servidor-publico", () => {
        expectTransporte(
            s,
            alcance({ internet: true, servidorPrivado: false, malla: false }),
            "servidor-publico",
            "menos reservado"
        );
    });
});

describe("coop-qa · pérdida: decisión idempotente bajo reintentos", () => {
    // La función es pura: misma entrada = misma salida. Simula reintentos
    // del cliente ante pérdida de paquetes (la decisión no cambia).
    it("100 reintentos con misma alcanzabilidad = misma decisión", () => {
        const s = mkSala({ visibilidad: "privada", servidorUrl: "https://srv.local" });
        const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };

        for (let i = 0; i < 100; i++) {
            const d = elegirTransporte(s, a);
            expect(d.transporte).toBe("servidor-privado");
        }
    });

    it("reintentos con distinta alcanzabilidad = decisión acorde a cada una", () => {
        const s = mkSala({ visibilidad: "privada" });
        const secuencia = [
            { a: alcance({ internet: true, malla: true }), esperado: "malla-p2p" },
            { a: alcance({ internet: true, malla: false }), esperado: "servidor-publico" },
            { a: alcance({ internet: true, malla: true }), esperado: "malla-p2p" },
            { a: alcance({ internet: false, malla: true }), esperado: "malla-p2p" },
            { a: alcance({ internet: false, malla: false }), esperado: "local" },
        ];

        for (const paso of secuencia) {
            const d = elegirTransporte(s, paso.a);
            expect(d.transporte).toBe(paso.esperado);
        }
    });
});

describe("coop-qa · timeout: sala pública sin internet prefiere malla a local", () => {
    // Simula: internet tarda en responder (timeout), malla responde antes.
    it("pública: internet=false, malla=true → malla-p2p (no espera internet)", () => {
        const s = mkSala({ visibilidad: "publica" });
        expectTransporte(s, alcance({ internet: false, malla: true }), "malla-p2p");
    });

    it("privada: internet=false, malla=true → malla-p2p", () => {
        const s = mkSala({ visibilidad: "privada" });
        expectTransporte(s, alcance({ internet: false, malla: true }), "malla-p2p");
    });
});

describe("coop-qa · orden de prioridad bajo estrés (matriz completa)", () => {
    // Verifica que el orden de prioridad se mantiene bajo todas las combinaciones
    const casos: Array<{
        nombre: string;
        sala: Sala;
        alcance: Alcanzabilidad;
        esperado: DecisionTransporte["transporte"];
    }> = [
        // Privada
        { nombre: "privada: privado+malla+internet", sala: mkSala({ visibilidad: "privada", servidorUrl: "x" }), alcance: { internet: true, servidorPrivado: true, malla: true }, esperado: "servidor-privado" },
        { nombre: "privada: malla+internet", sala: mkSala({ visibilidad: "privada" }), alcance: { internet: true, malla: true }, esperado: "malla-p2p" },
        { nombre: "privada: internet only", sala: mkSala({ visibilidad: "privada" }), alcance: { internet: true }, esperado: "servidor-publico" },
        { nombre: "privada: malla only", sala: mkSala({ visibilidad: "privada" }), alcance: { malla: true }, esperado: "malla-p2p" },
        { nombre: "privada: nada", sala: mkSala({ visibilidad: "privada" }), alcance: {}, esperado: "local" },

        // Grupo
        { nombre: "grupo: privado+malla+internet", sala: mkSala({ visibilidad: "grupo", grupoId: "g", servidorUrl: "x" }), alcance: { internet: true, servidorPrivado: true, malla: true }, esperado: "servidor-privado" },
        { nombre: "grupo: malla+internet", sala: mkSala({ visibilidad: "grupo", grupoId: "g" }), alcance: { internet: true, malla: true }, esperado: "malla-p2p" },
        { nombre: "grupo: internet only", sala: mkSala({ visibilidad: "grupo", grupoId: "g" }), alcance: { internet: true }, esperado: "servidor-publico" },

        // Pública
        { nombre: "publica: internet+privado+malla", sala: mkSala({ visibilidad: "publica", servidorUrl: "x" }), alcance: { internet: true, servidorPrivado: true, malla: true }, esperado: "servidor-publico" },
        { nombre: "publica: internet", sala: mkSala({ visibilidad: "publica" }), alcance: { internet: true }, esperado: "servidor-publico" },
        { nombre: "publica: privado only", sala: mkSala({ visibilidad: "publica", servidorUrl: "x" }), alcance: { servidorPrivado: true }, esperado: "servidor-privado" },
        { nombre: "publica: malla only", sala: mkSala({ visibilidad: "publica" }), alcance: { malla: true }, esperado: "malla-p2p" },
        { nombre: "publica: nada", sala: mkSala({ visibilidad: "publica" }), alcance: {}, esperado: "local" },
    ];

    for (const c of casos) {
        it(c.nombre, () => {
            expectTransporte(c.sala, c.alcance, c.esperado);
        });
    }
});