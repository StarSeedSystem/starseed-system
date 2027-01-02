/**
 * red-ayudas — las peticiones del Hub que se ven entre personas y la confirmación de cada ayuda (HUB0102B).
 *
 * Las Semillas de una ayuda solo cuentan cuando las confirma quien publicó la petición. Todo lo decide la
 * base de datos (`20270102190000_hub_ayudas.sql`); aquí se lee, se ordena y se pide.
 * Mezcla pura con lo guardado en la cuenta: sin red, cada persona sigue viendo lo suyo.
 */
import type { Aportaciones } from "./aportaciones";

export type EstadoAyuda = "apuntada" | "terminada" | "confirmada";

export interface AyudaRecibida { id: string; firma: string; papel: string; estado: EstadoAyuda }

export interface SolicitudRed {
    id: string;
    firma: string;
    datos: Record<string, unknown>;
    abierta: boolean;
    mia: boolean;
    personas: number;
    miAyuda: EstadoAyuda | null;
    /** Solo llega con contenido a quien publicó la petición. */
    ayudas: AyudaRecibida[];
}

export interface RedHub {
    solicitudes: SolicitudRed[];
    semillasPorAyuda: number;
    entregadas: number;
    porEntregar: number;
}

/** `sin-servicio`: sin sesión o la base aún no lo tiene. Lo guardado en la cuenta sigue funcionando. */
export type EstadoRed = { estado: "cargando" | "sin-servicio" } | { estado: "error"; motivo: string } | { estado: "lista"; red: RedHub };

const URGENCIAS: Record<string, number> = { "Crítico": 4, "Alto": 3, "Medio": 2, "Bajo": 1 };

/** La petición de otra persona con la forma que pinta la página. */
function desdeRed(s: SolicitudRed): Record<string, unknown> {
    const d = s.datos;
    const txt = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
    return {
        id: s.id, title: txt("title"), source: txt("source"), urgency: txt("urgency"), urgencyVal: URGENCIAS[txt("urgency")] ?? 1,
        date: txt("date"), description: txt("description"), potentialBadge: txt("potentialBadge") || "Aportante StarSeed",
        members: [], tags: Array.isArray(d.tags) ? d.tags.filter((t) => typeof t === "string") : [],
        aiAppGenerated: false, messagingGroupCreated: false, goalsAchieved: false,
    };
}

export interface SolicitudVista { id: string; datos: Record<string, unknown>; enRed: SolicitudRed | null; mia: boolean }

/** Lo de la cuenta más lo de la red, sin repetir. En lo ajeno, el texto de la red manda sobre la copia guardada. */
export function mezclarSolicitudes(a: Aportaciones, red: RedHub | null): SolicitudVista[] {
    const deRed = new Map((red?.solicitudes ?? []).map((s) => [s.id, s]));
    const vistas = Object.values(a.solicitudes).map(({ id, datos }): SolicitudVista => {
        const r = deRed.get(id) ?? null;
        deRed.delete(id);
        const mia = r ? r.mia : datos.ajena !== true;
        if (!r || mia) return { id, datos, enRed: r, mia };
        const { members, calendarItemId, aiAppGenerated, aiAppName, messagingGroupCreated, goalsAchieved } = datos;
        return { id, enRed: r, mia, datos: { ...desdeRed(r), members, calendarItemId, aiAppGenerated, aiAppName, messagingGroupCreated, goalsAchieved, ajena: true } };
    });
    for (const s of deRed.values()) vistas.push({ id: s.id, datos: { ...desdeRed(s), ...(s.mia ? {} : { ajena: true }) }, enRed: s, mia: s.mia });
    return vistas;
}

/** Peticiones cuyas Semillas ya cuentan para mí. */
export const confirmadasPara = (red: RedHub | null): ReadonlySet<string> =>
    new Set((red?.solicitudes ?? []).filter((s) => s.miAyuda === "confirmada").map((s) => s.id));
