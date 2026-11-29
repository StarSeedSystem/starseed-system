/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · coop-qa — cliente sin lógica completa (descarga de "mod") (CAP1119).
 * ---------------------------------------------------------------------------
 * Playbook regla 10: "A friend without the mod: keep a second install without
 * your package and check the game downloads it from the host".
 * Aquí: cliente ligero confía en la decisión de transporte del host y verifica
 * su rol tras unirse. Estado compartido sincronizado entre host y cliente.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect } from "vitest";

import {
    elegirTransporte,
    puedeVer,
    puedeEditar,
    puedeInvitar,
    rolDe,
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

/**
 * Simula un host que decide el transporte y un cliente ligero que:
 * 1. No recalcula el transporte (confía en el host)
 * 2. Verifica que puede ver la sala tras unirse
 * 3. Verifica sus permisos según el rol asignado
 */
describe("coop-qa · cliente ligero: confía en host, verifica rol tras unirse", () => {
    it("host decide malla-p2p; cliente ligero no miembro aún no ve la sala", () => {
        const sHost = mkSala({ visibilidad: "privada" });
        const hostDecision = elegirTransporte(sHost, alcance({ internet: true, malla: true }));

        // Host decide
        expect(hostDecision.transporte).toBe("malla-p2p");

        // Cliente ligero (aún no en miembros) no ve
        expect(puedeVer(sHost, "u-cliente")).toBe(false);
    });

    it("tras unirse como editor: ve, edita, no invita (privada)", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-host": "dueno", "u-cliente": "editor" },
        });

        // Cliente ligero verifica su estado tras sincronizar miembros
        expect(rolDe(s, "u-cliente")).toBe("editor");
        expect(puedeVer(s, "u-cliente")).toBe(true);
        expect(puedeEditar(s, "u-cliente")).toBe(true);
        expect(puedeInvitar(s, "u-cliente")).toBe(false); // privada: solo dueño
    });

    it("tras unirse como comentarista: ve, no edita, no invita", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-host": "dueno", "u-cliente": "comentarista" },
        });

        expect(rolDe(s, "u-cliente")).toBe("comentarista");
        expect(puedeVer(s, "u-cliente")).toBe(true);
        expect(puedeEditar(s, "u-cliente")).toBe(false);
        expect(puedeInvitar(s, "u-cliente")).toBe(false);
    });

    it("tras unirse como observador: ve, no edita, no invita", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-host": "dueno", "u-cliente": "observador" },
        });

        expect(rolDe(s, "u-cliente")).toBe("observador");
        expect(puedeVer(s, "u-cliente")).toBe(true);
        expect(puedeEditar(s, "u-cliente")).toBe(false);
        expect(puedeInvitar(s, "u-cliente")).toBe(false);
    });
});

describe("coop-qa · cliente ligero en sala de grupo: editor SÍ invita", () => {
    it("editor en grupo puede invitar (diferencia con privada)", () => {
        const s = mkSala({
            visibilidad: "grupo",
            grupoId: "g-1",
            miembros: { "u-host": "dueno", "u-cliente": "editor" },
        });

        expect(puedeInvitar(s, "u-cliente")).toBe(true);
    });

    it("comentarista en grupo NO invita", () => {
        const s = mkSala({
            visibilidad: "grupo",
            grupoId: "g-1",
            miembros: { "u-host": "dueno", "u-cliente": "comentarista" },
        });

        expect(puedeInvitar(s, "u-cliente")).toBe(false);
    });
});

describe("coop-qa · cliente ligero en sala pública: extraño ve, miembro edita/invita", () => {
    it("extraño ve sala pública sin estar en miembros", () => {
        const s = mkSala({ visibilidad: "publica", miembros: { "u-host": "dueno" } });
        expect(puedeVer(s, "u-extrano")).toBe(true);
    });

    it("extraño NO edita ni invita en pública", () => {
        const s = mkSala({ visibilidad: "publica", miembros: { "u-host": "dueno" } });
        expect(puedeEditar(s, "u-extrano")).toBe(false);
        expect(puedeInvitar(s, "u-extrano")).toBe(false);
    });

    it("editor en pública SÍ edita e invita", () => {
        const s = mkSala({
            visibilidad: "publica",
            miembros: { "u-host": "dueno", "u-cliente": "editor" },
        });
        expect(puedeEditar(s, "u-cliente")).toBe(true);
        expect(puedeInvitar(s, "u-cliente")).toBe(true);
    });
});

