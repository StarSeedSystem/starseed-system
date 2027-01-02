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

import { VIAS_PRUEBA, type PlanPrueba, type ViaPrueba, type VetoPrueba } from "@/lib/mensajeria/medios/plan-prueba";
import type { TramoVia } from "@/lib/mensajeria/medios/tipos";
// LAB1220B: «sin-medir» es lo que se escribe cuando el aparato que recibe no midió la huella; nunca cuenta como igual.
import { HUELLA_SIN_MEDIR, type AcuseArchivoDestino } from "@/lib/malla/huella-archivo";
export { HUELLA_SIN_MEDIR };
import {
    BYTES_MAX_PRUEBA_INTERNET,
    RECURSO_PRUEBA_DEFECTO,
    carrilDeVia as carrilPuertaDeVia,
    carrilDeViaMedida,
    motivoDePuerta,
    recursoPorBytes,
    recursoPorUrl,
    urlDeRecurso,
} from "@/lib/malla/puerta/prueba-internet"; // LAB1220D (puro, sin node:*)
import { TECHO_RELEVOS } from "@/lib/malla/relevo/sobre"; // LAB1220C (puro, sin node:*): el mismo techo que el motor
// LAB1220E: el bloque del testigo (puro, sin node:*).
import { BLOQUE_TESTIGO_SIN_MEDIR, lineaTestigo, type BloqueTestigo } from "@/lib/malla/testigo-trozos";
export type { BloqueTestigo };
// PSP1224A (puro): lecturas, descarga por varias neuronas y VPN.
import { ejecutarDentro, esTipoDentro, leerOrdenDentro, topeDentroMs, type MundoDentro, type OrdenDentro, type TipoOrdenDentro } from "./ordenes-dentro";

export const VIAS = VIAS_PRUEBA;
export type ViaMalla = ViaPrueba;
export type { PlanPrueba, TramoVia };


export type TipoOrdenMalla = "prueba-mensaje" | "prueba-archivo" | "prueba-llamada" | "prueba-internet" | "prueba-estacion" | TipoOrdenDentro;

interface BaseMalla {
    v: 1;
    tipo: TipoOrdenMalla;
    id: string;
    origen: string;
    destino: string;
    caduca_ms: number;
    via?: ViaMalla;
    /** LAB1220A · solo con via «rele»: neurona de la cuenta que debe hacer de relevo (uuid o sus 8 primeros hex). */
    relevo?: string;
    /** LAB1220C · solo con via «rele»: cadena de relevos en orden (más de uno; el primero también va en `relevo`). */
    relevos?: string[];
    /** LAB1220A · solo con via «rele»: caminos que la orden no deja usar (hoy, el directo). */
    vetar?: VetoPrueba[];
    /**
     * LAB1220E · modo testigo: los relevos, los carriles, la puerta y el destino anotan solo tamaño y huella de cada trozo
     * sellado de ESTA orden (nunca contenido) y el resultado lleva el bloque `testigo`. Solo `true`.
     */
    testigo?: true;
    /** PSP1224A · neurona de la cuenta (uuid) que ejecuta la orden. Sin él, la app que la recoge (la de la Mac). */
    desde?: string;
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
    /**
     * GRP1222A · llamada de GRUPO: las otras neuronas de la cuenta que entran con `destino` (1..MAX_GRUPO_ORDEN−1, sin
     * repetir y sin el destino). Sin esto, la llamada es 1 a 1.
     */
    grupo?: string[];
}
/**
 * EST1222A · estación EN VIVO de prueba: esta neurona emite una estación privada y `destino` (y `grupo`) la sintonizan
 * por el control entre neuronas. Sin carril, relevo ni testigo: la estación usa a la vez todos los canales que tenga.
 */
export interface OrdenEstacion extends BaseMalla {
    tipo: "prueba-estacion";
    duracion_ms?: number;
    grupo?: string[];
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
export type OrdenMalla = OrdenMensaje | OrdenArchivo | OrdenLlamada | OrdenInternet | OrdenEstacion | OrdenDentro;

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
    relevoDestino?: boolean | null;
    medio?: MedioLlamadaMalla;
    /** PSP1224A · ¿llegó sonido e imagen a TODOS los lados medidos? `null`: no se pudo medir. */
    audio?: boolean | null;
    video?: boolean | null;
    /** PSP1224A · llamada 1 a 1: lo que recibió cada lado. */
    recepcion?: RecepcionLlamada;
    /** PSP1224A · datos ya escritos para la línea final (lectura, descarga y VPN). */
    datos?: string[];
    reanudacionMs?: number;
    /** LAB1220D · prueba-internet: ms hasta el primer byte, bytes recibidos, puerta y relevo pedidos, motivo crudo. */
    msPrimerByte?: number;
    bytes?: number;
    puerta?: string;
    detalle?: string;
    /** LAB1220A · neurona que hizo de relevo (uuid) y tramos de la ruta con lo que se sabe de cada uno.
     *  LAB1220D · en prueba-internet, el relevo pedido de la cadena (null = directa). Mismo tipo: id de neurona en minúsculas. */
    relevo?: string | null;
    tramos?: TramoVia[];
    /** LAB1220E · lo que comprobaron los testigos de la orden (solo si la orden lo pidió). */
    testigo?: BloqueTestigo;
    /** GRP1222A · llamada de grupo: neuronas pedidas, las que llegaron a estar dentro a la vez y las que no entraron. */
    esperados?: number;
    presentes?: number;
    faltan?: string[];
    /** EST1222A · estación: canales abiertos por tipo en las neuronas («internet:2,local:0,rele:0») y oyentes que vio el anfitrión. */
    canales?: string;
    oyentes?: number | null;
}

