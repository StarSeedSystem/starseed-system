/*
 * ═══════════════════════════════════════════════════════════════════════════
 * StarSeed OS · coop-qa — matriz de roles en sala compartida (CAP1119).
 * ---------------------------------------------------------------------------
 * Prueba pura (sin red, sin disco) que verifica la matriz de permisos
 * según el playbook de automated-qa.md: bot dentro del sistema, aserciones
 * sobre estado compartido, gemelo de mutación.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect } from "vitest";

import {
    puedeVer,
    puedeEditar,
    puedeInvitar,
    rolDe,
    sala,
    type Sala,
} from "@/lib/salas/sala";

/** Sala mínima con los cuatro roles representados. */
function salaBase(cambios: Partial<Sala> = {}): Sala {
    return {
        id: "sala-test-1",
        tipo: "pizarra",
        titulo: "Pizarra de prueba",
        visibilidad: "privada",
        transporte: "local",
        miembros: {
            "u-dueno": "dueno",
            "u-editor": "editor",
            "u-comenta": "comentarista",
            "u-observa": "observador",
        },
        creadaEn: 1_757_000_000_000,
        ...cambios,
    };
}

describe("coop-qa · matriz de roles en sala compartida", () => {
    it("reconoce el rol de cada miembro y devuelve null para un extraño", () => {
        const s = salaBase();
        expect(rolDe(s, "u-dueno")).toBe("dueno");
        expect(rolDe(s, "u-editor")).toBe("editor");
        expect(rolDe(s, "u-comenta")).toBe("comentarista");
        expect(rolDe(s, "u-observa")).toBe("observador");
        expect(rolDe(s, "u-extrano")).toBeNull();
    });

    it("sala privada: ven los cuatro, edita dueño+editor, invita solo dueño", () => {
        const s = salaBase({ visibilidad: "privada" });
        const matriz = [
            { id: "u-dueno", ver: true, editar: true, invitar: true },
            { id: "u-editor", ver: true, editar: true, invitar: false },
            { id: "u-comenta", ver: true, editar: false, invitar: false },
            { id: "u-observa", ver: true, editar: false, invitar: false },
            { id: "u-extrano", ver: false, editar: false, invitar: false },
        ];
        for (const fila of matriz) {
            expect([fila.id, puedeVer(s, fila.id)]).toEqual([fila.id, fila.ver]);
            expect([fila.id, puedeEditar(s, fila.id)]).toEqual([fila.id, fila.editar]);
            expect([fila.id, puedeInvitar(s, fila.id)]).toEqual([fila.id, fila.invitar]);
        }
    });

    it("sala de grupo: editor ya puede invitar, extraño sigue sin ver", () => {
        const s = salaBase({ visibilidad: "grupo", grupoId: "g-1" });
        expect(puedeInvitar(s, "u-editor")).toBe(true);
        expect(puedeInvitar(s, "u-comenta")).toBe(false);
        expect(puedeVer(s, "u-extrano")).toBe(false);
    });

    it("sala pública: cualquiera ve, no miembro no edita ni invita", () => {
        const s = salaBase({ visibilidad: "publica" });
        expect(puedeVer(s, "u-extrano")).toBe(true);
        expect(puedeEditar(s, "u-extrano")).toBe(false);
        expect(puedeInvitar(s, "u-extrano")).toBe(false);
        expect(puedeEditar(s, "u-editor")).toBe(true);
        expect(puedeInvitar(s, "u-editor")).toBe(true);
    });
});