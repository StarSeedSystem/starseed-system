/**
 * LAB1220G · el ejecutor de tandas de la matriz de pruebas y lo que sale de ellas.
 *
 *   · `ejecutarTanda`: lanza las órdenes UNA A UNA por el canal de la orden universal (inyectado: en los aparatos,
 *     `NodoOrdenes.lanzar`), espera cada resultado con tope, vuelve a evaluar el veredicto con lo medido
 *     (`evaluarCriterios`) y devuelve un registro por prueba con la versión de la app. Lo que la orden universal aún no
 *     expresa (`noSoportada`) se anota sin lanzarlo.
 *   · Historial: lo último por prueba, resumen por versión y comparación entre dos versiones.
 *   · `calidadPorEnlace`: lo medido por pareja y carril directo, para que el radar lo lea (sin tocar sus componentes).
 *   · `resumenFallos`: solo los fallos, con ids recortados a 8 hex y sin nombres ni huellas, para que la Mac lo recoja
 *     para MetaGenesis.
 *   · `debeCorrerProgramada`: la tarea de madrugada, que solo corre si se sabe que NO hay una ronda abierta del banco.
 *
 * PURO: sin `node:*`, sin red, sin disco ni reloj propio. El almacén y el arranque real viven en `pruebas-malla-real.ts`.
 */

import type { TramoVia } from "@/lib/mensajeria/medios/tipos";
import { ordenParaEntrada, type CargaMatriz, type CarrilPrueba, type EntradaMatriz, type EstadoHistorial, type UltimoResultado } from "./generador-matriz";
import { conTope } from "./ordenes-malla";
import { evaluarCriterios, type OrdenUniversal, type ResultadoUniversal, type Veredicto } from "./orden-universal";
import type { Lanzamiento } from "./orden-universal-malla";

/** Tope de espera por prueba: el que lanza ya espera 5 min al ejecutor; aquí, el mismo más un margen. */
export const TOPE_PRUEBA_MS = 6 * 60_000;
/** Registros guardados como mucho (los más nuevos). */
export const MAX_HISTORIAL = 600;
/** Fallos como mucho en el resumen para MetaGenesis (cabe en el cuerpo de 4 kB de la ruta del banco). */
export const MAX_FALLOS_RESUMEN = 16;

export interface RegistroPrueba {
    clave: string;
    ordenId: string;
    t: number;
    version: string;
    origen: string;
    destino: string;
    carril: CarrilPrueba | "auto";
    relevo: string | null;
    /** INT1221 · cadena de relevos pedida, cuando eran dos o más (el primero es `relevo`). */
    relevos?: string[];
    carga: CargaMatriz;
    estado: EstadoHistorial;
    verde: boolean;
    motivo: string;
    /** Solo si se midió. */
    ms?: number;
    kbps?: number;
    via?: string;
    /** Saltos de la ruta tal como los dio el resultado (para el mapa). */
    tramos?: TramoVia[];
    relevoUsado?: string | null;
}

export interface AvanceTanda {
    hechas: number;
    total: number;
    actual: EntradaMatriz | null;
    ultimo: RegistroPrueba | null;
}

export interface DepsTanda {
    lanzar: (u: OrdenUniversal, opc?: { esperaMs?: number }) => Promise<Lanzamiento>;
    ahora: () => number;
    version: string;
    idOrden: (i: number) => string;
    topeMs?: number;
    alAvance?: (a: AvanceTanda) => void;
    /** true = parar antes de lanzar la siguiente. */
    parar?: () => boolean;
}

function registroDe(e: EntradaMatriz, ordenId: string, t: number, version: string, v: Veredicto, r?: ResultadoUniversal): RegistroPrueba {
    const base: RegistroPrueba = {
        clave: e.clave,
        ordenId,
        t,
        version,
        origen: e.origen,
        destino: e.destino,
        carril: e.carril,
        relevo: e.relevo,
        ...(e.relevos && e.relevos.length > 1 ? { relevos: [...e.relevos] } : {}),
        carga: e.carga,
        estado: v.estado,
        verde: v.verde === true && v.estado === "ok",
        motivo: v.motivo,
    };
    if (!r) return base;
    return {
        ...base,
        ...(typeof r.ms === "number" && Number.isFinite(r.ms) ? { ms: r.ms } : {}),
        ...(typeof r.kbps === "number" && Number.isFinite(r.kbps) && r.kbps > 0 ? { kbps: r.kbps } : {}),
        ...(r.via ? { via: r.via } : {}),
        ...(r.tramos?.length ? { tramos: r.tramos.slice(0, 8) } : {}),
        ...(r.relevo !== undefined ? { relevoUsado: r.relevo } : {}),
    };
}

