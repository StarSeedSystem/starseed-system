/** Colaboración en vivo de un proyecto (§4.5): presencia por área/archivo y registro de acciones acotado. Puro: usa `CanalColab` del motor existente. */

import type { CanalColab, OyentesCanal } from "@/lib/vivo/doc-colaborativo/motor";

export const EVENTO_ACCION = "accion-proyecto";
export const MAX_ACCIONES = 200;
const RE_COLOR = /^#[0-9a-fA-F]{6}$/;

export interface PresenciaProyecto {
    clave: string; uid: string | null; nombre: string; color: string;
    area: string | null; archivo: string | null; desde: number;
}
export interface AccionProyecto {
    id: string; uid: string | null; nombre: string; que: string;
    area: string | null; archivo: string | null; t: number;
}
export interface FiltroAcciones { uid?: string; area?: string; archivo?: string; desde?: number }

const esObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texto = (v: unknown, max: number): string | null =>
    typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

/** Presencia del canal → las OTRAS pestañas en el proyecto (nada del canal se cree a ciegas). */
export function leerPresenciaProyecto(
    estado: Record<string, unknown[]> | null | undefined,
    miClave: string,
): PresenciaProyecto[] {
    const out: PresenciaProyecto[] = [];
    for (const [clave, metas] of Object.entries(estado ?? {})) {
        if (clave === miClave) continue;
        const m = Array.isArray(metas) ? metas[metas.length - 1] : null;
        if (!esObj(m)) continue;
        out.push({
            clave,
            uid: texto(m.uid, 64),
            nombre: texto(m.nombre, 60) ?? "Invitado",
            color: typeof m.color === "string" && RE_COLOR.test(m.color) ? m.color : "#888888",
            area: texto(m.area, 80),
            archivo: texto(m.archivo, 120),
            desde: typeof m.desde === "number" && Number.isFinite(m.desde) ? m.desde : 0,
        });
    }
    return out.sort((a, b) => a.desde - b.desde || (a.clave < b.clave ? -1 : 1));
}

/** Acción recibida del canal → acción válida o null. */
export function leerAccion(raw: unknown): AccionProyecto | null {
    if (!esObj(raw)) return null;
    const id = texto(raw.id, 64);
    const que = texto(raw.que, 80);
    if (!id || !que || typeof raw.t !== "number" || !Number.isFinite(raw.t)) return null;
    return {
        id,
        que,
        t: raw.t,
        uid: texto(raw.uid, 64),
        nombre: texto(raw.nombre, 60) ?? "Invitado",
        area: texto(raw.area, 80),
        archivo: texto(raw.archivo, 120),
    };
}

/** Añade una acción al registro: sin repetidas por id, orden por tiempo, tope fijo (cae la más vieja). */
export function agregarAccion(registro: AccionProyecto[], nueva: AccionProyecto, max = MAX_ACCIONES): AccionProyecto[] {
    if (registro.some((a) => a.id === nueva.id)) return registro;
    const todas = [...registro, nueva].sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
    return todas.slice(Math.max(0, todas.length - max));
}

export function filtrarAcciones(registro: AccionProyecto[], f: FiltroAcciones): AccionProyecto[] {
    return registro.filter(
        (a) =>
            (f.uid === undefined || a.uid === f.uid) &&
            (f.area === undefined || a.area === f.area) &&
            (f.archivo === undefined || a.archivo === f.archivo) &&
            (f.desde === undefined || a.t >= f.desde),
    );
}

export interface OpcionesSalaProyecto {
    abrirCanal: (oyentes: OyentesCanal) => CanalColab;
    yo: { uid: string | null; nombre: string; color: string };
    ahora?: () => number;
    alCambiar: (estado: { presentes: PresenciaProyecto[]; acciones: AccionProyecto[] }) => void;
}

/** Sala de un proyecto: anuncia dónde estás, registra y difunde acciones. */
export function abrirSalaProyecto(op: OpcionesSalaProyecto, miClave: string) {
    const ahora = op.ahora ?? Date.now;
    const desde = ahora();
    let presentes: PresenciaProyecto[] = [];
    let acciones: AccionProyecto[] = [];
    let contador = 0;
    const avisar = () => op.alCambiar({ presentes, acciones });
    const canal = op.abrirCanal({
        alEvento: (evento, carga) => {
            const a = evento === EVENTO_ACCION ? leerAccion(carga) : null;
            if (!a) return;
            acciones = agregarAccion(acciones, a);
            avisar();
        },
        alPresencia: (estado) => {
            presentes = leerPresenciaProyecto(estado, miClave);
            avisar();
        },
        alEstado: () => {},
    });
    return {
        irA: (area: string | null, archivo: string | null) => canal.anunciar({ ...op.yo, area, archivo, desde }),
        registrar: (que: string, area: string | null, archivo: string | null) => {
            const a: AccionProyecto = { id: `${miClave}-${++contador}`, uid: op.yo.uid, nombre: op.yo.nombre, que, area, archivo, t: ahora() };
            acciones = agregarAccion(acciones, a);
            canal.enviar(EVENTO_ACCION, { ...a });
            avisar();
        },
        cerrar: () => canal.cerrar(),
    };
}
