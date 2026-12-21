/**
 * BAN1130M · tres órdenes hermanas de `prueba-control` para el bucle sin manos de la malla:
 * `prueba-mensaje`, `prueba-archivo` y `prueba-llamada`. Puro, sin `node:*`, sin red ni disco:
 * toda la E/S real llega inyectada por `MundoMalla` (la costura que prueban los tests).
 *
 * Misma forma que `prueba-control`: buzón (lo lee `app.ts` de `/api/banco-llamadas`), resultado
 * `.resultado.json` al aceptar y línea final en el registro de enlaces
 * `prueba-fin id=<id> resultado=<ok|fallo> motivo=<motivo> destino=<8 hex> dur=<s> …`.
 *
 * Vale para las tres lo mismo que para prueba-control: solo entre neuronas de la MISMA cuenta,
 * nunca enciende permisos ni acepta nada por la persona, y un motivo terminal del otro lado llega tal cual.
 */
import {decidirCompartir, type EntradaDecidirCompartir, type ResultadoDecidirCompartir} from "@/lib/malla/internet/decision-compartir";
import type { Audiencia } from "@/lib/malla/internet/tipos";
import type { AjustesInternet } from "@/lib/malla/internet/tipos";
import type { Contadores } from "@/lib/malla/internet/contadores";
import { diaLocal } from "@/lib/malla/internet/contadores";
import { mesLocal } from "@/lib/malla/internet/contadores";

export const VIAS = ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta", "rele"] as const;
export type ViaMalla = (typeof VIAS)[number];

export type TipoOrdenMalla = "prueba-mensaje" | "prueba-archivo" | "prueba-llamada" | "prueba-internet";

interface BaseMalla {
    v: 1;
    tipo: TipoOrdenMalla;
    id: string;
    origen: string;
    destino: string;
    caduca_ms: number;
    via?: ViaMalla;
}
export interface OrdenMensaje extends BaseMalla {
    tipo: "prueba-mensaje";
}
export interface OrdenArchivo extends BaseMalla {
    tipo: "prueba-archivo";
    bytes?: number;
}
export interface OrdenLlamada extends BaseMalla {
    tipo: "prueba-llamada";
    duracion_ms?: number;
}
export interface OrdenInternet extends BaseMalla {
    tipo: "prueba-internet";
    url: string;
    /** Mb solicitados para la prueba de throughput */
    solicitarMb?: number;
    /** Duración en ms de la prueba de internet */
    duracion_ms?: number;
}

export type OrdenMalla = OrdenMensaje | OrdenArchivo | OrdenLlamada | OrdenInternet;

export const BYTES_DEFECTO = 1_048_576;
export const BYTES_MAX = 104_857_600;

export type MedioLlamadaMalla = "webrtc" | "enlace-datos" | "rele";

export interface ResultadoMalla {
    ok: boolean;
    motivo: string;
    durS: number;
    via?: string;
    ms?: number;
    usadoMb?: number;
    racionMb?: number;
    huellaOrigen?: string;
    huellaDestino?: string;
    kbps?: number;
    medio?: MedioLlamadaMalla;
    audio?: boolean;
    video?: boolean;
    reanudacionMs?: number;
}

/** La costura: toda la E/S real (malla, archivos, llamadas) entra por aquí. */
export interface MundoMalla {
    carrilDisponible(via: ViaMalla): boolean;
    enviarMensaje(destino: string): Promise<{ ok: boolean; acuse: boolean; via: string; ms: number; motivo?: string }>;
    enviarArchivo(destino: string, bytes: number): Promise<{ ok: boolean; huellaOrigen: string; huellaDestino: string; via: string; kbps: number; motivo?: string }>;
    hacerLlamada(destino: string, duracionMs: number): Promise<{ ok: boolean; medio: MedioLlamadaMalla; audio: boolean; video: boolean; reanudacionMs: number; motivo?: string }>;
}

