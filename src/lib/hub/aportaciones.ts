/**
 * aportaciones — Solicitudes, participaciones y premios del Hub, guardados con la cuenta (HUB0102).
 *
 * Antes vivían solo en la memoria de la página: al recargar se perdían la reputación, las Semillas
 * y las insignias ganadas. Ahora están en UNA clave que viaja con la cuenta (SYNCED_KEYS) y que se
 * FUSIONA por id, así dos aparatos no se pisan.
 *
 *  · Los contadores NO se guardan: se calculan de las aportaciones completadas. Nunca se duplican.
 *  · Una participación por solicitud (`part-<id de la solicitud>`): apuntarse y agendarla es una sola,
 *    y completarla dos veces, o en dos aparatos, da un solo premio.
 *  · «Completada» es definitivo: ningún cambio más nuevo de otro aparato la deshace.
 *  · Las Semillas solo cuentan cuando quien publicó la petición confirma la ayuda (decisión de
 *    Maggasukha, 02-01-2027; ver `red-ayudas.ts`). Aquí no se mueve ninguna cartera: las Semillas reales
 *    están apagadas hasta que se aprueben. Ni la reputación ni las Semillas dan votos.
 *
 * Datos puros: ni React ni `node:*`.
 */
import { safeGet, safeSet } from "@/lib/safe-storage";

export const APORTACIONES_KEY = "starseed.hub.aportaciones.v1";
export const APORTACIONES_EVENT = "starseed:hub-aportaciones";

/** Valores provisionales. Las Semillas que valen son las de la base (`hub_ajustes`); este número solo acompaña a lo guardado. */
export const PREMIO_POR_APORTACION = { reputacion: 250, semillas: 10 } as const;
export const INSIGNIA_POR_DEFECTO = "Aportante StarSeed";

export type EstadoParticipacion = "activa" | "pausada" | "completada";
export type OrigenParticipacion = "voluntario" | "agenda";

export interface PremioAportacion {
    reputacion: number;
    semillas: number;
    semillasEstado: "por-acreditar";
    insignia: string;
}

export interface Participacion {
    id: string;
    solicitudId: string;
    titulo: string;
    detalle: string;
    origen: OrigenParticipacion;
    urgente: boolean;
    progreso: number;
    estado: EstadoParticipacion;
    insignia: string;
    ts: number;
    completadaEn?: number;
    premio?: PremioAportacion;
}

/** La solicitud se guarda tal como la pinta la página; aquí solo importan el id y la fecha. */
export interface SolicitudGuardada {
    id: string;
    ts: number;
    datos: Record<string, unknown>;
}

export interface Aportaciones {
    v: 1;
    /** Cuenta dueña: en un navegador compartido, lo de una persona no pasa a otra. */
    cuenta: string | null;
    solicitudes: Record<string, SolicitudGuardada>;
    participaciones: Record<string, Participacion>;
}

export function aportacionesVacias(cuenta: string | null = null): Aportaciones {
    return { v: 1, cuenta, solicitudes: {}, participaciones: {} };
}

/* ── Normalización ─────────────────────────────────────────────────────────── */

const esObjeto = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const numero = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) && x >= 0 ? x : null);
const texto = (x: unknown, defecto = ""): string => (typeof x === "string" ? x : defecto);
const acotar = (n: number): number => Math.max(0, Math.min(100, Math.round(n)));
const idValido = (id: string): boolean => !!id && id !== "__proto__";

function premioDe(x: unknown, insignia: string): PremioAportacion {
    const p = esObjeto(x) ? x : {};
    return {
        reputacion: numero(p.reputacion) ?? PREMIO_POR_APORTACION.reputacion,
        semillas: numero(p.semillas) ?? PREMIO_POR_APORTACION.semillas,
        semillasEstado: "por-acreditar",
        insignia: texto(p.insignia) || insignia,
    };
}

function participacionDe(id: string, x: unknown): Participacion | null {
    if (!esObjeto(x)) return null;
    const ts = numero(x.ts);
    const titulo = texto(x.titulo);
    if (ts === null || !titulo) return null;
    const estado: EstadoParticipacion = x.estado === "completada" || x.estado === "pausada" ? x.estado : "activa";
    const insignia = texto(x.insignia) || INSIGNIA_POR_DEFECTO;
    const base: Participacion = {
        id,
        solicitudId: texto(x.solicitudId),
        titulo,
        detalle: texto(x.detalle),
        origen: x.origen === "agenda" ? "agenda" : "voluntario",
        urgente: x.urgente === true,
        progreso: estado === "completada" ? 100 : acotar(numero(x.progreso) ?? 0),
        estado,
        insignia,
        ts,
    };
    return estado === "completada"
        ? { ...base, completadaEn: numero(x.completadaEn) ?? ts, premio: premioDe(x.premio, insignia) }
        : base;
}

