// ════════════════════════════════════════════════════════════════
// StarSeed OS — Pasar el cursor a otra neurona por la orilla (CUR1221E)
// ----------------------------------------------------------------
// Qué neurona hay detrás de cada orilla de ESTE aparato, si el paso está
// encendido y si este aparato deja que sus neuronas con control le pasen
// su cursor. Se guarda por id de aparato en `starseed.cursor.orillas.v1`
// (sincronizada: cada aparato aplica la suya y se configura desde otro).
// Lo puro va exportado para pruebas.
// ════════════════════════════════════════════════════════════════

import { useSyncExternalStore } from "react";

export type Orilla = "izquierda" | "derecha" | "arriba" | "abajo";
export const ORILLAS: readonly Orilla[] = ["izquierda", "derecha", "arriba", "abajo"];

export const NOMBRE_ORILLA: Record<Orilla, string> = {
    izquierda: "Izquierda", derecha: "Derecha", arriba: "Arriba", abajo: "Abajo",
};

export interface OrillasAparato {
    /** Paso por la orilla encendido en este aparato. */
    activo: boolean;
    /** Deja que mis neuronas con control pasen aquí su cursor StarSeed. */
    recibir: boolean;
    /** Neurona (id) detrás de cada orilla. */
    orillas: Partial<Record<Orilla, string>>;
}

export interface AlmacenOrillas {
    v: 1;
    aparatos: Record<string, OrillasAparato>;
}

export const ORILLAS_FABRICA: OrillasAparato = { activo: true, recibir: true, orillas: {} };
export const CLAVE_ORILLAS = "starseed.cursor.orillas.v1";
export const EVENTO_ORILLAS = "starseed:cursor-orillas";

const RE_ID = /^[A-Za-z0-9_.:-]{1,120}$/;

export function sanearOrillasAparato(x: unknown): OrillasAparato {
    const e = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const orillas: Partial<Record<Orilla, string>> = {};
    const o = e.orillas && typeof e.orillas === "object" ? (e.orillas as Record<string, unknown>) : {};
    for (const k of ORILLAS) {
        const v = o[k];
        if (typeof v === "string" && RE_ID.test(v)) orillas[k] = v;
    }
    return {
        activo: typeof e.activo === "boolean" ? e.activo : ORILLAS_FABRICA.activo,
        recibir: typeof e.recibir === "boolean" ? e.recibir : ORILLAS_FABRICA.recibir,
        orillas,
    };
}

export function leerAlmacenOrillas(entrada: unknown): AlmacenOrillas {
    let valor = entrada;
    if (typeof valor === "string") {
        try { valor = JSON.parse(valor); } catch { return { v: 1, aparatos: {} }; }
    }
    const aparatos: Record<string, OrillasAparato> = {};
    const a = valor && typeof valor === "object" ? (valor as Record<string, unknown>).aparatos : null;
    if (a && typeof a === "object") {
        for (const [id, cfg] of Object.entries(a as Record<string, unknown>)) {
            if (RE_ID.test(id)) aparatos[id] = sanearOrillasAparato(cfg);
        }
    }
    return { v: 1, aparatos };
}

export function orillasDe(almacen: AlmacenOrillas, aparato: string | null): OrillasAparato {
    return (aparato && almacen.aparatos[aparato]) || ORILLAS_FABRICA;
}

/** Cambia la config de un aparato. Una neurona no puede ir detrás de dos orillas. Pura. */
export function cambiarOrillas(almacen: AlmacenOrillas, aparato: string, cambio: Partial<OrillasAparato>): AlmacenOrillas {
    const previa = orillasDe(almacen, aparato);
    const siguiente = sanearOrillasAparato({ ...previa, ...cambio, orillas: { ...previa.orillas, ...(cambio.orillas ?? {}) } });
    if (cambio.orillas) {
        for (const [orilla, neurona] of Object.entries(cambio.orillas) as [Orilla, string | undefined][]) {
            if (!neurona) { delete siguiente.orillas[orilla]; continue; }
            for (const otra of ORILLAS) if (otra !== orilla && siguiente.orillas[otra] === neurona) delete siguiente.orillas[otra];
        }
    }
    return { v: 1, aparatos: { ...almacen.aparatos, [aparato]: siguiente } };
}

// ── Almacén en el navegador ──────────────────────────────────────
const VACIO: AlmacenOrillas = { v: 1, aparatos: {} };
let cache: { raw: string; valor: AlmacenOrillas } = { raw: "", valor: VACIO };

function enCliente(): boolean {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

export function leerOrillas(): AlmacenOrillas {
    if (!enCliente()) return VACIO;
    let raw = "";
    try { raw = localStorage.getItem(CLAVE_ORILLAS) ?? ""; } catch { raw = ""; }
    if (raw === cache.raw) return cache.valor;
    cache = { raw, valor: raw ? leerAlmacenOrillas(raw) : VACIO };
    return cache.valor;
}

export function editarOrillas(aparato: string, cambio: Partial<OrillasAparato>): void {
    if (!enCliente()) return;
    try { localStorage.setItem(CLAVE_ORILLAS, JSON.stringify(cambiarOrillas(leerOrillas(), aparato, cambio))); } catch { /* cuota llena */ }
    try { window.dispatchEvent(new Event(EVENTO_ORILLAS)); } catch { /* noop */ }
}

function suscribir(cb: () => void): () => void {
    if (!enCliente()) return () => { };
    const alAlmacen = (e: StorageEvent) => { if (e.key === CLAVE_ORILLAS || e.key === null) cb(); };
    window.addEventListener(EVENTO_ORILLAS, cb);
    window.addEventListener("storage", alAlmacen);
    return () => {
        window.removeEventListener(EVENTO_ORILLAS, cb);
        window.removeEventListener("storage", alAlmacen);
    };
}

export function useOrillas(): AlmacenOrillas {
    return useSyncExternalStore(suscribir, leerOrillas, () => VACIO);
}
