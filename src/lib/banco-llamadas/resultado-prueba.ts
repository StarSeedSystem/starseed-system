/**
 * PRU1128A · resultado de una orden `prueba-control` (BAP1127Z). Puro: valida la forma que la app
 * de la Mac manda por `POST /api/banco-llamadas` y construye el nombre del archivo del buzón.
 *
 * El id usa el mismo patrón que `leerOrdenPruebaControl` (sin espacios ni «/»), y aquí además se
 * rechaza la barra invertida: el nombre del archivo nunca puede llevar una ruta.
 */

const RE_ID = /^[^\s/\\]{1,64}$/;
const MAX_MOTIVO = 120;

export interface ResultadoPrueba {
    ok: boolean;
    motivo: string;
}

export interface EncargoResultadoPrueba {
    tipo: "resultado-prueba";
    id: string;
    resultado: ResultadoPrueba;
}

/** Valida `{tipo:'resultado-prueba', id, resultado:{ok, motivo}}`; null si no tiene esa forma. */
export function leerResultadoPrueba(x: unknown): EncargoResultadoPrueba | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (o.tipo !== "resultado-prueba") return null;
    if (typeof o.id !== "string" || !RE_ID.test(o.id)) return null;
    const r = o.resultado;
    if (!r || typeof r !== "object") return null;
    const rr = r as Record<string, unknown>;
    if (typeof rr.ok !== "boolean") return null;
    if (typeof rr.motivo !== "string") return null;
    const motivo = rr.motivo.replace(/[\u0000-\u001f\u007f]+/g, " ").slice(0, MAX_MOTIVO).trim();
    return { tipo: "resultado-prueba", id: o.id, resultado: { ok: rr.ok, motivo } };
}

/** `<id>.resultado.json`, o null si el id no vale; nunca devuelve una ruta con barras. */
export function nombreResultadoPrueba(id: string): string | null {
    if (typeof id !== "string" || !RE_ID.test(id)) return null;
    return `${id}.resultado.json`;
}