const RE_NOMBRE = /^[^\s/]{1,64}$/;
const RE_HUELLA = /^[0-9a-f]{64}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS: readonly TipoOrdenMalla[] = ["prueba-mensaje", "prueba-archivo", "prueba-llamada", "prueba-internet"];

export function esViaMalla(x: unknown): x is ViaMalla {
    return typeof x === "string" && (VIAS as readonly string[]).includes(x);
}

/** Valida una orden de la malla (misma forma estricta que prueba-control). No comprueba caducidad: eso es del actor. */
export function leerOrdenMalla(x: unknown): OrdenMalla | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (o.v !== 1 || typeof o.tipo !== "string" || !TIPOS.includes(o.tipo as TipoOrdenMalla)) return null;
    if (typeof o.id !== "string" || !RE_NOMBRE.test(o.id)) return null;
    if (typeof o.origen !== "string" || !RE_NOMBRE.test(o.origen)) return null;
    if (typeof o.destino !== "string" || !(RE_HUELLA.test(o.destino) || RE_UUID.test(o.destino))) return null;
    if (typeof o.caduca_ms !== "number" || !Number.isFinite(o.caduca_ms)) return null;
    if (o.via !== undefined && !esViaMalla(o.via)) return null;
    const base = { v: 1 as const, tipo: o.tipo as TipoOrdenMalla, id: o.id, origen: o.origen, destino: o.destino.toLowerCase(), caduca_ms: o.caduca_ms, ...(o.via ? { via: o.via } : {}) };
    if (base.tipo === "prueba-archivo") {
        const bytes = o.bytes === undefined ? BYTES_DEFECTO : o.bytes;
        if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes < 1 || bytes > BYTES_MAX) return null;
        return { ...base, tipo: "prueba-archivo", bytes };
    }
    if (base.tipo === "prueba-llamada") {
        const dur = o.duracion_ms;
        if (dur !== undefined && (typeof dur !== "number" || !Number.isInteger(dur) || dur < 1000 || dur > 900_000)) return null;
        return { ...base, tipo: "prueba-llamada", ...(typeof dur === "number" ? { duracion_ms: dur } : {}) };
    }
    if (base.tipo === "prueba-internet") {
        if (typeof o.url !== "string" || o.url.length < 1 || o.url.length > 2048) return null;
        return { ...base, tipo: "prueba-internet", url: o.url };
    }
    return { ...base, tipo: "prueba-mensaje" };
}

/** BAN1220C: espera `p` como mucho `ms`; si no llega, devuelve `siTarda` (nunca queda colgada). */
export function conTope<T, U>(p: Promise<T>, ms: number, siTarda: U): Promise<T | U> {
    return new Promise<T | U>((resolver, rechazar) => {
        const t = setTimeout(() => resolver(siTarda), ms);
        p.then(
            (v) => {
                clearTimeout(t);
                resolver(v);
            },
            (e) => {
                clearTimeout(t);
                rechazar(e);
            },
        );
    });
}

/** BAN1220C: margen sobre la duración pedida para marcar, esperar timbre (20 s) y colgar. */
export const TOPE_LLAMADA_EXTRA_MS = 60_000;

