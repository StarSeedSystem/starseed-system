"use client";
/**
 * Datos económicos REALES del paquete B — Ola 0929.
 *
 * Fuente: el proyecto Supabase del OS — `grain_types` (catálogo público de granos) y, con sesión,
 * `wallets` + `economy_ledger`
 * (RLS por auth.uid()). La cartera beta es de solo lectura: ninguna operación mueve valor real
 * (SOP architecture/integracion-portal-starseed-os.md). Una lectura compartida por clave:
 * en la pestaña Economía el catálogo se pide UNA vez.
 *
 * La Semilla tiene un valor FIJO y no cotiza (Maggasukha, 23-12): la «Bolsa de la Semilla» simulada
 * (`seed_market`, un precio variable en euros) se retiró de todos los widgets. No se vuelve a leer.
 */
import { createClient } from "@/utils/supabase/client";

export interface GranoTipo { id: string; nombre: string; color: string; semillasPor100g: number }

export interface MovimientoCartera { tipo: string; semillas: number; nombre: string; ts: number | null }
export interface DatosCartera {
    uid: string | null;
    /** Hay fila en `wallets` (si no, la cartera existe a 0: no es un error). */
    tieneCartera: boolean;
    semillas: number;
    granos: Record<string, number>;
    movimientos: MovimientoCartera[];
}

/** Dónde se explica qué es la Semilla, su valor de partida y a dónde va lo recaudado. */
export const RUTA_SEMILLAS = "/servidores-starseed";
const GRANO_POR_DEFECTO = "#9FE870";

// ── Puros ────────────────────────────────────────────────────────────────────

const num = (v: unknown): number => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
};

/** Gramos de un grano en el jsonb de la cartera (por id, nombre o nombre en minúsculas). */
export function gramosDe(granos: Record<string, unknown> | null | undefined, g: Pick<GranoTipo, "id" | "nombre">): number {
    if (!granos) return 0;
    return num(granos[g.id] ?? granos[g.nombre] ?? granos[g.nombre.toLowerCase()]);
}

/** Composición de la cartera en granos: gramos, semillas equivalentes y peso relativo. */
export function composicion(granos: Record<string, unknown> | null | undefined, tipos: GranoTipo[]): { grano: GranoTipo; gramos: number; semillas: number; pct: number }[] {
    const filas = tipos.map((g) => {
        const gramos = gramosDe(granos, g);
        return { grano: g, gramos, semillas: (gramos / 100) * g.semillasPor100g };
    }).filter((f) => f.gramos > 0);
    const total = filas.reduce((s, f) => s + f.semillas, 0);
    return filas.map((f) => ({ ...f, pct: total > 0 ? f.semillas / total : 0 })).sort((a, b) => b.semillas - a.semillas);
}

const ENTERO = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const UN_DECIMAL = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });

export function entero(v: number): string {
    return ENTERO.format(v);
}
/** 1234 → «1,2 k»; 2_500_000 → «2,5 M». */
export function compacto(v: number): string {
    const a = Math.abs(v);
    if (a >= 1_000_000) return `${UN_DECIMAL.format(v / 1_000_000)} M`;
    if (a >= 10_000) return `${UN_DECIMAL.format(v / 1_000)} k`;
    return ENTERO.format(v);
}
// ── Red ─────────────────────────────────────────────────────────────────────

/** Catálogo de granos: cuántas semillas valen 100 g de cada uno. Público. */
export async function cargarGranos(): Promise<GranoTipo[]> {
    const { data, error } = await createClient().from("grain_types").select("id, name, color, seeds_per_100g").order("name");
    if (error) throw new Error("No se pudo leer el catálogo de granos.");
    return ((data as { id: string; name: string | null; color: string | null; seeds_per_100g: unknown }[] | null) ?? []).map((r) => ({
        id: r.id,
        nombre: r.name?.trim() || "Grano",
        color: /^#[0-9a-f]{6}$/i.test(r.color?.trim() ?? "") ? (r.color as string).trim() : GRANO_POR_DEFECTO,
        semillasPor100g: num(r.seeds_per_100g),
    }));
}

/** Tu cartera beta (solo lectura) y tus 8 últimos movimientos. Sin sesión → vacío honesto. */
export async function cargarCartera(uid: string | null): Promise<DatosCartera> {
    if (!uid) return { uid: null, tieneCartera: false, semillas: 0, granos: {}, movimientos: [] };
    const sb = createClient();
    const [w, l] = await Promise.all([
        sb.from("wallets").select("semillas, granos").eq("user_id", uid).maybeSingle(),
        sb.from("economy_ledger").select("kind, seeds, name, ts").eq("user_id", uid).order("ts", { ascending: false }).limit(8),
    ]);
    if (w.error && l.error) throw new Error("No se pudo leer tu cartera.");
    const fila = (w.data as { semillas: unknown; granos: Record<string, unknown> | null } | null) ?? null;
    const granos: Record<string, number> = {};
    for (const [k, v] of Object.entries(fila?.granos ?? {})) granos[k] = num(v);
    return {
        uid,
        tieneCartera: !!fila,
        semillas: num(fila?.semillas),
        granos,
        movimientos: ((l.data as { kind: string | null; seeds: unknown; name: string | null; ts: string | null }[] | null) ?? []).map((r) => ({
            tipo: r.kind?.trim() || "movimiento",
            semillas: num(r.seeds),
            nombre: r.name?.trim() || "Movimiento",
            ts: r.ts ? Date.parse(r.ts) || null : null,
        })),
    };
}