/** Lanza las entradas una a una. Nunca lanza una excepción: un fallo del canal queda como «fallo» con su motivo. */
export async function ejecutarTanda(entradas: readonly EntradaMatriz[], d: DepsTanda): Promise<RegistroPrueba[]> {
    const out: RegistroPrueba[] = [];
    const total = entradas.length;
    const avisar = (actual: EntradaMatriz | null) => {
        try {
            d.alAvance?.({ hechas: out.length, total, actual, ultimo: out.at(-1) ?? null });
        } catch {
            /* la interfaz nunca para la tanda */
        }
    };
    for (let i = 0; i < entradas.length; i++) {
        if (d.parar?.()) break;
        const e = entradas[i];
        const id = d.idOrden(i);
        avisar(e);
        if (e.noSoportada) {
            out.push(registroDe(e, id, d.ahora(), d.version, { id, estado: "no-soportado", verde: false, motivo: e.noSoportada, criterios: [] }));
            continue;
        }
        const u = ordenParaEntrada(e, { ahora: d.ahora(), id });
        const tope = d.topeMs ?? TOPE_PRUEBA_MS;
        let l: Lanzamiento | null;
        try {
            l = await conTope(d.lanzar(u, { esperaMs: tope }), tope, null);
        } catch {
            l = { veredicto: { id, estado: "fallo", verde: false, motivo: "error-del-canal", criterios: [] } };
        }
        if (l === null) {
            out.push(registroDe(e, id, d.ahora(), d.version, { id, estado: "sin-respuesta", verde: false, motivo: "tiempo-agotado", criterios: [] }));
            continue;
        }
        // Quien lanzó vuelve a evaluar con lo medido: no se fía solo del veredicto que llega.
        const v = l.resultado ? evaluarCriterios(u, l.resultado) : { ...l.veredicto, verde: false };
        out.push(registroDe(e, id, d.ahora(), d.version, v, l.resultado));
    }
    avisar(null);
    return out;
}

/* ═══════════════════════════════ historial ═══════════════════════════════ */

export function ultimosResultados(h: readonly RegistroPrueba[]): UltimoResultado[] {
    const m = new Map<string, UltimoResultado>();
    for (const r of h) {
        const p = m.get(r.clave);
        if (!p || r.t >= p.t) m.set(r.clave, { clave: r.clave, estado: r.estado, t: r.t });
    }
    return Array.from(m.values());
}

/** Lo último de cada prueba DENTRO de una versión. */
function ultimosDeVersion(h: readonly RegistroPrueba[], version: string): Map<string, RegistroPrueba> {
    const m = new Map<string, RegistroPrueba>();
    for (const r of h) {
        if (r.version !== version) continue;
        const p = m.get(r.clave);
        if (!p || r.t >= p.t) m.set(r.clave, r);
    }
    return m;
}

export interface ResumenVersion {
    version: string;
    total: number;
    ok: number;
    fallo: number;
    sinMedir: number;
    otros: number;
    ultimaT: number;
}

/** Por versión (la más reciente primero), contando lo último de cada prueba en esa versión. */
export function resumenPorVersion(h: readonly RegistroPrueba[]): ResumenVersion[] {
    const versiones = Array.from(new Set(h.map((r) => r.version)));
    const out = versiones.map((version) => {
        const ult = Array.from(ultimosDeVersion(h, version).values());
        const ok = ult.filter((r) => r.estado === "ok").length;
        const fallo = ult.filter((r) => r.estado === "fallo" || r.estado === "sin-respuesta" || r.estado === "rechazada").length;
        const sinMedir = ult.filter((r) => r.estado === "sin-medir").length;
        return { version, total: ult.length, ok, fallo, sinMedir, otros: ult.length - ok - fallo - sinMedir, ultimaT: Math.max(...ult.map((r) => r.t)) };
    });
    return out.sort((a, b) => b.ultimaT - a.ultimaT);
}

export type CambioVersion = "mejora" | "empeora" | "igual" | "nueva" | "ya-no-se-probo";
export interface Comparacion {
    clave: string;
    antes: EstadoHistorial | null;
    despues: EstadoHistorial | null;
    cambio: CambioVersion;
}