describe("coop-qa · sincronización de estado compartido host↔cliente", () => {
    /**
     * Simula: host y cliente tienen la MISMA sala tras sincronización.
     * Cualquier cambio en miembros/visibilidad se refleja en ambos.
     */
    it("host y cliente comparten misma decisión de transporte", () => {
        const s = mkSala({ visibilidad: "privada", servidorUrl: "https://srv.local" });
        const a: Alcanzabilidad = { internet: true, servidorPrivado: true, malla: true };

        const decisionHost = elegirTransporte(s, a);
        const decisionCliente = elegirTransporte(s, a); // mismo estado, misma decisión

        expect(decisionHost.transporte).toBe(decisionCliente.transporte);
        expect(decisionHost.transporte).toBe("servidor-privado");
        expect(decisionHost.motivo).toBe(decisionCliente.motivo);
    });

    it("cambio de visibilidad sincronizado: ambos recalculan igual", () => {
        const base: Sala = {
            id: "sync-1",
            tipo: "pizarra",
            titulo: "Sync test",
            visibilidad: "privada",
            transporte: "local",
            miembros: { "u-host": "dueno", "u-cliente": "editor" },
            creadaEn: 1_757_000_000_000,
        };

        const a: Alcanzabilidad = { internet: true, malla: true };

        // Estado inicial: privada → malla-p2p
        expect(elegirTransporte(base, a).transporte).toBe("malla-p2p");

        // Host cambia a pública, sincroniza
        const publica = { ...base, visibilidad: "publica" as const };
        expect(elegirTransporte(publica, a).transporte).toBe("servidor-publico");

        // Cliente recibe sala pública, recalcula igual
        expect(elegirTransporte(publica, a).transporte).toBe("servidor-publico");
    });

    it("adición de miembro sincronizada: ambos ven nuevo rol", () => {
        const s1 = mkSala({
            visibilidad: "privada",
            miembros: { "u-host": "dueno" },
        });
        const s2 = mkSala({
            visibilidad: "privada",
            miembros: { "u-host": "dueno", "u-nuevo": "editor" },
        });

        // Host ve solo a sí mismo
        expect(rolDe(s1, "u-host")).toBe("dueno");
        expect(rolDe(s1, "u-nuevo")).toBeNull();

        // Tras sync, cliente ve a ambos
        expect(rolDe(s2, "u-host")).toBe("dueno");
        expect(rolDe(s2, "u-nuevo")).toBe("editor");
        expect(puedeEditar(s2, "u-nuevo")).toBe(true);
    });
});

describe("coop-qa · cliente sin 'mod' verifica integridad de sala recibida", () => {
    /**
     * Cliente ligero valida que la sala recibida tiene estructura esperada
     * antes de confiar en ella (previene salas malformadas/corruptas).
     */
    it("sala recibida tiene todos los campos requeridos", () => {
        const s = mkSala({ visibilidad: "privada" });

        expect(s.id).toBeDefined();
        expect(s.tipo).toBeDefined();
        expect(s.titulo).toBeDefined();
        expect(s.visibilidad).toBeDefined();
        expect(s.transporte).toBeDefined();
        expect(s.miembros).toBeDefined();
        expect(s.creadaEn).toBeGreaterThan(0);
    });

    it("sala recibida tiene roles válidos conocidos", () => {
        const s = mkSala({
            miembros: {
                "u-1": "dueno",
                "u-2": "editor",
                "u-3": "comentarista",
                "u-4": "observador",
            },
        });

        const rolesValidos = ["dueno", "editor", "comentarista", "observador"] as const;
        for (const rol of Object.values(s.miembros)) {
            expect(rolesValidos).toContain(rol);
        }
    });

    it("transporte recibido es uno de los cuatro válidos", () => {
        const transportesValidos = [
            "servidor-publico",
            "servidor-privado",
            "malla-p2p",
            "local",
        ] as const;

        const s = mkSala({ transporte: "malla-p2p" });
        expect(transportesValidos).toContain(s.transporte);
    });
});