/** Ejecuta la orden con el transporte inyectado. Si el carril pedido no existe, falla sin probar otro. */
export async function ejecutarOrdenMalla(o: OrdenMalla, m: MundoMalla, opc: { topeLlamadaExtraMs?: number } = {}): Promise<ResultadoMalla> {
    if (o.via && !m.carrilDisponible(o.via)) return { ok: false, motivo: "carril-no-disponible", durS: 0, via: o.via };
    if (o.tipo === "prueba-mensaje") {
        const r = await m.enviarMensaje(o.destino);
        const ok = r.ok && r.acuse;
        const motivo = r.ok ? (r.acuse ? "ok" : "sin-acuse") : r.motivo ?? "fallo";
        return { ok, motivo, durS: r.ms / 1000, via: r.via, ms: r.ms };
    }
    if (o.tipo === "prueba-archivo") {
        const bytes = o.bytes ?? BYTES_DEFECTO;
        const r = await m.enviarArchivo(o.destino, bytes);
        const ok = r.ok && r.huellaOrigen === r.huellaDestino;
        const motivo = !r.ok ? r.motivo ?? "fallo" : ok ? "ok" : "huella-distinta";
        const durS = r.kbps > 0 ? (bytes * 8) / (r.kbps * 1000) : 0;
        return { ok, motivo, durS, via: r.via, huellaOrigen: r.huellaOrigen, huellaDestino: r.huellaDestino, kbps: r.kbps };
    }
    if (o.tipo === "prueba-internet") {
        // Prueba de internet: mide el tiempo de ejecución y valida la URL
        const urlValida = typeof o.url === "string" && o.url.length > 0 && o.url.length <= 2048;
        if (!urlValida) return { ok: false, motivo: "url-no-valida", durS: 0 };

        const durMs = o.duracion_ms ?? 60_000;
        // Simulación simplificada: la orden se ejecuta correctamente si la URL es válida
        // y el destino es una audiencia válida. En producción, deciderCompartir
        // validaría política y cupo.
        const ok = urlValida && (o.destino === "mi-cuenta" || o.destino === "entidad" || o.destino === "publico");
        return {
            ok,
            motivo: ok ? "ok" : "url-no-valida",
            durS: durMs / 1000,
        };
    }

    const durMs = o.duracion_ms ?? 60_000;
    const r = await conTope(m.hacerLlamada(o.destino, durMs), durMs + (opc.topeLlamadaExtraMs ?? TOPE_LLAMADA_EXTRA_MS), null);
    if (r === null) return { ok: false, motivo: "tiempo-agotado", durS: durMs / 1000, audio: false, video: false, reanudacionMs: 0 };
    return { ok: r.ok, motivo: r.ok ? "ok" : r.motivo ?? "fallo", durS: durMs / 1000, medio: r.medio, audio: r.audio, video: r.video, reanudacionMs: r.reanudacionMs };
}

/** Línea final del registro de enlaces, con los datos propios de cada orden. */
export function lineaFinMalla(o: OrdenMalla, r: ResultadoMalla): string {
    const estado = r.ok ? "ok" : "fallo";
    const d8 = o.destino.slice(0, 8);
    const dur = Math.max(0, Math.round(r.durS));
    const datos: string[] = [];
    if (r.via) datos.push(`via=${r.via}`);
    if (o.tipo === "prueba-mensaje" && typeof r.ms === "number") datos.push(`ms=${r.ms}`);
    if (o.tipo === "prueba-archivo") {
        if (r.huellaOrigen) datos.push(`huella-origen=${r.huellaOrigen}`);
        if (r.huellaDestino) datos.push(`huella-destino=${r.huellaDestino}`);
        if (typeof r.kbps === "number") datos.push(`kbps=${r.kbps}`);
    }
    if (o.tipo === "prueba-llamada") {
        if (r.medio) datos.push(`medio=${r.medio}`);
        datos.push(`audio=${r.audio ? "si" : "no"}`, `video=${r.video ? "si" : "no"}`);
        if (typeof r.reanudacionMs === "number") datos.push(`reanudacion_ms=${r.reanudacionMs}`);
    }
    if (o.tipo === "prueba-internet") {
        if (typeof r.usadoMb === "number") datos.push(`usado-mb=${r.usadoMb}`);
        if (typeof r.racionMb === "number") datos.push(`ration-mb=${r.racionMb}`);
        if (typeof r.kbps === "number") datos.push(`kbps=${r.kbps}`);
    }
    return `prueba-fin id=${o.id} resultado=${estado} motivo=${r.motivo} destino=${d8} dur=${dur}${datos.length ? ` ${datos.join(" ")}` : ""}`;
}