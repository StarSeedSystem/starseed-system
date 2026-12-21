/**
 * LAB1220G · generador de la matriz de pruebas de la malla (laboratorio-pruebas-malla-1220.md §4).
 *
 * Desde la topología REAL que conoce una neurona (neuronas de la cuenta, enlaces vivos por pareja y carril, y lo que
 * anuncia la tabla de relevo) arma la lista de pruebas que hay que correr: cada pareja × carril vivo × relevo posible ×
 * carga (mensaje, archivo de 1 MB, llamada corta e internet si hay puerta). Deduplica, ordena por prioridad (lo nunca
 * probado y lo que falló antes, primero) y respeta topes (órdenes por tanda, bytes totales y frecuencia por prueba).
 *
 * PURO: sin `node:*`, sin red, sin disco ni reloj propio. La topología la reúne `topologia-pruebas.ts` (lo real) o una
 * prueba; aquí solo se decide.
 *
 * Honestidad:
 *   · Solo neuronas de la MISMA cuenta. Otras cuentas o nodos públicos exigirían un registro de consentimiento del dueño
 *     que hoy no existe en el código: no se generan y se dice.
 *   · La llamada del banco no fuerza carril ni relevo (`hacerLlamada` no recibe plan): va siempre por ruta libre, una por
 *     pareja, en vez de fingir que se probó un carril.
 *   · La orden universal aún no lleva internet (`no-soportado-aun:carga-internet`): la entrada existe para que se vea y
 *     el ejecutor no la lanza; la Mac la corre como `prueba-internet` del banco (`pruebas_malla.py matriz`).
 */

import { aOrdenMalla, leerOrdenUniversal, type CriteriosUniversal, type OrdenUniversal } from "./orden-universal";

/** Carriles que se pueden pedir a una orden: los cinco directos, la red local y el canal de la cuenta. */
export type CarrilPrueba = "lan-tcp" | "ble-gatt" | "ble-l2cap" | "wifi-direct" | "wifi-aware" | "cuenta";
export const CARRILES_PRUEBA: readonly CarrilPrueba[] = ["lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta"];
export type CargaMatriz = "mensaje" | "archivo" | "llamada" | "internet";
export const CARGAS_MATRIZ: readonly CargaMatriz[] = ["mensaje", "archivo", "llamada", "internet"];

export const BYTES_ARCHIVO_MATRIZ = 1_048_576;
/** Llamada corta: 10 s de conversación (más el tope de marcar y colgar del banco). */
export const DURACION_LLAMADA_MATRIZ_S = 10;
/** Vida de una orden generada (la universal admite hasta 2 h; con 20 min sobra para una tanda de una en una). */
export const VIDA_ORDEN_MATRIZ_MS = 20 * 60_000;

export interface NeuronaTopologia {
    /** Id de neurona (UUID). */
    id: string;
    nombre: string;
    /** ¿Es de la MISMA cuenta que esta neurona? */
    propia: boolean;
    /** ¿Ofrece puerta a internet a la cuenta ahora mismo? */
    puerta?: boolean;
}

/** Un enlace entre dos neuronas por un carril (no tiene sentido: a-b y b-a son el mismo). */
export interface EnlaceTopologia {
    a: string;
    b: string;
    carril: CarrilPrueba;
    vivo: boolean;
    /** Lo medido del enlace, si se sabe (para el radar y la prioridad; nunca inventado). */
    rttMs?: number | null;
    kbps?: number | null;
}

/** La tabla de relevo: `relevo` anuncia que alcanza a `destino` (y que hace de relevo). */
export interface RelevoTopologia {
    relevo: string;
    destino: string;
}

export interface TopologiaPruebas {
    neuronas: NeuronaTopologia[];
    enlaces: EnlaceTopologia[];
    relevos: RelevoTopologia[];
}

export type EstadoHistorial = "ok" | "fallo" | "sin-medir" | "no-soportado" | "paso-a-mano" | "rechazada" | "sin-respuesta";
/** Lo último que se sabe de una prueba (por clave), sacado del historial. */
export interface UltimoResultado {
    clave: string;
    estado: EstadoHistorial;
    t: number;
}

