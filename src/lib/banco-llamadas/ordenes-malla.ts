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

import {
    BYTES_MAX_PRUEBA_INTERNET,
    RECURSO_PRUEBA_DEFECTO,
    motivoDePuerta,
    recursoPorBytes,
    recursoPorUrl,
    urlDeRecurso,
} from "@/lib/malla/puerta/prueba-internet"; // LAB1220D (puro, sin node:*)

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
/**
 * LAB1220D · Esta neurona (sin internet, o como si no lo tuviera) pide una URL de prueba de la lista cerrada por la
 * puerta de otra neurona de la cuenta, directa o en cadena (`relevo`). `destino` es la puerta.
 */
export interface OrdenInternet extends BaseMalla {
    tipo: "prueba-internet";
    puerta: string;
    relevo?: string;
    /** Siempre una de `URLS_PRUEBA_INTERNET` (la orden nunca trae una URL libre). */
    url: string;
    /** Tamaño conocido del recurso elegido (ausente si es de tamaño variable). */
    bytes?: number;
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
    huellaOrigen?: string;
    huellaDestino?: string;
    kbps?: number;
    medio?: MedioLlamadaMalla;
    audio?: boolean;
    video?: boolean;
    reanudacionMs?: number;
    /** LAB1220D · prueba-internet: ms hasta el primer byte, bytes recibidos, puerta y relevo pedidos, motivo crudo. */
    msPrimerByte?: number;
    bytes?: number;
    puerta?: string;
    relevo?: string | null;
    detalle?: string;
}

/** LAB1220D · Lo que devuelve la petición por la puerta. Lo no medido va `null` (se escribe «sin-medir»). */
export interface RespuestaInternetMalla {
    ok: boolean;
    motivo?: string;
    estadoHttp?: number;
    bytes: number | null;
    msPrimerByte: number | null;
    msTotal: number | null;
    /** Carril real del primer salto, si se sabe. */
    via?: string;
    /** Ruta real (ids de la orden): puerta y relevo (null = directa). */
    ruta?: { puerta: string; relevo: string | null } | null;
}

/** La costura: toda la E/S real (malla, archivos, llamadas) entra por aquí. */
export interface MundoMalla {
    carrilDisponible(via: ViaMalla): boolean;
    enviarMensaje(destino: string): Promise<{ ok: boolean; acuse: boolean; via: string; ms: number; motivo?: string }>;
    enviarArchivo(destino: string, bytes: number): Promise<{ ok: boolean; huellaOrigen: string; huellaDestino: string; via: string; kbps: number; motivo?: string }>;
    hacerLlamada(destino: string, duracionMs: number): Promise<{ ok: boolean; medio: MedioLlamadaMalla; audio: boolean; video: boolean; reanudacionMs: number; motivo?: string }>;
    /** LAB1220D · Pide `url` (de la lista cerrada) por la puerta. Sin esto, «puerta-sin-tunel». */
    pedirInternet?(puerta: string, url: string, opc: { relevo?: string; via?: ViaMalla }): Promise<RespuestaInternetMalla>;
    /** LAB1220D · ¿Esa neurona es de MI cuenta? null = no se pudo probar. Sin esto, «cuenta-sin-probar». */
    mismaCuenta?(neurona: string): Promise<boolean | null>;
}

const RE_NOMBRE = /^[^\s/]{1,64}$/;
const RE_HUELLA = /^[0-9a-f]{64}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS: readonly TipoOrdenMalla[] = ["prueba-mensaje", "prueba-archivo", "prueba-llamada", "prueba-internet"];
/** LAB1220D · Carriles de un túnel de puerta: el relé del servidor y la cuenta no llevan túneles. */
const VIAS_INTERNET: readonly ViaMalla[] = ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware"];
const esNeurona = (x: unknown): x is string => typeof x === "string" && (RE_HUELLA.test(x) || RE_UUID.test(x));

/** LAB1220D · Validación estricta de `prueba-internet` (forma ya comprobada: v, tipo). */
function leerOrdenInternet(o: Record<string, unknown>): OrdenInternet | null {
    if (typeof o.id !== "string" || !RE_NOMBRE.test(o.id)) return null;
    if (typeof o.origen !== "string" || !RE_NOMBRE.test(o.origen)) return null;
    if (typeof o.caduca_ms !== "number" || !Number.isFinite(o.caduca_ms)) return null;
    if (!esNeurona(o.puerta)) return null;
    const puerta = o.puerta.toLowerCase();
    if (o.destino !== undefined && (typeof o.destino !== "string" || o.destino.toLowerCase() !== puerta)) return null;
    if (o.relevo !== undefined && (!esNeurona(o.relevo) || o.relevo.toLowerCase() === puerta)) return null;
    if (o.via !== undefined && !(VIAS_INTERNET as readonly unknown[]).includes(o.via)) return null;
    if (o.url !== undefined && o.bytes !== undefined) return null; // las dos a la vez: ambiguo
    let recurso = RECURSO_PRUEBA_DEFECTO;
    if (o.url !== undefined) {
        const r = recursoPorUrl(o.url);
        if (!r) return null; // fuera de la lista cerrada
        recurso = r;
    }
    if (o.bytes !== undefined) {
        if (typeof o.bytes !== "number" || !Number.isInteger(o.bytes) || o.bytes < 1 || o.bytes > BYTES_MAX_PRUEBA_INTERNET) return null;
        const r = recursoPorBytes(o.bytes);
        if (!r) return null;
        recurso = r;
    }
    return {
        v: 1, tipo: "prueba-internet", id: o.id, origen: o.origen, destino: puerta, caduca_ms: o.caduca_ms, puerta,
        ...(o.via ? { via: o.via as ViaMalla } : {}),
        ...(typeof o.relevo === "string" ? { relevo: o.relevo.toLowerCase() } : {}),
        url: urlDeRecurso(recurso),
        ...(recurso.bytes !== null ? { bytes: recurso.bytes } : {}),
    };
}

