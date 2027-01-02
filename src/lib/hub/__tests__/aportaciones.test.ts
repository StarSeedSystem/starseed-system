// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
    actualizarAportaciones, APORTACIONES_KEY, aportacionesVacias, avanzar, completadas, completar, enCurso,
    fusionarAportaciones, fusionarAportacionesCrudo, guardarSolicitud, historialImpacto, idParticipacion,
    leerAportaciones, normalizarAportaciones, participar, pausar, reanudar, totales, type Aportaciones,
} from "../aportaciones";
import { esClaveFusionable, fusionarConLocal, SYNCED_KEYS } from "@/lib/settings-sync";

const nueva = (solicitudId: string) => ({
    solicitudId, titulo: `Tarea ${solicitudId}`, detalle: "Colaborando", origen: "voluntario" as const, urgente: false, insignia: "Jardinería",
});
const hecha = (a: Aportaciones, id: string, t: number) =>
    completar(avanzar(participar(a, nueva(id), t), idParticipacion(id), 100, t), idParticipacion(id), t);

describe("aportaciones del Hub", () => {
    beforeEach(() => localStorage.clear());

    it("completar premia una sola vez y deja intactas las demás", () => {
        let a = participar(participar(aportacionesVacias(), nueva("a"), 1), nueva("b"), 2);
        a = completar(avanzar(a, "part-a", 100, 3), "part-a", 4);
        expect(totales(a)).toEqual({ reputation: 250, contributions: 1, seeds: 0 });
        // Las Semillas solo cuentan cuando confirma quien publicó la petición.
        expect(totales(a, new Set(["otra"]), 10).seeds).toBe(0);
        expect(totales(a, new Set(Object.values(a.participaciones).map((p) => p.solicitudId)), 10).seeds).toBe(10);
        expect(enCurso(a).map((p) => p.id)).toEqual(["part-b"]);
        expect(completar(a, "part-a", 9)).toBe(a);
        expect(participar(a, nueva("a"), 9)).toBe(a);
        expect(completadas(a)[0].premio).toMatchObject({ insignia: "Jardinería", semillasEstado: "por-acreditar" });
    });

    it("no premia sin llegar al 100 %", () => {
        const a = avanzar(participar(aportacionesVacias(), nueva("a"), 1), "part-a", 90, 2);
        expect(completar(a, "part-a", 3)).toBe(a);
    });

    it("pausar conserva el progreso y se puede reanudar", () => {
        let a = avanzar(participar(aportacionesVacias(), nueva("a"), 1), "part-a", 40, 2);
        a = pausar(a, "part-a", 3);
        expect(enCurso(a)[0]).toMatchObject({ estado: "pausada", progreso: 40 });
        expect(enCurso(reanudar(a, "part-a", 4))[0]).toMatchObject({ estado: "activa", progreso: 40 });
    });

    it("el historial acumula en orden de fecha", () => {
        const a = hecha(hecha(aportacionesVacias(), "b", 20), "a", 10);
        expect(historialImpacto(a).map((h) => [h.id, h.total.reputation])).toEqual([["part-a", 250], ["part-b", 500]]);
    });

    it("dos aparatos: se suman, no se pisan, y el mismo premio no se duplica", () => {
        const base = participar(aportacionesVacias("yo"), nueva("a"), 1);
        const mac = hecha(hecha(base, "a", 10), "b", 11);
        const movil = hecha(pausar(hecha(base, "a", 12), "part-a", 99), "c", 13);
        const f = fusionarAportaciones(mac, movil);
        expect(f).toEqual(fusionarAportaciones(movil, mac));
        expect(fusionarAportaciones(f, f)).toEqual(f);
        expect(totales(f)).toEqual({ reputation: 750, contributions: 3, seeds: 0 });
        expect(f.participaciones["part-a"].completadaEn).toBe(10);
    });

    it("un cambio más nuevo no deshace lo completado", () => {
        const base = participar(aportacionesVacias("yo"), nueva("a"), 1);
        expect(totales(fusionarAportaciones(pausar(base, "part-a", 500), hecha(base, "a", 10))).contributions).toBe(1);
    });

    it("lo de otra cuenta no se mezcla ni se enseña", () => {
        const ajena = hecha(aportacionesVacias("ana"), "a", 1);
        expect(totales(fusionarAportaciones(aportacionesVacias("yo"), ajena)).contributions).toBe(0);
        localStorage.setItem(APORTACIONES_KEY, JSON.stringify(ajena));
        expect(totales(leerAportaciones("yo")).contributions).toBe(0);
        expect(totales(leerAportaciones("ana")).contributions).toBe(1);
    });

    it("se guarda y sobrevive a recargar", () => {
        actualizarAportaciones("yo", (a) => hecha(guardarSolicitud(a, "a", { id: "a", title: "Riego" }, 1), "a", 2));
        const leido = leerAportaciones("yo");
        expect(totales(leido).reputation).toBe(250);
        expect(leido.solicitudes.a.datos).toEqual({ id: "a", title: "Riego" });
    });

    it("sanea valores rotos", () => {
        for (const x of [null, 3, "x", [], { participaciones: { a: { ts: "no" }, b: null } }]) {
            expect(totales(normalizarAportaciones(x))).toEqual({ reputation: 0, contributions: 0, seeds: 0 });
        }
    });

    it("viaja con la cuenta y se fusiona al bajar", () => {
        expect(SYNCED_KEYS as readonly string[]).toContain(APORTACIONES_KEY);
        expect(esClaveFusionable(APORTACIONES_KEY)).toBe(true);
        const local = hecha(aportacionesVacias("yo"), "a", 1);
        const r = fusionarConLocal(APORTACIONES_KEY, aportacionesVacias("yo"), JSON.stringify(local));
        expect(r.difiereDeRemoto).toBe(true);
        expect(fusionarAportacionesCrudo(local, JSON.stringify(local)).difiereDeRemoto).toBe(false);
    });
});