/** PSP1224A · sonido e imagen que llegaron a esta neurona y a la otra durante la llamada (`null`: sin medir). */
export interface RecepcionLlamada {
    aqui: { audio: boolean | null; video: boolean | null; envio?: string };
    alli: { audio: boolean | null; video: boolean | null; envio?: string };
}

/** GRP1222A · máximo de neuronas en una orden de grupo además de quien llama (la malla sin servidor admite 6 aparatos). */
export const MAX_GRUPO_ORDEN = 5;

/** GRP1222A · lo que devuelve una llamada de grupo de prueba. `presentes` = el máximo que estuvo dentro a la vez. */
export interface ResultadoGrupoMundo {
    ok: boolean;
    medio: MedioLlamadaMalla;
    audio: boolean | null;
    video: boolean | null;
    reanudacionMs: number;
    presentes: number;
    /** Neuronas pedidas que no llegaron a entrar (ids en minúsculas). */
    faltan: string[];
    motivo?: string;
}

/** LAB1220A · respuesta de `carrilDisponible`: un booleano (compatibilidad) o el motivo de que no esté. */
export type DisponibilidadMalla = boolean | { ok: boolean; motivo?: string; detalle?: string };

/**
 * Lo que devuelve el envío de un archivo de prueba. `huellaDestino` es la que DEVOLVIÓ el destino o «sin-medir».
 * `relevo` (LAB1220A) es la neurona que hizo de relevo según el origen; `relevoDestino` (LAB1220B) es si el destino
 * dice que le llegó por un relevo (`null` = no lo midió).
 */
export interface ResultadoArchivoMundo {
    ok: boolean;
    huellaOrigen: string;
    huellaDestino: string;
    via: string;
    kbps: number;
    motivo?: string;
    msDestino?: number;
    viaDestino?: string;
    relevoDestino?: boolean | null;
    relevo?: string | null;
    tramos?: TramoVia[];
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
        relevoDestino: a.relevo,
    };
    const kbps = typeof a.bytes === "number" && typeof a.msTrozos === "number" && a.msTrozos > 0 ? Math.round((a.bytes * 8) / a.msTrozos) : 0;
    if (!a.huella || !RE_HUELLA.test(a.huella)) return { ...base, ...medidas, ok: false, huellaDestino: HUELLA_SIN_MEDIR, kbps, motivo: "sin-huella-destino" };
    return { ...base, ...medidas, ok: true, huellaDestino: a.huella, kbps };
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
export interface MundoMalla extends MundoDentro {
    /** LAB1220A · ¿Hay ahora un enlace vivo de ESE carril con ESE destino? (o, con «rele», ¿el relevo pedido alcanza al destino?) */
    carrilDisponible(via: ViaMalla, destino: string, plan: PlanPrueba): DisponibilidadMalla | Promise<DisponibilidadMalla>;
    /** LAB1220A · el plan de la orden viaja hasta el transporte: solo para ese envío, sin tocar los ajustes de nadie. */
    enviarMensaje(destino: string, plan: PlanPrueba): Promise<{ ok: boolean; acuse: boolean; via: string; ms: number; motivo?: string; relevo?: string | null; tramos?: TramoVia[] }>;
    enviarArchivo(destino: string, bytes: number, plan: PlanPrueba): Promise<ResultadoArchivoMundo>;
    hacerLlamada(destino: string, duracionMs: number): Promise<{ ok: boolean; medio: MedioLlamadaMalla; audio: boolean | null; video: boolean | null; reanudacionMs: number; motivo?: string; recepcion?: RecepcionLlamada }>;
    /** GRP1222A · llamada de grupo con todas esas neuronas a la vez. Sin esto, «grupo-sin-soporte». */
    hacerLlamadaGrupo?(destinos: string[], duracionMs: number, plan: PlanPrueba): Promise<ResultadoGrupoMundo>;
    /** EST1222A · estación en vivo de prueba con esas neuronas como oyentes. Sin esto, «estacion-sin-soporte». */
    hacerEstacion?(destinos: string[], duracionMs: number): Promise<{ ok: boolean; motivo?: string; oyeron: number; oyentes: number | null; canales: string; faltan: string[] }>;
    /** LAB1220A · reloj para la caducidad de la orden. Sin él (mundos de prueba antiguos) no se comprueba aquí. */
    ahora?(): number;
    /** LAB1220A · ¿Esta neurona es de MI cuenta? Destino y relevo deben serlo. Sin él no se comprueba aquí. */
    esDeMiCuenta?(neurona: string): Promise<boolean>;
    /** LAB1220D · Pide `url` (de la lista cerrada) por la puerta. Sin esto, «puerta-sin-tunel». */
    pedirInternet?(puerta: string, url: string, opc: { relevo?: string; via?: ViaMalla }): Promise<RespuestaInternetMalla>;
    /** LAB1220D · ¿Esa neurona es de MI cuenta? null = no se pudo probar. Sin esto, «cuenta-sin-probar». */
    mismaCuenta?(neurona: string): Promise<boolean | null>;
    /**
     * LAB1220E · Enciende los testigos para ESTA orden (con su id, caducidad corta y solo en neuronas de la cuenta). Se
     * llama después de comprobar caducidad, cuenta y carril, justo antes de enviar. Sin esto, el bloque queda «sin medir».
     */
    armarTestigo?(o: { orden: string; hastaMs: number; privada: boolean; destino: string; relevo?: string }): boolean | Promise<boolean>;
    /** LAB1220E · Lo que vieron los testigos de esa orden, ya comprobado (`comprobarTestigos`). null = sin datos. */
    informeTestigo?(orden: string, ctx: { huellaArchivoIgual: boolean | null }): Promise<BloqueTestigo | null>;
}