export function esViaMalla(x: unknown): x is ViaMalla {
    return typeof x === "string" && (VIAS as readonly string[]).includes(x);
}

/** Valida una orden de la malla (misma forma estricta que prueba-control). No comprueba caducidad: eso es del actor. */
export function leerOrdenMalla(x: unknown): OrdenMalla | null {
    if (!x || typeof x !== "object") return null;
    const o = x as Record<string, unknown>;
    if (o.v !== 1 || typeof o.tipo !== "string" || !TIPOS.includes(o.tipo as TipoOrdenMalla)) return null;
    if (o.tipo === "prueba-internet") return leerOrdenInternet(o); // LAB1220D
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

/** LAB1220D · Tope de una petición de prueba por la puerta (abrir túnel, TLS y descarga). */
export const TOPE_INTERNET_MS = 60_000;

/** LAB1220D · La prueba de internet: cuenta probada, ruta y carril comprobados, tamaño y estado HTTP comprobados. */
async function ejecutarInternet(o: OrdenInternet, m: MundoMalla, topeMs: number): Promise<ResultadoMalla> {
    const base = { durS: 0, puerta: o.puerta, relevo: o.relevo ?? null };
    // Solo entre neuronas de la MISMA cuenta: puerta y relevo, probado; lo que no se puede probar no se usa.
    for (const [n, quien] of [[o.puerta, "puerta"], ...(o.relevo ? [[o.relevo, "relevo"]] : [])] as Array<[string, string]>) {
        const c = m.mismaCuenta ? await m.mismaCuenta(n) : null;
        if (c === false) return { ...base, ok: false, motivo: `${quien}-otra-cuenta` };
        if (c !== true) return { ...base, ok: false, motivo: "cuenta-sin-probar" };
    }
    if (!m.pedirInternet) return { ...base, ok: false, motivo: "puerta-sin-tunel" };
    const r = await conTope(m.pedirInternet(o.puerta, o.url, { ...(o.relevo ? { relevo: o.relevo } : {}), ...(o.via ? { via: o.via } : {}) }), topeMs, null);
    if (r === null) return { ...base, ok: false, motivo: "tiempo-agotado", durS: topeMs / 1000 };
    const medido = {
        ...base,
        ...(r.via ? { via: r.via } : {}),
        ...(typeof r.msTotal === "number" ? { ms: r.msTotal, durS: r.msTotal / 1000 } : {}),
        ...(typeof r.msPrimerByte === "number" ? { msPrimerByte: r.msPrimerByte } : {}),
        ...(typeof r.bytes === "number" ? { bytes: r.bytes } : {}),
        ...(typeof r.bytes === "number" && typeof r.msTotal === "number" && r.msTotal > 0 ? { kbps: Math.round((r.bytes * 8) / r.msTotal) } : {}),
    };
    if (!r.ok) {
        const crudo = r.motivo ?? "fallo";
        return { ...medido, ok: false, motivo: motivoDePuerta(crudo), detalle: crudo.replace(/[^A-Za-z0-9-]/g, "").slice(0, 40) || "fallo" };
    }
    const fallo = (motivo: string): ResultadoMalla => ({ ...medido, ok: false, motivo });
    if (typeof r.estadoHttp === "number" && r.estadoHttp !== 200) return fallo(`http-${r.estadoHttp}`);
    if (!r.ruta || r.ruta.puerta !== o.puerta || (r.ruta.relevo ?? null) !== (o.relevo ?? null)) return fallo("ruta-distinta");
    if (o.via && o.via !== "auto" && r.via !== o.via) return fallo("carril-distinto");
    if (typeof r.bytes !== "number") return fallo("bytes-sin-medir");
    if (typeof o.bytes === "number" && r.bytes !== o.bytes) return fallo("bytes-distintos");
    return { ...medido, ok: true, motivo: "ok" };
}

/** Ejecuta la orden con el transporte inyectado. Si el carril pedido no existe, falla sin probar otro. */
export async function ejecutarOrdenMalla(o: OrdenMalla, m: MundoMalla, opc: { topeLlamadaExtraMs?: number; topeInternetMs?: number } = {}): Promise<ResultadoMalla> {
    if (o.via && !m.carrilDisponible(o.via)) return { ok: false, motivo: "carril-no-disponible", durS: 0, via: o.via };
    if (o.tipo === "prueba-internet") return ejecutarInternet(o, m, opc.topeInternetMs ?? TOPE_INTERNET_MS); // LAB1220D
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
        // LAB1220D · lo que no se midió se dice «sin-medir», nunca un 0 inventado.
        const v = (x: number | undefined): string => (typeof x === "number" ? String(Math.round(x)) : "sin-medir");
        datos.push(`kbps=${v(r.kbps)}`, `ms=${v(r.ms)}`, `ms_primer_byte=${v(r.msPrimerByte)}`, `bytes=${v(r.bytes)}`, `puerta=${o.puerta.slice(0, 8)}`, `relevo=${o.relevo ? o.relevo.slice(0, 8) : "ninguno"}`);
        if (!r.ok && r.detalle) datos.push(`detalle=${r.detalle}`);
    }
    return `prueba-fin id=${o.id} resultado=${estado} motivo=${r.motivo} destino=${d8} dur=${dur}${datos.length ? ` ${datos.join(" ")}` : ""}`;
}