/** Compara lo último de cada prueba entre la versión `a` (antes) y `b` (después). Lo que empeora va primero. */
export function compararVersiones(h: readonly RegistroPrueba[], a: string, b: string): Comparacion[] {
    const A = ultimosDeVersion(h, a);
    const B = ultimosDeVersion(h, b);
    const claves = Array.from(new Set([...A.keys(), ...B.keys()])).sort();
    const peso: Record<CambioVersion, number> = { empeora: 0, mejora: 1, nueva: 2, "ya-no-se-probo": 3, igual: 4 };
    return claves
        .map((clave): Comparacion => {
            const antes = A.get(clave)?.estado ?? null;
            const despues = B.get(clave)?.estado ?? null;
            const cambio: CambioVersion =
                antes === null ? "nueva" : despues === null ? "ya-no-se-probo" : antes === despues ? "igual" : despues === "ok" ? "mejora" : antes === "ok" ? "empeora" : "igual";
            return { clave, antes, despues, cambio };
        })
        .sort((x, y) => peso[x.cambio] - peso[y.cambio] || (x.clave < y.clave ? -1 : 1));
}

/* ═══════════════════════ calidad por enlace (para el radar) ═══════════════════════ */

export interface CalidadEnlace {
    /** Pareja en orden alfabético (el enlace no tiene sentido). */
    a: string;
    b: string;
    carril: CarrilPrueba;
    ok: number;
    fallos: number;
    /** Última latencia medida (ms) o null = sin medir. */
    ultimoMs: number | null;
    /** Últimos kb/s medidos o null = sin medir. */
    ultimoKbps: number | null;
    t: number;
}

/** Solo pruebas DIRECTAS con carril fijo (una por relevo no es la calidad de un enlace). */
export function calidadPorEnlace(h: readonly RegistroPrueba[]): CalidadEnlace[] {
    const m = new Map<string, CalidadEnlace>();
    const ordenados = [...h].sort((x, y) => x.t - y.t);
    for (const r of ordenados) {
        if (r.relevo || r.carril === "auto") continue;
        const [a, b] = [r.origen, r.destino].sort();
        const k = `${a}|${b}|${r.carril}`;
        const q = m.get(k) ?? { a, b, carril: r.carril, ok: 0, fallos: 0, ultimoMs: null, ultimoKbps: null, t: r.t };
        if (r.estado === "ok") q.ok++;
        else if (r.estado === "fallo" || r.estado === "sin-respuesta") q.fallos++;
        if (typeof r.ms === "number") q.ultimoMs = r.ms;
        if (typeof r.kbps === "number") q.ultimoKbps = r.kbps;
        q.t = r.t;
        m.set(k, q);
    }
    return Array.from(m.values()).sort((x, y) => (x.a + x.b + x.carril < y.a + y.b + y.carril ? -1 : 1));
}

/* ═══════════════════════ resumen de fallos para MetaGenesis ═══════════════════════ */

export interface FalloResumido {
    origen: string;
    destino: string;
    carril: string;
    relevo: string | null;
    carga: CargaMatriz;
    estado: EstadoHistorial;
    motivo: string;
}
export interface ResumenFallos {
    v: 1;
    version: string;
    t: number;
    total: number;
    fallos: FalloResumido[];
}

const corto = (id: string | null) => (id ? id.slice(0, 8).toLowerCase() : null);
const motivoLimpio = (m: string) => m.replace(/[^A-Za-z0-9:._-]/g, "-").slice(0, 60);

/**
 * Solo los fallos (fallo, sin medir, sin respuesta, rechazada) de lo último de cada prueba de esa versión. Sin datos
 * personales: ids de 8 hex, sin nombres, sin huellas ni tramos.
 */
export function resumenFallos(h: readonly RegistroPrueba[], opc: { version: string; ahora: number }): ResumenFallos {
    const ult = Array.from(ultimosDeVersion(h, opc.version).values()).sort((a, b) => (a.clave < b.clave ? -1 : 1));
    const malos = ult.filter((r) => r.estado === "fallo" || r.estado === "sin-medir" || r.estado === "sin-respuesta" || r.estado === "rechazada");
    return {
        v: 1,
        version: opc.version.slice(0, 32),
        t: opc.ahora,
        total: ult.length,
        fallos: malos.slice(0, MAX_FALLOS_RESUMEN).map((r) => ({
            origen: corto(r.origen) as string,
            destino: corto(r.destino) as string,
            carril: r.carril,
            relevo: corto(r.relevo),
            carga: r.carga,
            estado: r.estado,
            motivo: motivoLimpio(r.motivo),
        })),
    };
}