/** Sanea cualquier valor (de la cuenta, de otra versión o corrupto). Nunca lanza. */
export function normalizarAportaciones(x: unknown): Aportaciones {
    const out = aportacionesVacias();
    if (!esObjeto(x)) return out;
    out.cuenta = texto(x.cuenta) || null;
    if (esObjeto(x.solicitudes)) {
        for (const [id, s] of Object.entries(x.solicitudes)) {
            if (!idValido(id) || !esObjeto(s) || !esObjeto(s.datos)) continue;
            const ts = numero(s.ts);
            if (ts !== null) out.solicitudes[id] = { id, ts, datos: s.datos };
        }
    }
    if (esObjeto(x.participaciones)) {
        for (const [id, p] of Object.entries(x.participaciones)) {
            const ok = idValido(id) ? participacionDe(id, p) : null;
            if (ok) out.participaciones[id] = ok;
        }
    }
    return out;
}

/* ── Fusión entre aparatos ─────────────────────────────────────────────────── */

/** JSON con las claves ordenadas: la cuenta (jsonb) las reordena. */
function estable(v: unknown): string {
    if (v === null || typeof v !== "object") return JSON.stringify(v) ?? "null";
    if (Array.isArray(v)) return `[${v.map(estable).join(",")}]`;
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${estable(o[k])}`).join(",")}}`;
}

function masNuevo<T extends { ts: number }>(a: T, b: T): T {
    if (a.ts !== b.ts) return a.ts > b.ts ? a : b;
    return estable(a) >= estable(b) ? a : b;
}

function ganaParticipacion(a: Participacion, b: Participacion): Participacion {
    const ca = a.estado === "completada";
    const cb = b.estado === "completada";
    if (ca !== cb) return ca ? a : b;
    if (ca && cb && a.completadaEn !== b.completadaEn) return (a.completadaEn ?? 0) < (b.completadaEn ?? 0) ? a : b;
    return masNuevo(a, b);
}

function fusionarMapa<T>(a: Record<string, T>, b: Record<string, T>, gana: (x: T, y: T) => T): Record<string, T> {
    const out = { ...a };
    for (const [id, v] of Object.entries(b)) out[id] = out[id] ? gana(out[id], v) : v;
    return out;
}

/** Da lo mismo en cualquier orden. Si son de cuentas distintas manda `a` (lo que llega de la cuenta). */
export function fusionarAportaciones(a: unknown, b: unknown): Aportaciones {
    const x = normalizarAportaciones(a);
    const y = normalizarAportaciones(b);
    if (x.cuenta && y.cuenta && x.cuenta !== y.cuenta) return x;
    return {
        v: 1,
        cuenta: x.cuenta ?? y.cuenta,
        solicitudes: fusionarMapa(x.solicitudes, y.solicitudes, masNuevo),
        participaciones: fusionarMapa(x.participaciones, y.participaciones, ganaParticipacion),
    };
}

function desdeTexto(crudo: string | null): unknown {
    if (!crudo) return null;
    try { return JSON.parse(crudo); } catch { return null; }
}

/** Gancho de la sincronización (ver `CLAVES_FUSIONABLES` en settings-sync). */
export function fusionarAportacionesCrudo(remoto: unknown, localRaw: string | null): { valor: Aportaciones; difiereDeRemoto: boolean } {
    const valor = fusionarAportaciones(remoto, desdeTexto(localRaw));
    return { valor, difiereDeRemoto: estable(valor) !== estable(normalizarAportaciones(remoto)) };
}

/* ── Cambios (puros: devuelven un estado nuevo) ────────────────────────────── */

export const idParticipacion = (solicitudId: string): string => `part-${solicitudId}`;

export function guardarSolicitud(a: Aportaciones, id: string, datos: Record<string, unknown>, ahora = Date.now()): Aportaciones {
    return { ...a, solicitudes: { ...a.solicitudes, [id]: { id, ts: ahora, datos } } };
}

export interface NuevaParticipacion {
    solicitudId: string;
    titulo: string;
    detalle: string;
    origen: OrigenParticipacion;
    urgente: boolean;
    insignia?: string;
}

/** Apunta o agenda. Si ya existía conserva su progreso; si ya estaba completada no cambia nada. */
export function participar(a: Aportaciones, n: NuevaParticipacion, ahora = Date.now()): Aportaciones {
    const id = idParticipacion(n.solicitudId);
    const previa = a.participaciones[id];
    if (previa?.estado === "completada") return a;
    const nueva: Participacion = {
        ...n, id, insignia: n.insignia?.trim() || INSIGNIA_POR_DEFECTO,
        progreso: previa?.progreso ?? 0, estado: "activa", ts: ahora,
    };
    return { ...a, participaciones: { ...a.participaciones, [id]: nueva } };
}