export interface TopesMatriz {
    /** Órdenes como mucho en una tanda. */
    maxOrdenes: number;
    /** Bytes de carga como mucho en una tanda (archivos). */
    maxBytes: number;
    /** No se repite una prueba que fue bien hace menos de esto. */
    repetirOkTrasMs: number;
    /** No se repite una prueba que falló hace menos de esto (dar tiempo al arreglo). */
    repetirFalloTrasMs: number;
}
export const TOPES_MATRIZ_DEFECTO: TopesMatriz = Object.freeze({
    maxOrdenes: 24,
    maxBytes: 16 * BYTES_ARCHIVO_MATRIZ,
    repetirOkTrasMs: 24 * 60 * 60_000,
    repetirFalloTrasMs: 30 * 60_000,
});

/** Por qué una prueba va donde va. */
export type PorqueOrden = "nunca-probada" | "fallo-antes" | "sin-medir-antes" | "ok-antes";
const PESO_PORQUE: Record<PorqueOrden, number> = { "fallo-antes": 0, "nunca-probada": 1, "sin-medir-antes": 2, "ok-antes": 3 };
const PESO_CARGA: Record<CargaMatriz, number> = { mensaje: 0, archivo: 1, llamada: 2, internet: 3 };

export interface EntradaMatriz {
    clave: string;
    origen: string;
    destino: string;
    /** «auto» = ruta libre (con relevo: el relevo elige; llamada: el banco elige). */
    carril: CarrilPrueba | "auto";
    relevo: string | null;
    /** INT1221 (LAB1220C) · cadena de relevos en orden cuando son dos o más; el primero es `relevo`. */
    relevos?: string[];
    vetarDirecto: boolean;
    carga: CargaMatriz;
    bytes: number;
    duracionS: number;
    porque: PorqueOrden;
    /** Lo que la orden universal aún no puede expresar (`no-soportado-aun:…`). Esta entrada no se lanza. */
    noSoportada?: string;
}

export interface Omitida {
    clave: string;
    motivo: "frecuencia" | "tope-ordenes" | "tope-bytes";
}