/* ═══════════════════════════ tarea programada ═══════════════════════════ */

/** Madrugada local: de 2:00 a 4:59. */
export const VENTANA_MADRUGADA = { desde: 2, hasta: 5 } as const;

export type MotivoProgramada = "ok" | "apagada" | "fuera-de-hora" | "ronda-abierta" | "ronda-desconocida" | "ya-corrio";

/**
 * ¿Toca la tanda programada ahora? Solo activada, de madrugada (hora local), una vez por noche y SOLO si se sabe que no
 * hay una ronda abierta del banco (`rondaAbierta === false`). Si no se puede saber (`null`), no corre.
 */
export function debeCorrerProgramada(p: { activada: boolean; horaLocal: number; ultimaTanda: number | null; ahora: number; rondaAbierta: boolean | null }): {
    correr: boolean;
    motivo: MotivoProgramada;
} {
    if (!p.activada) return { correr: false, motivo: "apagada" };
    if (p.horaLocal < VENTANA_MADRUGADA.desde || p.horaLocal >= VENTANA_MADRUGADA.hasta) return { correr: false, motivo: "fuera-de-hora" };
    if (p.ultimaTanda !== null && p.ahora - p.ultimaTanda < 12 * 60 * 60_000) return { correr: false, motivo: "ya-corrio" };
    if (p.rondaAbierta === null) return { correr: false, motivo: "ronda-desconocida" };
    if (p.rondaAbierta) return { correr: false, motivo: "ronda-abierta" };
    return { correr: true, motivo: "ok" };
}

const RE_ID8 = /^[0-9a-f]{8}$/;
const CARRILES_RESUMEN = new Set(["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta"]);
const CARGAS_RESUMEN = new Set(["mensaje", "archivo", "llamada", "internet"]);
const ESTADOS_FALLO = new Set(["fallo", "sin-medir", "sin-respuesta", "rechazada"]);

/** Valida ESTRICTO un resumen de fallos que llega a la Mac (lo usa la ruta del banco). Null si sobra o falta algo. */
export function leerResumenFallos(x: unknown): ResumenFallos | null {
    const o = x as Record<string, unknown> | null;
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    if (Object.keys(o).some((k) => !["v", "version", "t", "total", "fallos"].includes(k))) return null;
    if (o.v !== 1 || typeof o.version !== "string" || !/^[A-Za-z0-9._-]{1,32}$/.test(o.version)) return null;
    if (typeof o.t !== "number" || !Number.isFinite(o.t) || typeof o.total !== "number" || !Number.isInteger(o.total) || o.total < 0) return null;
    if (!Array.isArray(o.fallos) || o.fallos.length > MAX_FALLOS_RESUMEN) return null;
    const fallos: FalloResumido[] = [];
    for (const f of o.fallos as unknown[]) {
        const g = f as Record<string, unknown> | null;
        if (!g || typeof g !== "object" || Object.keys(g).some((k) => !["origen", "destino", "carril", "relevo", "carga", "estado", "motivo"].includes(k))) return null;
        if (typeof g.origen !== "string" || !RE_ID8.test(g.origen) || typeof g.destino !== "string" || !RE_ID8.test(g.destino)) return null;
        if (g.relevo !== null && (typeof g.relevo !== "string" || !RE_ID8.test(g.relevo))) return null;
        if (typeof g.carril !== "string" || !CARRILES_RESUMEN.has(g.carril) || typeof g.carga !== "string" || !CARGAS_RESUMEN.has(g.carga)) return null;
        if (typeof g.estado !== "string" || !ESTADOS_FALLO.has(g.estado)) return null;
        if (typeof g.motivo !== "string" || !/^[A-Za-z0-9:._-]{1,60}$/.test(g.motivo)) return null;
        fallos.push({ origen: g.origen, destino: g.destino, carril: g.carril, relevo: g.relevo as string | null, carga: g.carga as CargaMatriz, estado: g.estado as EstadoHistorial, motivo: g.motivo });
    }
    return { v: 1, version: o.version, t: o.t, total: o.total, fallos };
}
