/**
 * Reactivador de todos los directores de Genesis (2026-10-06).
 *
 * Alex: «debería de haber un botón hasta arriba para lanzar un reactivador de todos los
 * directores que verifique y repare cualquier error o situación». El trabajo lo hace
 * `scripts/puente/reactivar_mando.py` (servicios, autocuración completa, orquestador y
 * medidores) y deja su parte, paso a paso, en `~/.starseed/reactivador-ultimo.json`. Aquí:
 * los tipos, la lectura del parte y las decisiones puras del botón.
 */
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import type { AgendaDirectores, FilaAgendaDirector, InformeReactivador } from "./reactivador-tipos";

export * from "./reactivador-tipos";

export const RUTA_INFORME = path.join(os.homedir(), ".starseed", "reactivador-ultimo.json");
export const RUTA_AGENDA = path.join(os.homedir(), ".starseed", "agenda-directores.json");

export async function leerInformeReactivador(ruta = RUTA_INFORME): Promise<InformeReactivador | null> {
    try {
        const crudo = JSON.parse(await readFile(ruta, "utf8")) as Partial<InformeReactivador>;
        if (!crudo || typeof crudo !== "object" || typeof crudo.t !== "string") return null;
        return {
            t: crudo.t,
            origen: crudo.origen,
            enMarcha: Boolean(crudo.enMarcha),
            pasos: Array.isArray(crudo.pasos) ? crudo.pasos.filter((p) => p && typeof p.paso === "string") : [],
            resumen: typeof crudo.resumen === "string" ? crudo.resumen : "",
            segundos: typeof crudo.segundos === "number" ? crudo.segundos : undefined,
        };
    } catch {
        return null;
    }
}


function filaAgenda(crudo: unknown): FilaAgendaDirector | null {
    if (!crudo || typeof crudo !== "object") return null;
    const f = crudo as Record<string, unknown>;
    if (typeof f.director !== "string") return null;
    const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
    return {
        director: f.director,
        ultima_actividad: num(f.ultima_actividad),
        hace_s: num(f.hace_s),
        proxima_programada: num(f.proxima_programada),
        en_s: num(f.en_s),
        causa: typeof f.causa === "string" ? f.causa : "",
        arreglo: typeof f.arreglo === "string" ? f.arreglo : "",
        estado: typeof f.estado === "string" ? f.estado : "",
    };
}

/** Lee la agenda de directores (medidor honesto). Sin archivo o basura → null. */
export async function leerAgendaDirectores(ruta = RUTA_AGENDA): Promise<AgendaDirectores | null> {
    try {
        const crudo = JSON.parse(await readFile(ruta, "utf8")) as Record<string, unknown>;
        if (!crudo || typeof crudo !== "object") return null;
        const filas = Array.isArray(crudo.directores) ? crudo.directores.map(filaAgenda).filter((f): f is FilaAgendaDirector => f !== null) : [];
        const r = (crudo.reactivador_completo && typeof crudo.reactivador_completo === "object"
            ? (crudo.reactivador_completo as Record<string, unknown>)
            : {}) as Record<string, unknown>;
        const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
        return {
            generado: typeof crudo.generado === "number" ? crudo.generado : 0,
            directores: filas,
            reactivador_completo: {
                ultima_pasada: num(r.ultima_pasada),
                hace_s: num(r.hace_s),
                proxima_programada: num(r.proxima_programada),
                es_boton_de_emergencia: r.es_boton_de_emergencia !== false,
            },
        };
    } catch {
        return null;
    }
}