function cambiar(a: Aportaciones, id: string, campos: Partial<Participacion>, ahora: number): Aportaciones {
    const p = a.participaciones[id];
    if (!p || p.estado === "completada") return a;
    return { ...a, participaciones: { ...a.participaciones, [id]: { ...p, ...campos, ts: ahora } } };
}

export function avanzar(a: Aportaciones, id: string, delta: number, ahora = Date.now()): Aportaciones {
    const p = a.participaciones[id];
    return p ? cambiar(a, id, { progreso: acotar(p.progreso + delta) }, ahora) : a;
}

export const pausar = (a: Aportaciones, id: string, ahora = Date.now()) => cambiar(a, id, { estado: "pausada" }, ahora);
export const reanudar = (a: Aportaciones, id: string, ahora = Date.now()) => cambiar(a, id, { estado: "activa" }, ahora);

/** Completa y premia UNA vez. Exige haber llegado al 100 %. */
export function completar(a: Aportaciones, id: string, ahora = Date.now()): Aportaciones {
    const p = a.participaciones[id];
    if (!p || p.progreso < 100) return a;
    return cambiar(a, id, {
        estado: "completada",
        completadaEn: ahora,
        premio: { ...PREMIO_POR_APORTACION, semillasEstado: "por-acreditar", insignia: p.insignia },
    }, ahora);
}

/* ── Lo que se enseña ──────────────────────────────────────────────────────── */

export function enCurso(a: Aportaciones): Participacion[] {
    return Object.values(a.participaciones)
        .filter((p) => p.estado !== "completada")
        .sort((x, y) => Number(x.estado === "pausada") - Number(y.estado === "pausada") || y.ts - x.ts);
}

/** Completadas, de la más antigua a la más nueva. */
export function completadas(a: Aportaciones): Participacion[] {
    return Object.values(a.participaciones)
        .filter((p) => p.estado === "completada")
        .sort((x, y) => (x.completadaEn ?? 0) - (y.completadaEn ?? 0) || (x.id < y.id ? -1 : 1));
}

export interface PasoHistorial {
    id: string;
    titulo: string;
    fecha: number;
    insignia: string;
    /** Ganado con esta aportación. */
    gana: { reputation: number; contributions: number; seeds: number };
    /** Acumulado hasta esta aportación. */
    total: { reputation: number; contributions: number; seeds: number };
}

/** `confirmadas`: peticiones cuya ayuda ya confirmó quien las publicó. Sin confirmar, 0 Semillas. */
export function historialImpacto(a: Aportaciones, confirmadas: ReadonlySet<string> = new Set(), semillasPorAyuda = 0): PasoHistorial[] {
    let acumulado = { reputation: 0, contributions: 0, seeds: 0 };
    return completadas(a).map((p) => {
        const gana = { reputation: p.premio?.reputacion ?? 0, contributions: 1, seeds: confirmadas.has(p.solicitudId) ? semillasPorAyuda : 0 };
        acumulado = {
            reputation: acumulado.reputation + gana.reputation,
            contributions: acumulado.contributions + 1,
            seeds: acumulado.seeds + gana.seeds,
        };
        return { id: p.id, titulo: p.titulo, fecha: p.completadaEn ?? p.ts, insignia: p.premio?.insignia ?? p.insignia, gana, total: acumulado };
    });
}

export function totales(a: Aportaciones, confirmadas?: ReadonlySet<string>, semillasPorAyuda?: number): PasoHistorial["total"] {
    return historialImpacto(a, confirmadas, semillasPorAyuda).at(-1)?.total ?? { reputation: 0, contributions: 0, seeds: 0 };
}

/* ── Almacén ───────────────────────────────────────────────────────────────── */

/** Lee lo guardado. Con `uid`, lo que sea de otra cuenta no se enseña ni se mezcla. */
export function leerAportaciones(uid: string | null = null): Aportaciones {
    const a = normalizarAportaciones(desdeTexto(safeGet(APORTACIONES_KEY)));
    if (!uid) return a;
    return a.cuenta && a.cuenta !== uid ? aportacionesVacias(uid) : { ...a, cuenta: uid };
}

/** Aplica un cambio sobre lo ÚLTIMO guardado (otra pestaña pudo escribir) y lo guarda. */
export function actualizarAportaciones(uid: string | null, cambio: (a: Aportaciones) => Aportaciones): Aportaciones {
    const antes = leerAportaciones(uid);
    const despues = cambio(antes);
    if (despues === antes) return antes;
    safeSet(APORTACIONES_KEY, JSON.stringify(despues));
    if (typeof window !== "undefined") window.dispatchEvent(new Event(APORTACIONES_EVENT));
    return despues;
}