const RE_NOMBRE = /^[^\s/]{1,64}$/;
const RE_HUELLA = /^[0-9a-f]{64}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_PREFIJO = /^[0-9a-f]{8}$/i;
const TIPOS: readonly TipoOrdenMalla[] = ["prueba-mensaje", "prueba-archivo", "prueba-llamada", "prueba-internet", "prueba-estacion", "prueba-lectura", "prueba-descarga", "prueba-vpn", "prueba-colgar"];
/** LAB1220D · Carriles de un túnel de puerta: el relé del servidor y la cuenta no llevan túneles. */
const VIAS_INTERNET: readonly ViaMalla[] = ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware"];
const esNeurona = (x: unknown): x is string => typeof x === "string" && (RE_HUELLA.test(x) || RE_UUID.test(x));
/** Integración A+D · un relevo se valida igual en todas las órdenes: uuid o sus 8 primeros hex (se guarda en minúsculas). */
const esRelevo = (x: unknown): x is string => typeof x === "string" && (RE_UUID.test(x) || RE_PREFIJO.test(x));
/** LAB1220C · relevos como mucho en la cadena de una orden: el techo del motor de relevo. */
export const MAX_RELEVOS_ORDEN = TECHO_RELEVOS;

/**
 * LAB1220C · valida `relevos` de una orden: 1..MAX_RELEVOS_ORDEN, cada uno uuid u 8 hex, sin repetir (tampoco un prefijo y
 * su uuid), ninguno el destino. Devuelve la cadena en minúsculas o null.
 */
function leerRelevos(x: unknown, destino: string): string[] | null {
    if (!Array.isArray(x) || x.length < 1 || x.length > MAX_RELEVOS_ORDEN || !x.every(esRelevo)) return null;
    const c = (x as string[]).map((r) => r.toLowerCase());
    for (let i = 0; i < c.length; i++) {
        if (destino.startsWith(c[i])) return null;
        for (let j = 0; j < c.length; j++) if (i !== j && c[j].startsWith(c[i])) return null;
    }
    return c;
}

/**
 * GRP1222A · valida `grupo` de una llamada: 1..MAX_GRUPO_ORDEN−1 neuronas (huella o uuid), sin repetir y sin el destino.
 * Devuelve la lista en minúsculas o null.
 */
function leerGrupo(x: unknown, destino: string): string[] | null {
    if (!Array.isArray(x) || x.length < 1 || x.length > MAX_GRUPO_ORDEN - 1 || !x.every(esNeurona)) return null;
    const g = (x as string[]).map((n) => n.toLowerCase());
    if (new Set([destino, ...g]).size !== g.length + 1) return null;
    return g;
}

/** PSP1224A · `desde`: uuid distinto del destino (en minúsculas), "" si no viene o null si no vale. */
function leerDesde(x: unknown, destino: string): string | null {
    if (x === undefined) return "";
    if (typeof x !== "string" || !RE_UUID.test(x) || x.toLowerCase() === destino) return null;
    return x.toLowerCase();
}

/** LAB1221 · los únicos campos de una `prueba-internet`. `vetar` no está: el túnel no sabe vetar el directo (no se finge). */
const CAMPOS_INTERNET = new Set(["v", "tipo", "id", "origen", "destino", "caduca_ms", "puerta", "relevo", "via", "url", "bytes", "desde"]);

