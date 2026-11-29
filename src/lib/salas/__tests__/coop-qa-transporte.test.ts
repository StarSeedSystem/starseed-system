/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · coop-qa — elección de transporte (privacidad primero) (CAP1119).
 * ---------------------------------------------------------------------------
 * Verifica que salas no públicas prefieren camino reservado aunque haya internet.
 * Incluye pruebas de lag/pérdida simulada: decisión determinista bajo fluctuación.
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

function salaPrivada(cambios: Partial<Sala> = {}): Sala {
    return mkSala({ visibilidad: "privada", ...cambios });
}

function salaGrupo(cambios: Partial<Sala> = {}): Sala {
    return mkSala({ visibilidad: "grupo", grupoId: "g-1", ...cambios });
}

function salaPublica(cambios: Partial<Sala> = {}): Sala {
    return mkSala({ visibilidad: "publica", ...cambios });
}

describe("coop-qa · transporte: sala privada prefiere camino reservado", () => {
    it("con internet + malla → malla-p2p (nunca servidor público)", () => {
        const s = salaPrivada();
        const d = elegirTransporte(s, alcance({ internet: true, malla: true }));
        expect(d.transporte).toBe("malla-p2p");
        expect(d.transporte).not.toBe("servidor-publico");
        expect(d.motivo).toContain("malla P2P");
    });

    it("con servidor privado conocido → servidor-privado", () => {
        const s = salaPrivada({ servidorUrl: "https://casa.local:8443" });
        const d = elegirTransporte(
            s,
            alcance({ internet: true, malla: true, servidorPrivado: true })
        );
        expect(d.transporte).toBe("servidor-privado");
        expect(d.motivo).toContain("no salen de tu servidor");
    });

    it("sin URL de servidor privado no cuenta como usable", () => {
        const s = salaPrivada();
        const d = elegirTransporte(s, alcance({ servidorPrivado: true, malla: true }));
        expect(d.transporte).toBe("malla-p2p");
    });

    it("sin camino reservado → servidor-publico y lo confiesa en el motivo", () => {
        const s = salaPrivada();
        const d = elegirTransporte(s, alcance({ internet: true }));
        expect(d.transporte).toBe("servidor-publico");
        expect(d.motivo).toContain("menos reservado");
    });

    it("sin nada → local y avisa que NO sincroniza", () => {
        const s = salaPrivada();
        const d = elegirTransporte(s, alcance());
        expect(d.transporte).toBe("local");
        expect(d.motivo).toContain("NO se está sincronizando");
    });
});

describe("coop-qa · transporte: sala de grupo también antepone reservado", () => {
    it("con internet + malla → malla-p2p", () => {
        const s = salaGrupo();
        const d = elegirTransporte(s, alcance({ internet: true, malla: true }));
        expect(d.transporte).toBe("malla-p2p");
    });

    it("con servidor privado → servidor-privado", () => {
        const s = salaGrupo({ servidorUrl: "https://srv.grupo.local" });
        const d = elegirTransporte(
            s,
            alcance({ internet: true, servidorPrivado: true })
        );
        expect(d.transporte).toBe("servidor-privado");
    });
});

describe("coop-qa · transporte: sala pública usa internet si lo hay", () => {
    it("con internet → servidor-publico", () => {
        const s = salaPublica();
        const d = elegirTransporte(s, alcance({ internet: true }));
        expect(d.transporte).toBe("servidor-publico");
        expect(d.motivo).toContain("donde cualquiera puede encontrarla");
    });

    it("sin internet pero con servidor privado → servidor-privado", () => {
        const s = salaPublica({ servidorUrl: "https://srv.publico.local" });
        const d = elegirTransporte(s, alcance({ servidorPrivado: true }));
        expect(d.transporte).toBe("servidor-privado");
    });

    it("sin internet ni servidor, con malla → malla-p2p", () => {
        const s = salaPublica();
        const d = elegirTransporte(s, alcance({ malla: true }));
        expect(d.transporte).toBe("malla-p2p");
    });

    it("sin nada → local y avisa honesto", () => {
        const s = salaPublica();
        const d = elegirTransporte(s, alcance());
        expect(d.transporte).toBe("local");
        expect(d.motivo).toContain("NO se está sincronizando");
    });
});

describe("coop-qa · lag y pérdida: decisión determinista bajo fluctuación", () => {
    it("misma sala + misma alcanzabilidad = mismo transporte (100 iteraciones)", () => {
        const s = salaPrivada({ servidorUrl: "https://srv.local" });
        const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };

        for (let i = 0; i < 100; i++) {
            const d = elegirTransporte(s, a);
            expect(d.transporte).toBe("servidor-privado");
        }
    });

    it("fluctuación de malla no degrada a servidor público si hay servidor privado", () => {
        const s = salaPrivada({ servidorUrl: "https://srv.local" });
        const conMalla: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };
        const sinMalla: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: false };

        expect(elegirTransporte(s, conMalla).transporte).toBe("servidor-privado");
        expect(elegirTransporte(s, sinMalla).transporte).toBe("servidor-privado");
    });

    it("malla intermitente: siempre elige lo mejor disponible en ese instante", () => {
        const s = salaPrivada(); // sin servidor privado
        const secuencia: Alcanzabilidad[] = [
            { internet: true, malla: true },
            { internet: true, malla: false },
            { internet: true, malla: true },
            { internet: false, malla: true },
            { internet: false, malla: false },
        ];
        const esperados: DecisionTransporte["transporte"][] = [
            "malla-p2p",
            "servidor-publico",
            "malla-p2p",
            "malla-p2p",
            "local",
        ];

        for (let i = 0; i < secuencia.length; i++) {
            const d = elegirTransporte(s, secuencia[i]);
            expect(d.transporte).toBe(esperados[i]);
        }
    });
});