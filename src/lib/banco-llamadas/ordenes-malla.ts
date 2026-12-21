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

// LAB1220B: «sin-medir» es lo que se escribe cuando el aparato que recibe no midió la huella; nunca cuenta como igual.
import { HUELLA_SIN_MEDIR, type AcuseArchivoDestino } from "@/lib/malla/huella-archivo";
export { HUELLA_SIN_MEDIR };

export const VIAS = ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta", "rele"] as const;
export type ViaMalla = (typeof VIAS)[number];

export type TipoOrdenMalla = "prueba-mensaje" | "prueba-archivo" | "prueba-llamada";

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
export type OrdenMalla = OrdenMensaje | OrdenArchivo | OrdenLlamada;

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
    /** LAB1220B: medido en el destino: ms del primer trozo al último, vía por la que llegó y si pasó por un relevo. */
    msDestino?: number;
    viaDestino?: string;
    relevo?: boolean | null;
    medio?: MedioLlamadaMalla;
    audio?: boolean;
    video?: boolean;
    reanudacionMs?: number;
}

/** Lo que devuelve el envío de un archivo de prueba. `huellaDestino` es la que DEVOLVIÓ el destino o «sin-medir». */
export interface ResultadoArchivoMundo {
    ok: boolean;
    huellaOrigen: string;
    huellaDestino: string;
    via: string;
    kbps: number;
    motivo?: string;
    msDestino?: number;
    viaDestino?: string;
    relevo?: boolean | null;
}

/** LAB1220B: el acuse del destino tal como lo deja el motor de archivos (`null` = no medido). */
export type AcuseDestinoMalla = AcuseArchivoDestino;

/**
 * LAB1220B: el resultado de una prueba de archivo a partir de lo que dijo el destino. La huella de destino es SIEMPRE la
 * que él devolvió; si no la devolvió (aparato anterior, sin «ok», tope agotado), el resultado no es verde y la huella
 * queda «sin-medir». Los kbps salen de los bytes y ms medidos en el destino; sin ellos, 0. Puro.
 */
export function resultadoArchivoDesdeAcuse(e: {
    enviado: boolean;
    motivo?: string;
    huellaOrigen: string;
    via: string;
    fase: string;
    acuse: AcuseDestinoMalla;
}): ResultadoArchivoMundo {
    const base = { huellaOrigen: e.huellaOrigen, via: e.via };
    if (!e.enviado) return { ...base, ok: false, huellaDestino: HUELLA_SIN_MEDIR, kbps: 0, motivo: e.motivo ?? "fallo" };
    if (e.fase !== "completada") {
        const motivo = e.fase === "tiempo-agotado" ? "sin-acuse-tiempo-agotado" : e.motivo ?? e.fase;
        return { ...base, ok: false, huellaDestino: HUELLA_SIN_MEDIR, kbps: 0, motivo };
    }
    const a = e.acuse;
    const medidas = {
        ...(typeof a.msTrozos === "number" ? { msDestino: a.msTrozos } : {}),
        ...(a.via ? { viaDestino: a.via } : {}),
        relevo: a.relevo,
    };
    const kbps = typeof a.bytes === "number" && typeof a.msTrozos === "number" && a.msTrozos > 0 ? Math.round((a.bytes * 8) / a.msTrozos) : 0;
    if (!a.huella || !RE_HUELLA.test(a.huella)) return { ...base, ...medidas, ok: false, huellaDestino: HUELLA_SIN_MEDIR, kbps, motivo: "sin-huella-destino" };
    return { ...base, ...medidas, ok: true, huellaDestino: a.huella, kbps };
}

/** La costura: toda la E/S real (malla, archivos, llamadas) entra por aquí. */
export interface MundoMalla {
    carrilDisponible(via: ViaMalla): boolean;
    enviarMensaje(destino: string): Promise<{ ok: boolean; acuse: boolean; via: string; ms: number; motivo?: string }>;
    enviarArchivo(destino: string, bytes: number): Promise<ResultadoArchivoMundo>;
    hacerLlamada(destino: string, duracionMs: number): Promise<{ ok: boolean; medio: MedioLlamadaMalla; audio: boolean; video: boolean; reanudacionMs: number; motivo?: string }>;
}

const RE_NOMBRE = /^[^\s/]{1,64}$/;
const RE_HUELLA = /^[0-9a-f]{64}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIPOS: readonly TipoOrdenMalla[] = ["prueba-mensaje", "prueba-archivo", "prueba-llamada"];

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
        // LAB1220B: solo dos huellas MEDIDAS e iguales son verde; «sin-medir» (o vacía) nunca cuenta como igual.
        const medidaOrigen = RE_HUELLA.test(r.huellaOrigen);
        const medidaDestino = RE_HUELLA.test(r.huellaDestino);
        const ok = r.ok && medidaOrigen && medidaDestino && r.huellaOrigen === r.huellaDestino;
        const motivo = !r.ok ? r.motivo ?? "fallo" : ok ? "ok" : !medidaDestino ? "sin-huella-destino" : !medidaOrigen ? "sin-huella-origen" : "huella-distinta";
        const durS = r.kbps > 0 ? (bytes * 8) / (r.kbps * 1000) : 0;
        return {
            ok,
            motivo,
            durS,
            via: r.via,
            huellaOrigen: r.huellaOrigen,
            huellaDestino: r.huellaDestino || HUELLA_SIN_MEDIR,
            kbps: r.kbps,
            ...(typeof r.msDestino === "number" ? { msDestino: r.msDestino } : {}),
            ...(r.viaDestino ? { viaDestino: r.viaDestino } : {}),
            ...(r.relevo !== undefined ? { relevo: r.relevo } : {}),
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
        datos.push(`huella-destino=${r.huellaDestino || HUELLA_SIN_MEDIR}`);
        datos.push(`ms-destino=${typeof r.msDestino === "number" ? r.msDestino : HUELLA_SIN_MEDIR}`);
        if (r.viaDestino) datos.push(`via-destino=${r.viaDestino}`);
        if (r.relevo === true || r.relevo === false) datos.push(`relevo=${r.relevo ? "si" : "no"}`);
        if (typeof r.kbps === "number") datos.push(`kbps=${r.kbps}`);
    }
    if (o.tipo === "prueba-llamada") {
        if (r.medio) datos.push(`medio=${r.medio}`);
        datos.push(`audio=${r.audio ? "si" : "no"}`, `video=${r.video ? "si" : "no"}`);
        if (typeof r.reanudacionMs === "number") datos.push(`reanudacion_ms=${r.reanudacionMs}`);
    }
    return `prueba-fin id=${o.id} resultado=${estado} motivo=${r.motivo} destino=${d8} dur=${dur}${datos.length ? ` ${datos.join(" ")}` : ""}`;
}