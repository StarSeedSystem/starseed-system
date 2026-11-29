/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · coop-qa — gemelos de mutación (CAP1119).
 * ---------------------------------------------------------------------------
 * Regla 5 del playbook: "Turn each fix off once: its test must fail".
 * Cada prueba aquí DEBE fallar si se desactiva la corrección correspondiente
 * en sala.ts. Esto evita "hollow passes" (pruebas que pasan pero no testean).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect } from "vitest";

import {
    puedeInvitar,
    puedeEditar,
    puedeVer,
    elegirTransporte,
    type Sala,
    type Alcanzabilidad,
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

describe("coop-qa · mutación: editor NO invita en sala privada (línea 110 sala.ts)", () => {
    // Si se comenta/elimina `sala.visibilidad !== "privada"` en puedeInvitar,
    // esta prueba DEBE fallar (editor podría invitar en privada).
    it("editor en sala privada no puede invitar (regla privacidad §6)", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-dueno": "dueno", "u-editor": "editor" },
        });
        expect(puedeInvitar(s, "u-editor")).toBe(false);
    });

    // Control: en sala de grupo SÍ puede (distingue el bug real)
    it("editor en sala de grupo SÍ puede invitar", () => {
        const s = mkSala({
            visibilidad: "grupo",
            grupoId: "g-1",
            miembros: { "u-dueno": "dueno", "u-editor": "editor" },
        });
        expect(puedeInvitar(s, "u-editor")).toBe(true);
    });

    // Control: dueño siempre puede
    it("dueño en sala privada SÍ puede invitar", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-dueno": "dueno", "u-editor": "editor" },
        });
        expect(puedeInvitar(s, "u-dueno")).toBe(true);
    });
});

describe("coop-qa · mutación: comentarista NO edita (línea 98 sala.ts)", () => {
    // Si se cambia `>= RANGO_ROL.editor` a `>= RANGO_ROL.comentarista`,
    // esta prueba DEBE fallar.
    it("comentarista no edita en sala privada", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-dueno": "dueno", "u-comenta": "comentarista" },
        });
        expect(puedeEditar(s, "u-comenta")).toBe(false);
    });

    it("comentarista no edita en sala pública", () => {
        const s = mkSala({
            visibilidad: "publica",
            miembros: { "u-dueno": "dueno", "u-comenta": "comentarista" },
        });
        expect(puedeEditar(s, "u-comenta")).toBe(false);
    });

    it("comentarista SÍ ve en ambas", () => {
        const privada = mkSala({
            visibilidad: "privada",
            miembros: { "u-comenta": "comentarista" },
        });
        const publica = mkSala({
            visibilidad: "publica",
            miembros: { "u-comenta": "comentarista" },
        });
        expect(puedeVer(privada, "u-comenta")).toBe(true);
        expect(puedeVer(publica, "u-comenta")).toBe(true);
    });
});

describe("coop-qa · mutación: observador NO edita ni invita (RANGO_ROL)", () => {
    // Si se altera RANGO_ROL.observador a valor >= editor, falla.
    it("observador no edita", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-dueno": "dueno", "u-obs": "observador" },
        });
        expect(puedeEditar(s, "u-obs")).toBe(false);
    });

    it("observador no invita", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-dueno": "dueno", "u-obs": "observador" },
        });
        expect(puedeInvitar(s, "u-obs")).toBe(false);
    });

    it("observador SÍ ve en privada", () => {
        const s = mkSala({
            visibilidad: "privada",
            miembros: { "u-dueno": "dueno", "u-obs": "observador" },
        });
        expect(puedeVer(s, "u-obs")).toBe(true);
    });
});

describe("coop-qa · mutación: transporte - privada NUNCA elige servidor público si hay malla (línea 144)", () => {
    // Si se elimina la preferencia de malla sobre servidor público en elegirTransporte,
    // esta prueba DEBE fallar.
    it("privada con internet+malla → malla-p2p (no servidor-publico)", () => {
        const s = mkSala({ visibilidad: "privada" });
        const d = elegirTransporte(s, alcance({ internet: true, malla: true }));
        expect(d.transporte).toBe("malla-p2p");
        expect(d.transporte).not.toBe("servidor-publico");
    });

    it("grupo con internet+malla → malla-p2p (no servidor-publico)", () => {
        const s = mkSala({ visibilidad: "grupo", grupoId: "g-1" });
        const d = elegirTransporte(s, alcance({ internet: true, malla: true }));
        expect(d.transporte).toBe("malla-p2p");
        expect(d.transporte).not.toBe("servidor-publico");
    });
});

describe("coop-qa · mutación: transporte - servidor privado requiere URL (línea 118)", () => {
    // Si se quita la comprobación `url.length > 0` en servidorPrivadoUsable,
    // esta prueba DEBE fallar (servidorPrivado=true sin URL sería usable).
    it("servidorPrivado=true SIN url → NO usa servidor-privado", () => {
        const s = mkSala({ visibilidad: "privada" }); // sin servidorUrl
        const d = elegirTransporte(s, alcance({ servidorPrivado: true, malla: true }));
        expect(d.transporte).toBe("malla-p2p");
    });

    it("servidorPrivado=true CON url → SÍ usa servidor-privado", () => {
        const s = mkSala({ visibilidad: "privada", servidorUrl: "https://srv.local" });
        const d = elegirTransporte(s, alcance({ servidorPrivado: true, malla: true }));
        expect(d.transporte).toBe("servidor-privado");
    });
});

describe("coop-qa · mutación: extraño en pública ve pero no edita/invita", () => {
    // Si se rompe la lógica de visibilidad pública, falla.
    it("extraño ve sala pública", () => {
        const s = mkSala({ visibilidad: "publica", miembros: { "u-dueno": "dueno" } });
        expect(puedeVer(s, "u-extrano")).toBe(true);
    });

    it("extraño NO edita sala pública", () => {
        const s = mkSala({ visibilidad: "publica", miembros: { "u-dueno": "dueno" } });
        expect(puedeEditar(s, "u-extrano")).toBe(false);
    });

    it("extraño NO invita en sala pública", () => {
        const s = mkSala({ visibilidad: "publica", miembros: { "u-dueno": "dueno" } });
        expect(puedeInvitar(s, "u-extrano")).toBe(false);
    });
});