/** LAB1220D · Validación estricta de `prueba-internet` (forma ya comprobada: v, tipo). Un campo desconocido la rechaza. */
function leerOrdenInternet(o: Record<string, unknown>): OrdenInternet | null {
    if (Object.keys(o).some((k) => !CAMPOS_INTERNET.has(k))) return null;
    if (typeof o.id !== "string" || !RE_NOMBRE.test(o.id)) return null;
    if (typeof o.origen !== "string" || !RE_NOMBRE.test(o.origen)) return null;
    if (typeof o.caduca_ms !== "number" || !Number.isFinite(o.caduca_ms)) return null;
    if (!esNeurona(o.puerta)) return null;
    const puerta = o.puerta.toLowerCase();
    if (o.destino !== undefined && (typeof o.destino !== "string" || o.destino.toLowerCase() !== puerta)) return null;
    if (o.relevo !== undefined && (!esRelevo(o.relevo) || puerta.startsWith(o.relevo.toLowerCase()))) return null;
    if (o.via !== undefined && !(VIAS_INTERNET as readonly unknown[]).includes(o.via)) return null;
    if (o.url !== undefined && o.bytes !== undefined) return null; // las dos a la vez: ambiguo
    if (o.testigo !== undefined && o.testigo !== true) return null; // LAB1220E
    const desde = leerDesde(o.desde, puerta);
    if (desde === null) return null;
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
        ...(o.testigo === true ? { testigo: true as const } : {}),
        ...(desde ? { desde } : {}),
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
    if (esTipoDentro(o.tipo)) return leerOrdenDentro(o); // PSP1224A
    if (typeof o.id !== "string" || !RE_NOMBRE.test(o.id)) return null;
    if (typeof o.origen !== "string" || !RE_NOMBRE.test(o.origen)) return null;
    if (typeof o.destino !== "string" || !(RE_HUELLA.test(o.destino) || RE_UUID.test(o.destino))) return null;
    if (typeof o.caduca_ms !== "number" || !Number.isFinite(o.caduca_ms)) return null;
    if (o.via !== undefined && !esViaMalla(o.via)) return null;
    // LAB1220A · relevo y vetar: solo con via «rele», estrictos (un campo raro rechaza la orden entera).
    // LAB1220C · `relevos` (cadena) igual de estricto; con `relevo` a la vez es ambiguo y se rechaza.
    if ((o.relevo !== undefined || o.relevos !== undefined || o.vetar !== undefined) && o.via !== "rele") return null;
    if (o.relevo !== undefined && !esRelevo(o.relevo)) return null;
    if (o.relevo !== undefined && o.relevos !== undefined) return null;
    const relevos = o.relevos === undefined ? null : leerRelevos(o.relevos, o.destino.toLowerCase());
    if (o.relevos !== undefined && !relevos) return null;
    if (o.testigo !== undefined && o.testigo !== true) return null; // LAB1220E: solo `true`
    if (o.vetar !== undefined) {
        const v = o.vetar;
        if (!Array.isArray(v) || v.length < 1 || v.length > 1 || !v.every((x) => x === "directo")) return null;
    }
    const desde = leerDesde(o.desde, o.destino.toLowerCase());
    if (desde === null || (Array.isArray(o.grupo) && desde && o.grupo.some((g) => String(g).toLowerCase() === desde))) return null;
    const base = {
        v: 1 as const,
        tipo: o.tipo as Exclude<TipoOrdenMalla, TipoOrdenDentro>,
        id: o.id,
        origen: o.origen,
        destino: o.destino.toLowerCase(),
        caduca_ms: o.caduca_ms,
        ...(o.via ? { via: o.via } : {}),
        ...(typeof o.relevo === "string" ? { relevo: o.relevo.toLowerCase() } : {}),
        ...(relevos ? { relevo: relevos[0], ...(relevos.length > 1 ? { relevos } : {}) } : {}),
        ...(Array.isArray(o.vetar) ? { vetar: ["directo" as const] } : {}),
        ...(o.testigo === true ? { testigo: true as const } : {}),
        ...(desde ? { desde } : {}),
    };
    if (base.tipo === "prueba-archivo") {
        const bytes = o.bytes === undefined ? BYTES_DEFECTO : o.bytes;
        if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes < 1 || bytes > BYTES_MAX) return null;
        return { ...base, tipo: "prueba-archivo", bytes };
    }
    if (o.grupo !== undefined && base.tipo !== "prueba-llamada" && base.tipo !== "prueba-estacion") return null; // GRP1222A
    if (base.tipo === "prueba-estacion") {
        // EST1222A · sin carril, relevo ni testigo; duración 10 s..15 min; oyentes extra como en el grupo.
        if (o.via !== undefined || base.testigo) return null;
        const dur = o.duracion_ms;
        if (dur !== undefined && (typeof dur !== "number" || !Number.isInteger(dur) || dur < 10_000 || dur > 900_000)) return null;
        const grupo = o.grupo === undefined ? null : leerGrupo(o.grupo, base.destino);
        if (o.grupo !== undefined && !grupo) return null;
        return { ...base, tipo: "prueba-estacion", ...(typeof dur === "number" ? { duracion_ms: dur } : {}), ...(grupo ? { grupo } : {}) };
    }
    if (base.tipo === "prueba-llamada") {
        const dur = o.duracion_ms;
        if (dur !== undefined && (typeof dur !== "number" || !Number.isInteger(dur) || dur < 1000 || dur > 900_000)) return null;
        let grupo: string[] | null = null;
        if (o.grupo !== undefined) {
            // GRP1222A · la llamada de grupo de la malla va por enlaces directos con cada uno: sin relevo ni testigo.
            if (base.via === "rele" || base.testigo) return null;
            grupo = leerGrupo(o.grupo, base.destino);
            if (!grupo) return null;
        }
        return { ...base, tipo: "prueba-llamada", ...(typeof dur === "number" ? { duracion_ms: dur } : {}), ...(grupo ? { grupo } : {}) };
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

/** `esTipoDentro` sobre la orden entera, para que el tipo quede acotado. */
const esOrdenDentro = (o: OrdenMalla): o is OrdenDentro => esTipoDentro(o.tipo);

/** PSP1224A · lo máximo que puede tardar la orden en la neurona que la ejecuta (para dejar de preguntarle). */
export function topeOrdenMs(o: OrdenMalla): number {
    if (esOrdenDentro(o)) return topeDentroMs(o);
    if (o.tipo === "prueba-llamada" || o.tipo === "prueba-estacion") return (o.duracion_ms ?? 60_000) + TOPE_LLAMADA_EXTRA_MS + 30_000;
    if (o.tipo === "prueba-archivo") return Math.min(90_000 + Math.ceil((o.bytes ?? BYTES_DEFECTO) / 2), 20 * 60_000) + 30_000;
    return TOPE_INTERNET_MS + 30_000;
}

/** LAB1220D · Tope de una petición de prueba por la puerta (abrir túnel, TLS y descarga). */
export const TOPE_INTERNET_MS = 60_000;

/** LAB1220D · La prueba de internet: cuenta probada, ruta y carril comprobados, tamaño y estado HTTP comprobados. */
async function ejecutarInternet(o: OrdenInternet, m: MundoMalla, topeMs: number, antesDeEnviar?: () => Promise<void>): Promise<ResultadoMalla> {
    const base = { durS: 0, puerta: o.puerta, relevo: o.relevo ?? null };
    // Solo entre neuronas de la MISMA cuenta: puerta y relevo, probado; lo que no se puede probar no se usa.
    for (const [n, quien] of [[o.puerta, "puerta"], ...(o.relevo ? [[o.relevo, "relevo"]] : [])] as Array<[string, string]>) {
        const c = m.mismaCuenta ? await m.mismaCuenta(n) : null;
        if (c === false) return { ...base, ok: false, motivo: `${quien}-otra-cuenta` };
        if (c !== true) return { ...base, ok: false, motivo: "cuenta-sin-probar" };
    }
    if (!m.pedirInternet) return { ...base, ok: false, motivo: "puerta-sin-tunel" };
    await antesDeEnviar?.(); // LAB1220E: con la cuenta ya probada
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
    // LAB1221 · el carril se compara a la granularidad que se MIDE (la familia: Bluetooth, Wi-Fi P2P o red local; el modo
    // no lo distingue el túnel). Sin carril medido no hay verde con carril fijo: «carril-sin-medir».
    const pedido = carrilPuertaDeVia(o.via);
    if (pedido) {
        const medido = carrilDeViaMedida(r.via);
        if (!medido) return fallo("carril-sin-medir");
        if (medido !== pedido) return fallo("carril-distinto");
    }
    if (typeof r.bytes !== "number") return fallo("bytes-sin-medir");
    if (typeof o.bytes === "number" && r.bytes !== o.bytes) return fallo("bytes-distintos");
    return { ...medido, ok: true, motivo: "ok" };
}

/** LAB1220A · el plan de medios de UNA orden (vía, relevo, vetos y su caducidad). Puro. */
export function planDeOrden(o: OrdenMalla): PlanPrueba {
    return {
        via: o.via ?? "auto",
        ...(o.relevo && o.tipo !== "prueba-internet" ? { relevo: o.relevo } : {}),
        ...(o.relevos && o.relevos.length > 1 && o.tipo !== "prueba-internet" ? { relevos: [...o.relevos] } : {}),
        ...(o.vetar?.length ? { vetar: [...o.vetar] } : {}),
        hasta: o.caduca_ms,
    };
}

function disponible(d: DisponibilidadMalla): { ok: boolean; motivo?: string } {
    return typeof d === "boolean" ? { ok: d } : d;
}

function conRuta<T extends ResultadoMalla>(r: T, x: { relevo?: string | null; tramos?: TramoVia[] }): T {
    return { ...r, ...(x.relevo ? { relevo: x.relevo } : {}), ...(x.tramos?.length ? { tramos: x.tramos } : {}) };
}

/**
 * Ejecuta la orden con el transporte inyectado. Antes de mandar nada: caducidad, destino y relevo de MI cuenta y carril
 * vivo con ESE destino. Si el carril pedido no está, falla sin probar otro; el plan de la orden llega al transporte.
 */
export async function ejecutarOrdenMalla(o: OrdenMalla, m: MundoMalla, opc: { topeLlamadaExtraMs?: number; topeInternetMs?: number } = {}): Promise<ResultadoMalla> {
    if (!o.testigo) return ejecutarCarga(o, m, opc);
    // LAB1220E · el testigo se enciende solo si la orden pasó sus comprobaciones y justo antes de enviar.
    let armado = false;
    const r = await ejecutarCarga(o, m, {
        ...opc,
        antesDeEnviar: async () => {
            if (!m.armarTestigo) return;
            try {
                armado = (await m.armarTestigo({ orden: o.id, hastaMs: o.caduca_ms, privada: true, destino: o.destino, ...(o.relevo ? { relevo: o.relevo } : {}) })) === true;
            } catch {
                armado = false;
            }
        },
    });
    let b: BloqueTestigo | null = null;
    if (armado && m.informeTestigo) {
        const igual = typeof r.huellaOrigen === "string" && typeof r.huellaDestino === "string" ? RE_HUELLA.test(r.huellaOrigen) && r.huellaOrigen === r.huellaDestino : null;
        try {
            b = await m.informeTestigo(o.id, { huellaArchivoIgual: igual });
        } catch {
            b = null;
        }
    }
    const testigo = b ?? { ...BLOQUE_TESTIGO_SIN_MEDIR, motivo: armado ? "sin-informe" : "sin-testigo" };
    // Un testigo que demuestra un fallo (en claro, perdidos, relevo con clave…) tumba la orden; «sin medir» no la vuelve verde ni roja.
    if (r.ok && testigo.estado === "fallo") return { ...r, ok: false, motivo: `testigo-${testigo.motivo}`, testigo };
    return { ...r, testigo };
}

async function ejecutarCarga(o: OrdenMalla, m: MundoMalla, opc: { topeLlamadaExtraMs?: number; topeInternetMs?: number; antesDeEnviar?: () => Promise<void> }): Promise<ResultadoMalla> {
    const plan = planDeOrden(o);
    if (m.ahora && o.caduca_ms <= m.ahora()) return { ok: false, motivo: "orden-caducada", durS: 0, via: plan.via };
    const esMia = m.esDeMiCuenta?.bind(m);
    if (esMia) {
        // LAB1220C + LAB1221-R6 · cada relevo de la cadena (uuid u 8 hex) también debe ser de mi cuenta.
        const relevos = Array.from(new Set([...(o.relevo ? [o.relevo] : []), ...(o.tipo !== "prueba-internet" ? (o.relevos ?? []) : [])]));
        const grupo = o.tipo === "prueba-llamada" || o.tipo === "prueba-estacion" ? (o.grupo ?? []) : []; // GRP1222A: todo el grupo, de mi cuenta
        const propias = await Promise.all([esMia(o.destino), ...relevos.map((r) => esMia(r)), ...grupo.map((g) => esMia(g))]);
        if (!propias.every(Boolean)) return { ok: false, motivo: "otra-cuenta", durS: 0, via: plan.via };
    }
    if (esOrdenDentro(o)) {
        const r = await conTope(ejecutarDentro(o, m), topeDentroMs(o), null);
        return r ?? { ok: false, motivo: "tiempo-agotado", durS: topeDentroMs(o) / 1000 };
    }
    if (o.via) {
        // Integración A+D · en prueba-internet el carril es el del PRIMER salto: hacia la puerta si es directa, hacia el
        // relevo si va en cadena (el tramo relevo→puerta lo elige el relevo y lo comprueba la ruta medida). El plan va sin
        // «relevo»: aquí el relevo no es el del motor de relevo de LAB1220A sino el salto de la cadena del túnel.
        const d =
            o.tipo === "prueba-internet"
                ? disponible(await m.carrilDisponible(o.via, o.relevo ?? o.puerta, { via: o.via, hasta: o.caduca_ms }))
                : disponible(await m.carrilDisponible(o.via, o.destino, plan));
        if (!d.ok) return { ok: false, motivo: d.motivo ?? "carril-no-disponible", durS: 0, via: o.via, ...(o.tipo === "prueba-internet" ? { puerta: o.puerta, relevo: o.relevo ?? null } : {}) };
        // GRP1222A · en grupo, el carril pedido debe estar vivo con CADA neurona (la malla completa va por enlaces directos).
        if (o.tipo === "prueba-llamada" && o.grupo) {
            for (const g of o.grupo) {
                const dg = disponible(await m.carrilDisponible(o.via, g, plan));
                if (!dg.ok) return { ok: false, motivo: `${dg.motivo ?? "carril-no-disponible"}:${g.slice(0, 8)}`, durS: 0, via: o.via };
            }
        }
    }
    // LAB1220D · la prueba de internet comprueba la cuenta de la puerta y del relevo ella misma (y arma el testigo después).
    if (o.tipo === "prueba-internet") return ejecutarInternet(o, m, opc.topeInternetMs ?? TOPE_INTERNET_MS, opc.antesDeEnviar);
    await opc.antesDeEnviar?.(); // LAB1220E
    if (o.tipo === "prueba-mensaje") {
        const r = await m.enviarMensaje(o.destino, plan);
        const ok = r.ok && r.acuse;
        const motivo = r.ok ? (r.acuse ? "ok" : "sin-acuse") : r.motivo ?? "fallo";
        return conRuta({ ok, motivo, durS: r.ms / 1000, via: r.via, ms: r.ms }, r);
    }
    if (o.tipo === "prueba-archivo") {
        const bytes = o.bytes ?? BYTES_DEFECTO;
        const r = await m.enviarArchivo(o.destino, bytes, plan);
        // LAB1220B: solo dos huellas MEDIDAS e iguales son verde; «sin-medir» (o vacía) nunca cuenta como igual.
        const medidaOrigen = RE_HUELLA.test(r.huellaOrigen);
        const medidaDestino = RE_HUELLA.test(r.huellaDestino);
        const ok = r.ok && medidaOrigen && medidaDestino && r.huellaOrigen === r.huellaDestino;
        const motivo = !r.ok ? r.motivo ?? "fallo" : ok ? "ok" : !medidaDestino ? "sin-huella-destino" : !medidaOrigen ? "sin-huella-origen" : "huella-distinta";
        const durS = r.kbps > 0 ? (bytes * 8) / (r.kbps * 1000) : 0;
        return conRuta(
            {
                ok,
                motivo,
                durS,
                via: r.via,
                huellaOrigen: r.huellaOrigen,
                huellaDestino: r.huellaDestino || HUELLA_SIN_MEDIR,
                kbps: r.kbps,
                ...(typeof r.msDestino === "number" ? { msDestino: r.msDestino } : {}),
                ...(r.viaDestino ? { viaDestino: r.viaDestino } : {}),
                ...(r.relevoDestino !== undefined ? { relevoDestino: r.relevoDestino } : {}),
            },
            r,
        );
    }
    const durMs = o.duracion_ms ?? 60_000;
    if (o.tipo === "prueba-estacion") {
        // EST1222A · verde solo si todas las neuronas oyeron al anfitrión.
        const destinos = [o.destino, ...(o.grupo ?? [])];
        const base = { durS: durMs / 1000, esperados: destinos.length };
        if (!m.hacerEstacion) return { ok: false, motivo: "estacion-sin-soporte", ...base, presentes: 0, faltan: destinos };
        const e = await conTope(m.hacerEstacion(destinos, durMs), durMs + (opc.topeLlamadaExtraMs ?? TOPE_LLAMADA_EXTRA_MS), null);
        if (e === null) return { ok: false, motivo: "tiempo-agotado", ...base, presentes: 0, faltan: destinos };
        return { ok: e.ok && e.faltan.length === 0, motivo: e.ok && !e.faltan.length ? "ok" : e.motivo ?? `faltan-${e.faltan.length}`, ...base, presentes: e.oyeron, faltan: e.faltan, canales: e.canales, oyentes: e.oyentes };
    }
    if (o.grupo) {
        // GRP1222A · llamada de grupo: verde solo si TODAS las neuronas pedidas llegaron a estar dentro.
        const destinos = [o.destino, ...o.grupo];
        const base = { durS: durMs / 1000, esperados: destinos.length };
        if (!m.hacerLlamadaGrupo) return { ok: false, motivo: "grupo-sin-soporte", ...base, presentes: 0, faltan: destinos, audio: false, video: false, reanudacionMs: 0 };
        const g = await conTope(m.hacerLlamadaGrupo(destinos, durMs, plan), durMs + (opc.topeLlamadaExtraMs ?? TOPE_LLAMADA_EXTRA_MS), null);
        if (g === null) return { ok: false, motivo: "tiempo-agotado", ...base, presentes: 0, faltan: destinos, audio: false, video: false, reanudacionMs: 0 };
        const completo = g.ok && g.faltan.length === 0 && g.presentes >= destinos.length;
        const motivo = completo ? "ok" : !g.ok ? g.motivo ?? "fallo" : `faltan-${g.faltan.length || destinos.length - g.presentes}`;
        return { ok: completo, motivo, ...base, presentes: g.presentes, faltan: g.faltan, medio: g.medio, audio: g.audio, video: g.video, reanudacionMs: g.reanudacionMs };
    }
    const r = await conTope(m.hacerLlamada(o.destino, durMs), durMs + (opc.topeLlamadaExtraMs ?? TOPE_LLAMADA_EXTRA_MS), null);
    if (r === null) return { ok: false, motivo: "tiempo-agotado", durS: durMs / 1000, audio: false, video: false, reanudacionMs: 0 };
    // PSP0102D · contestada pero con el sonido MEDIDO y sin llegar no es una llamada buena (antes salía «ok» con audio=no).
    const muda = r.ok && !!r.recepcion && r.audio === false;
    return { ok: r.ok && !muda, motivo: muda ? "sin-sonido" : r.ok ? "ok" : r.motivo ?? "fallo", durS: durMs / 1000, medio: r.medio, audio: r.audio, video: r.video, reanudacionMs: r.reanudacionMs, ...(r.recepcion ? { recepcion: r.recepcion } : {}) };
}

/** Línea final del registro de enlaces, con los datos propios de cada orden. */
export function lineaFinMalla(o: OrdenMalla, r: ResultadoMalla): string {
    const estado = r.ok ? "ok" : "fallo";
    const d8 = o.destino.slice(0, 8);
    const dur = Math.max(0, Math.round(r.durS));
    const datos: string[] = o.desde ? [`desde=${o.desde.slice(0, 8)}`] : [];
    if (r.datos) datos.push(...r.datos);
    if (r.via) datos.push(`via=${r.via}`);
    // LAB1220A · relevo usado y carril de cada tramo; lo que dijo el relevo va marcado «~anunciado», lo que no se sabe «sin-medir».
    // (prueba-internet escribe su propio «relevo=» con la cadena pedida: no se repite aquí.)
    if (r.relevo && o.tipo !== "prueba-internet") datos.push(`relevo=${r.relevo.slice(0, 8)}`);
    if (r.tramos?.length && o.tipo !== "prueba-internet") {
        const carril = (t: TramoVia) => (t.fuente === "desconocido" || !t.carril ? "sin-medir" : t.fuente === "anunciado" ? `${t.carril}~anunciado` : t.carril);
        const limpio = (x: string) => x.replace(/[^A-Za-z0-9~-]/g, "").slice(0, 32) || "sin-medir";
        datos.push(`tramos=${r.tramos.map((t) => limpio(carril(t))).join(",")}`);
        datos.push(`ruta=${limpio(r.tramos[0].de.slice(0, 8))}${r.tramos.map((t) => `>${limpio(carril(t))}>${limpio(t.a.slice(0, 8))}`).join("")}`);
        // LAB1220C · cadena entera, de dónde sale cada tramo (lo «declarado» lo dijo el relevo y lo firmó el destino) y los
        // ms medidos de cada tramo; lo que no se midió, «sin-medir».
        if (r.tramos.length > 2) datos.push(`relevos=${r.tramos.slice(0, -1).map((t) => limpio(t.a.slice(0, 8))).join(",")}`);
        if (r.tramos.some((t) => t.fuente === "declarado")) datos.push(`fuentes=${r.tramos.map((t) => t.fuente).join(",")}`);
        if (r.tramos.some((t) => "ms" in t)) datos.push(`ms_tramos=${r.tramos.map((t) => (typeof t.ms === "number" ? String(Math.round(t.ms)) : HUELLA_SIN_MEDIR)).join(",")}`);
    }
    if (o.tipo === "prueba-mensaje" && typeof r.ms === "number") datos.push(`ms=${r.ms}`);
    if (o.tipo === "prueba-archivo") {
        // PSP1224A · antes que las huellas: el registro corta la línea a los 200 caracteres.
        const medidas = RE_HUELLA.test(r.huellaOrigen ?? "") && RE_HUELLA.test(r.huellaDestino ?? "");
        datos.push(`huella-igual=${medidas ? (r.huellaOrigen === r.huellaDestino ? "si" : "no") : HUELLA_SIN_MEDIR}`);
        if (r.huellaOrigen) datos.push(`huella-origen=${r.huellaOrigen}`);
        datos.push(`huella-destino=${r.huellaDestino || HUELLA_SIN_MEDIR}`);
        datos.push(`ms-destino=${typeof r.msDestino === "number" ? r.msDestino : HUELLA_SIN_MEDIR}`);
        if (r.viaDestino) datos.push(`via-destino=${r.viaDestino}`);
        if (r.relevoDestino === true || r.relevoDestino === false) datos.push(`relevo-destino=${r.relevoDestino ? "si" : "no"}`);
        if (typeof r.kbps === "number") datos.push(`kbps=${r.kbps}`);
    }
    if (o.tipo === "prueba-llamada") {
        if (r.medio) datos.push(`medio=${r.medio}`);
        const medido = (x: boolean | null | undefined) => (x === true ? "si" : x === false ? "no" : HUELLA_SIN_MEDIR);
        datos.push(`audio=${medido(r.audio)}`, `video=${medido(r.video)}`);
        if (r.recepcion) {
            const lado = (l: RecepcionLlamada["aqui"]) => `${medido(l.audio)},${medido(l.video)}`;
            datos.push(`aqui=${lado(r.recepcion.aqui)}`, `alli=${lado(r.recepcion.alli)}`);
            // PSP0102D · si a alguno no le llegó la imagen, qué dice cada uno de la que manda (el 2-1 solo se supo «no»).
            if (r.video !== true && (r.recepcion.aqui.envio || r.recepcion.alli.envio)) datos.push(`envio=${r.recepcion.aqui.envio ?? HUELLA_SIN_MEDIR}/${r.recepcion.alli.envio ?? HUELLA_SIN_MEDIR}`);
        }
        if (typeof r.reanudacionMs === "number") datos.push(`reanudacion_ms=${r.reanudacionMs}`);
        if (o.grupo) {
            // GRP1222A · cuántos estuvieron dentro a la vez y quién no entró (8 hex por neurona).
            datos.push(`grupo=${o.grupo.length + 2}`, `presentes=${r.presentes ?? 0}/${r.esperados ?? o.grupo.length + 1}`);
            if (r.faltan?.length) datos.push(`faltan=${r.faltan.map((f) => f.slice(0, 8)).join(",")}`);
        }
    }
    if (o.tipo === "prueba-estacion") {
        // EST1222A · cuántas oyeron al anfitrión, oyentes que vio y por qué canales (nunca el enlace: lleva la clave).
        datos.push(`oyeron=${r.presentes ?? 0}/${r.esperados ?? (o.grupo?.length ?? 0) + 1}`, `oyentes=${typeof r.oyentes === "number" ? r.oyentes : HUELLA_SIN_MEDIR}`, `canales=${r.canales ?? HUELLA_SIN_MEDIR}`);
        if (r.faltan?.length) datos.push(`faltan=${r.faltan.map((f) => f.slice(0, 8)).join(",")}`);
    }
    if (o.tipo === "prueba-internet") {
        // LAB1220D · lo que no se midió se dice «sin-medir», nunca un 0 inventado.
        const v = (x: number | undefined): string => (typeof x === "number" ? String(Math.round(x)) : "sin-medir");
        datos.push(`kbps=${v(r.kbps)}`, `ms=${v(r.ms)}`, `ms_primer_byte=${v(r.msPrimerByte)}`, `bytes=${v(r.bytes)}`, `puerta=${o.puerta.slice(0, 8)}`, `relevo=${o.relevo ? o.relevo.slice(0, 8) : "ninguno"}`);
        if (!r.ok && r.detalle) datos.push(`detalle=${r.detalle}`);
    }
    if (r.testigo) datos.push(lineaTestigo(r.testigo)); // LAB1220E
    return `prueba-fin id=${o.id} resultado=${estado} motivo=${r.motivo} destino=${d8} dur=${dur}${datos.length ? ` ${datos.join(" ")}` : ""}`;
}