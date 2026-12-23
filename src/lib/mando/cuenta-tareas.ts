/**
 * Cuenta honesta de tareas (POT1223B · 2026-12-23)
 * ─────────────────────────────────────────────────────────────────────────────
 * PURO: valida el JSON que escribe `scripts/puente/cuenta_tareas.py` y lo convierte en filas para leer.
 * No lee disco ni red. Si el dato falta o no cuadra dice «sin medir»: nunca un 0 que parezca una medida.
 */

import { haceTexto } from "./versiones-capas";

export type ClaseTarea =
    | "publicada" | "solo_en_la_mac" | "integrada_sin_sha" | "informe"
    | "sustituida" | "no_aplicada" | "abierta" | "sin_clasificar";

export interface FilaCuenta {
    clase: ClaseTarea;
    /** null = esta clase no se pudo medir, aunque el resto de la cuenta sí. */
    cifra: number | null;
    texto: string;
}

export interface CuentaMedida {
    medida: true;
    total: number;
    filas: FilaCuenta[];
    /** «hace 5 min». */
    edad: string;
    /** El dato pasa de un día. */
    viejo: boolean;
    avisos: string[];
}

export interface CuentaSinMedir {
    medida: false;
    texto: "sin medir";
    motivo: string;
}

export type CuentaTareas = CuentaMedida | CuentaSinMedir;

export const EXPLICACION_PUBLICADA =
    "«Publicada» quiere decir que el código está en GitHub. Eso no prueba que funcione en cada aparato.";

const VIEJO_MS = 24 * 3_600_000;
/** Margen para relojes que no van a la par; más allá, la fecha no es creíble. */
const MARGEN_RELOJ_MS = 5 * 60_000;

/** Clase → [singular, plural], en el orden en que se enseñan. */
const FRASES: ReadonlyArray<readonly [ClaseTarea, string, string]> = [
    ["publicada", "con código publicado", "con código publicado"],
    ["solo_en_la_mac", "solo en la Mac", "solo en la Mac"],
    ["integrada_sin_sha", "integrada sin commit comprobable", "integradas sin commit comprobable"],
    ["informe", "informe", "informes"],
    ["sustituida", "sustituida por otra", "sustituidas por otras"],
    ["no_aplicada", "no aplicada", "no aplicadas"],
    ["abierta", "abierta", "abiertas"],
    ["sin_clasificar", "sin clasificar", "sin clasificar"],
];

function esObjeto(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

function esCifra(v: unknown): v is number {
    return typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
}

function sinMedir(motivo: string): CuentaSinMedir {
    return { medida: false, texto: "sin medir", motivo };
}

/** Python escribe el desfase sin dos puntos («-0600») y no todos los navegadores lo entienden. */
function normalizarFecha(v: unknown): string {
    return typeof v === "string" ? v.replace(/([+-]\d{2})(\d{2})$/, "$1:$2") : "";
}

/** Clases cuyo 0 no es una medida, porque el recuento no pudo leer la rama que las decide. */
function clasesSinMedir(ramas: unknown[]): Set<ClaseTarea> {
    if (ramas.includes("origin/main")) return new Set<ClaseTarea>(["publicada", "solo_en_la_mac"]);
    return new Set<ClaseTarea>(ramas.includes("main") ? ["solo_en_la_mac"] : []);
}

export function leerCuentaTareas(dato: unknown, ahoraMs: number): CuentaTareas {
    if (dato === null || dato === undefined) return sinMedir("Todavía no hay ningún recuento.");
    if (!esObjeto(dato) || !esObjeto(dato.clases)) return sinMedir("El recuento no tiene la forma esperada.");
    const { clases, total, colas_ilegibles: colas, ramas_sin_leer: ramas } = dato;
    if (!Array.isArray(colas) || !Array.isArray(ramas)) return sinMedir("El recuento no dice qué pudo leer.");

    const generado = normalizarFecha(dato.generado);
    const edadMs = ahoraMs - Date.parse(generado);
    if (!Number.isFinite(edadMs) || edadMs < -MARGEN_RELOJ_MS) return sinMedir("El recuento no tiene una fecha válida.");

    const ocultas = clasesSinMedir(ramas);
    const filas: FilaCuenta[] = [];
    let suma = 0;
    for (const [clase, uno, varios] of FRASES) {
        const cifra = clases[clase];
        if (!esCifra(cifra)) return sinMedir("Al recuento le falta alguna cifra.");
        suma += cifra;
        filas.push(ocultas.has(clase)
            ? { clase, cifra: null, texto: `${uno.charAt(0).toUpperCase()}${uno.slice(1)}: sin medir` }
            : { clase, cifra, texto: `${cifra} ${cifra === 1 ? uno : varios}` });
    }
    if (!esCifra(total) || suma !== total) return sinMedir("Las cifras del recuento no suman el total.");

    const avisos: string[] = [];
    if (ocultas.size > 0) avisos.push("No se pudo leer parte del historial del código: esas tareas cuentan como «sin commit comprobable».");
    if (colas.length > 0) {
        avisos.push(`${colas.length} ${colas.length === 1 ? "cola no se pudo" : "colas no se pudieron"} leer: puede haber más tareas.`);
    }
    return { medida: true, total, filas, edad: haceTexto(generado, ahoraMs), viejo: edadMs > VIEJO_MS, avisos };
}