export interface MatrizPruebas {
    entradas: EntradaMatriz[];
    omitidas: Omitida[];
    bytesTotales: number;
    avisos: string[];
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La clave que identifica una prueba entre tandas (y entre versiones): sin id ni hora. Con una cadena de relevos, el hueco
 * del relevo lleva la cadena entera («b>c»); con uno solo o ninguno, la clave es la de siempre.
 */
export function claveEntrada(e: { origen: string; destino: string; carril: CarrilPrueba | "auto"; relevo: string | null; relevos?: readonly string[]; carga: CargaMatriz }): string {
    const r = e.relevos && e.relevos.length > 1 ? e.relevos.map((x) => x.toLowerCase()).join(">") : e.relevo ? e.relevo.toLowerCase() : "-";
    return `${e.origen.toLowerCase()}>${e.destino.toLowerCase()}|${e.carril}|${r}|${e.carga}`;
}

/** Los relevos de una entrada, en orden (vacío si va sin relevo). */
export function relevosDeEntrada(e: { relevo: string | null; relevos?: readonly string[] }): string[] {
    return e.relevos && e.relevos.length > 1 ? [...e.relevos] : e.relevo ? [e.relevo] : [];
}

/** Los criterios de cada carga: lo que de verdad se mide hoy (nada que acabe siempre «sin medir»). */
export function criteriosDeCarga(carga: CargaMatriz): CriteriosUniversal {
    if (carga === "archivo") return { acuse: true, huellaIgual: true };
    if (carga === "mensaje") return { acuse: true, latenciaMaxMs: 5_000 };
    return { acuse: true };
}

/** La orden universal de una entrada, con id y caducidad nuevos (se construye al lanzarla, no al generar). */
export function ordenParaEntrada(e: EntradaMatriz, opc: { ahora: number; id: string; vidaMs?: number }): OrdenUniversal {
    const carga =
        e.carga === "archivo"
            ? { tipo: "archivo" as const, bytes: e.bytes, fragmentos: "auto" as const, cifrado: "obligatorio" as const }
            : e.carga === "llamada"
              ? { tipo: "llamada" as const, duracionS: e.duracionS, fragmentos: "auto" as const, cifrado: "obligatorio" as const }
              : e.carga === "internet"
                ? { tipo: "internet" as const, bytes: e.bytes || undefined, fragmentos: "auto" as const, cifrado: "obligatorio" as const }
                : { tipo: "mensaje" as const, fragmentos: "auto" as const, cifrado: "obligatorio" as const };
    if (carga.tipo === "internet" && carga.bytes === undefined) delete (carga as { bytes?: number }).bytes;
    return {
        v: 1,
        id: opc.id,
        firma: "cuenta",
        caduca: new Date(opc.ahora + (opc.vidaMs ?? VIDA_ORDEN_MATRIZ_MS)).toISOString(),
        origen: e.origen,
        destino: e.destino,
        ruta: { via: e.carril, relevos: relevosDeEntrada(e), vetar: e.vetarDirecto ? ["directo"] : [], capa: "privada" },
        carga,
        criterios: criteriosDeCarga(e.carga),
        condiciones: [],
    };
}

/** Comprueba con el validador y el traductor de verdad si la orden universal puede expresar la entrada. */
function motivoNoSoportada(e: EntradaMatriz, ahora: number): string | undefined {
    if (e.carga === "internet") return "no-soportado-aun:carga-internet";
    // `hacerLlamada` del banco no recibe plan: una llamada con ruta forzada se haría por cualquier camino.
    if (e.carga === "llamada" && e.carril !== "auto") return "no-soportado-aun:llamada-con-carril-fijo";
    if (e.carga === "llamada" && (e.relevo || e.vetarDirecto)) return "no-soportado-aun:llamada-con-relevo";
    const l = leerOrdenUniversal(ordenParaEntrada(e, { ahora, id: "LAB-G-comprobar" }), { ahora });
    if (!l.ok) return `rechazada:${l.motivo}`;
    const t = aOrdenMalla(l.orden);
    return t.ok ? undefined : `${t.motivo}:${t.detalle}`;
}

function porqueDe(u: UltimoResultado | undefined): PorqueOrden {
    if (!u) return "nunca-probada";
    if (u.estado === "ok") return "ok-antes";
    if (u.estado === "fallo" || u.estado === "rechazada" || u.estado === "sin-respuesta") return "fallo-antes";
    return "sin-medir-antes";
}

/** Una prueba elegida a mano (sección «Pruebas»): misma forma, clave y comprobaciones que las de la matriz. */
export function entradaManual(
    p: { origen: string; destino: string; carril: CarrilPrueba | "auto"; relevo: string | null; vetarDirecto: boolean; carga: CargaMatriz },
    opc: { ahora: number; historial: readonly UltimoResultado[] },
): EntradaMatriz {
    const base = {
        origen: p.origen.toLowerCase(),
        destino: p.destino.toLowerCase(),
        carril: p.carril,
        relevo: p.relevo ? p.relevo.toLowerCase() : null,
        vetarDirecto: p.vetarDirecto,
        carga: p.carga,
        bytes: p.carga === "archivo" ? BYTES_ARCHIVO_MATRIZ : 0,
        duracionS: p.carga === "llamada" ? DURACION_LLAMADA_MATRIZ_S : 0,
    };
    const clave = claveEntrada(base);
    const ultimo = opc.historial.filter((h) => h.clave === clave).sort((x, y) => y.t - x.t)[0];
    const e: EntradaMatriz = { ...base, clave, porque: porqueDe(ultimo) };
    const no = motivoNoSoportada(e, opc.ahora);
    return no ? { ...e, noSoportada: no } : e;
}

/**
 * Genera la matriz. Determinista: la misma topología, historial y hora dan la misma matriz.
 * `historial` puede traer varias líneas por clave: vale la más reciente.
 */
export function generarMatriz(
    t: TopologiaPruebas,
    opc: { ahora: number; historial: readonly UltimoResultado[]; topes?: Partial<TopesMatriz> },
): MatrizPruebas {
    const topes: TopesMatriz = { ...TOPES_MATRIZ_DEFECTO, ...(opc.topes ?? {}) };
    const avisos: string[] = [];
    const norm = (s: string) => s.toLowerCase();

    // Neuronas válidas y propias. Las de otra cuenta no entran: no hay registro de consentimiento del dueño.
    const propias = new Map<string, NeuronaTopologia>();
    let ajenas = 0;
    for (const n of t.neuronas) {
        if (!RE_UUID.test(n.id)) continue;
        if (!n.propia) {
            ajenas++;
            continue;
        }
        propias.set(norm(n.id), { ...n, id: norm(n.id) });
    }
    if (ajenas > 0) {
        avisos.push(
            `${ajenas} neurona(s) de otra cuenta o nodos públicos sin pruebas: hacen falta el permiso del dueño y un registro de consentimiento, y ese registro aún no existe.`,
        );
    }
    if (propias.size < 2) {
        avisos.push("Hace falta al menos otra neurona de tu cuenta a la vista para generar pruebas.");
        return { entradas: [], omitidas: [], bytesTotales: 0, avisos };
    }

    // Enlaces vivos, sin sentido ni duplicados: «a|b» ordenado → carriles.
    const par = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
    const carrilesDe = new Map<string, Set<CarrilPrueba>>();
    for (const e of t.enlaces) {
        const a = norm(e.a);
        const b = norm(e.b);
        if (!e.vivo || a === b || !propias.has(a) || !propias.has(b) || !CARRILES_PRUEBA.includes(e.carril)) continue;
        const k = par(a, b);
        if (!carrilesDe.has(k)) carrilesDe.set(k, new Set());
        carrilesDe.get(k)!.add(e.carril);
    }
    const unidos = (a: string, b: string) => (carrilesDe.get(par(a, b))?.size ?? 0) > 0;
    const anuncia = new Set(t.relevos.map((r) => `${norm(r.relevo)}>${norm(r.destino)}`));
    if (carrilesDe.size === 0 && anuncia.size === 0) avisos.push("No hay ningún enlace vivo entre tus neuronas ahora mismo: nada que probar.");

    const ultimo = new Map<string, UltimoResultado>();
    for (const h of opc.historial) {
        const prev = ultimo.get(h.clave);
        if (!prev || h.t > prev.t) ultimo.set(h.clave, h);
    }

    const ids = Array.from(propias.keys()).sort();
    const candidatas = new Map<string, EntradaMatriz>();
    const meter = (x: Omit<EntradaMatriz, "clave" | "porque" | "noSoportada">) => {
        const clave = claveEntrada(x);
        if (candidatas.has(clave)) return;
        const e: EntradaMatriz = { ...x, clave, porque: porqueDe(ultimo.get(clave)) };
        const no = motivoNoSoportada(e, opc.ahora);
        candidatas.set(clave, no ? { ...e, noSoportada: no } : e);
    };
    const puertas = ids.filter((id) => propias.get(id)!.puerta);

    for (const o of ids) {
        for (const d of ids) {
            if (o === d) continue;
            // Directo: cada carril vivo de la pareja, con mensaje y archivo de 1 MB.
            const carriles = Array.from(carrilesDe.get(par(o, d)) ?? []).sort();
            for (const carril of carriles) {
                for (const carga of ["mensaje", "archivo"] as const) {
                    meter({ origen: o, destino: d, carril, relevo: null, vetarDirecto: false, carga, bytes: carga === "archivo" ? BYTES_ARCHIVO_MATRIZ : 0, duracionS: 0 });
                }
            }
            // Relevo: r une a los dos (enlace vivo o anuncio de la tabla), con el directo vetado.
            for (const r of ids) {
                if (r === o || r === d) continue;
                if (!unidos(o, r) || !(unidos(r, d) || anuncia.has(`${r}>${d}`))) continue;
                for (const carga of ["mensaje", "archivo"] as const) {
                    meter({ origen: o, destino: d, carril: "auto", relevo: r, vetarDirecto: true, carga, bytes: carga === "archivo" ? BYTES_ARCHIVO_MATRIZ : 0, duracionS: 0 });
                }
            }
            // INT1221 (LAB1220C) · cadena de dos relevos o → r1 → r2 → d: r1 unido al origen, r2 unido a r1 y r2 unido al
            // destino (o la tabla dice que lo alcanza). Con el directo vetado; solo mensaje (barato) para no llenar la tanda.
            for (const r1 of ids) {
                if (r1 === o || r1 === d || !unidos(o, r1)) continue;
                for (const r2 of ids) {
                    if (r2 === o || r2 === d || r2 === r1 || !unidos(r1, r2)) continue;
                    if (!(unidos(r2, d) || anuncia.has(`${r2}>${d}`))) continue;
                    meter({ origen: o, destino: d, carril: "auto", relevo: r1, relevos: [r1, r2], vetarDirecto: true, carga: "mensaje", bytes: 0, duracionS: 0 });
                }
            }
            // Llamada corta: una por pareja con algún camino, por ruta libre (el banco aún no fuerza la ruta de una llamada).
            const hayCamino = carriles.length > 0 || ids.some((r) => r !== o && r !== d && unidos(o, r) && (unidos(r, d) || anuncia.has(`${r}>${d}`)));
            if (hayCamino) meter({ origen: o, destino: d, carril: "auto", relevo: null, vetarDirecto: false, carga: "llamada", bytes: 0, duracionS: DURACION_LLAMADA_MATRIZ_S });
        }
        // Internet: por cada puerta que no sea el propio origen y a la que llegue.
        for (const p of puertas) {
            if (p === o || !unidos(o, p)) continue;
            meter({ origen: o, destino: p, carril: "auto", relevo: null, vetarDirecto: false, carga: "internet", bytes: 0, duracionS: 0 });
        }
    }
    if (puertas.length === 0) avisos.push("Ninguna neurona comparte internet ahora mismo: sin pruebas de internet.");

    // Frecuencia, orden y topes.
    const omitidas: Omitida[] = [];
    const vivas: EntradaMatriz[] = [];
    for (const e of candidatas.values()) {
        const u = ultimo.get(e.clave);
        if (u) {
            const edad = opc.ahora - u.t;
            if (u.estado === "ok" && edad < topes.repetirOkTrasMs) {
                omitidas.push({ clave: e.clave, motivo: "frecuencia" });
                continue;
            }
            if (u.estado !== "ok" && edad < topes.repetirFalloTrasMs) {
                omitidas.push({ clave: e.clave, motivo: "frecuencia" });
                continue;
            }
        }
        vivas.push(e);
    }
    vivas.sort(
        (a, b) =>
            PESO_PORQUE[a.porque] - PESO_PORQUE[b.porque] ||
            (a.porque === "ok-antes" ? (ultimo.get(a.clave)?.t ?? 0) - (ultimo.get(b.clave)?.t ?? 0) : 0) ||
            Number(!!a.noSoportada) - Number(!!b.noSoportada) ||
            relevosDeEntrada(a).length - relevosDeEntrada(b).length ||
            PESO_CARGA[a.carga] - PESO_CARGA[b.carga] ||
            (a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0),
    );
    const entradas: EntradaMatriz[] = [];
    let bytesTotales = 0;
    for (const e of vivas) {
        if (entradas.length >= topes.maxOrdenes) {
            omitidas.push({ clave: e.clave, motivo: "tope-ordenes" });
            continue;
        }
        const b = e.carga === "archivo" ? e.bytes : 0;
        if (bytesTotales + b > topes.maxBytes) {
            omitidas.push({ clave: e.clave, motivo: "tope-bytes" });
            continue;
        }
        bytesTotales += b;
        entradas.push(e);
    }
    return { entradas, omitidas, bytesTotales, avisos };
}
