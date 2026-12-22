/**
 * Reparto del espacio del widget de Astraura (WAS1222A). Lógica PURA: con el ancho y el alto
 * medidos decide cuánto ocupa la Protomolécula y qué cabe debajo o al lado, de modo que nada se
 * salga del widget en ningún tamaño. La Protomolécula es la protagonista: recibe todo el espacio
 * que no necesitan el estado, el contenido y el pie (preguntar o hablar).
 */
import type { Diseno } from "./disenos";
import { MAX_ATAJOS } from "./apariencia";

export const HUECO = 8;
const ATAJO = 30, ATAJO_TACTIL = 44;

export interface MedidasEscena { ancho: number; alto: number; tactil: boolean; diseno: Diseno }

export interface Escena {
    /** `true` = la forma a la izquierda y lo demás a su derecha; `false` = en columna. */
    apaisado: boolean;
    /** Lado de la Protomolécula, en px. */
    tam: number;
    altoTitulo: number;
    /** 0 = no cabe pie. */
    altoPie: number;
    /** Lo que queda para el contenido propio del diseño. */
    anchoCuerpo: number;
    altoCuerpo: number;
}

const PARTE_ANCHO: Record<Diseno, number> = { minimo: 0.5, acciones: 0.44, conversacion: 0.38, voz: 0.48 };
const PARTE_ALTO: Record<Diseno, number> = { minimo: 0.68, acciones: 0.44, conversacion: 0.36, voz: 0.54 };

/** Tan pequeño que solo cabe la forma: cualquier diseño se ve como «Mínimo». */
export function esDiminuto(ancho: number, alto: number): boolean {
    return Math.min(ancho, alto) < 120;
}

export function repartirEscena({ ancho, alto, tactil, diseno }: MedidasEscena): Escena {
    const w = Math.max(0, ancho), h = Math.max(0, alto);
    const apaisado = w >= 260 && w >= h * 1.2;
    const altoTitulo = h >= 92 ? (tactil ? 26 : 22) : 0;
    const pieDeseado = diseno === "voz" ? (h >= 240 ? 60 : 44) : tactil ? 44 : 36;
    // El pie entra solo si deja sitio a una forma que se reconozca.
    const altoPie = h >= (apaisado ? altoTitulo + HUECO + pieDeseado : 84 + altoTitulo + pieDeseado + 2 * HUECO)
        && !esDiminuto(w, h) || (apaisado && h >= 84) ? pieDeseado : 0;

    if (apaisado) {
        const tam = Math.floor(Math.min(h, w * PARTE_ANCHO[diseno], 340));
        return {
            apaisado, tam, altoTitulo, altoPie,
            anchoCuerpo: Math.max(0, w - tam - HUECO * 2),
            altoCuerpo: Math.max(0, h - altoTitulo - altoPie - (altoTitulo ? HUECO : 0) - (altoPie ? HUECO : 0)),
        };
    }
    const fijo = altoTitulo + altoPie + (altoTitulo ? HUECO : 0) + (altoPie ? HUECO : 0);
    let tam = Math.floor(Math.max(0, Math.min(w, h - fijo, Math.max(84, h * PARTE_ALTO[diseno]), 400)));
    if (diseno === "acciones") {
        // Al menos una fila de atajos, salvo que la forma dejase de reconocerse…
        const conFila = h - fijo - HUECO - (tactil ? ATAJO_TACTIL : ATAJO);
        if (conFila >= 64) tam = Math.min(tam, conFila);
        // …y lo que no llega para otra fila se lo queda la forma.
        const r = repartirAtajos(w, h - tam - fijo - HUECO, tactil);
        const filas = r.soloIconos ? Math.min(1, r.caben) : Math.min(r.caben / r.columnas, Math.ceil((MAX_ATAJOS + 1) / r.columnas));
        const usado = filas ? filas * (r.altoAtajo + 6) - 6 + HUECO : 0;
        tam = Math.max(tam, Math.floor(Math.min(w, h - fijo - usado, 400)));
    }
    return { apaisado, tam, altoTitulo, altoPie, anchoCuerpo: w, altoCuerpo: Math.max(0, h - tam - fijo - HUECO) };
}

export interface RejillaAtajos { columnas: number; caben: number; soloIconos: boolean; altoAtajo: number }

/** Cuántos atajos caben enteros; si no cabe ni una fila de dos con texto, una fila de iconos. */
export function repartirAtajos(anchoCuerpo: number, altoCuerpo: number, tactil: boolean): RejillaAtajos {
    const altoAtajo = tactil ? ATAJO_TACTIL : ATAJO;
    const columnas = anchoCuerpo >= 330 ? 2 : 1;
    const filas = Math.max(0, Math.floor((altoCuerpo + 6) / (altoAtajo + 6)));
    if (filas * columnas >= 2) return { columnas, caben: filas * columnas, soloIconos: false, altoAtajo };
    return { columnas: 1, caben: filas ? Math.max(0, Math.floor((anchoCuerpo + 6) / (altoAtajo + 6))) : 0, soloIconos: true, altoAtajo };
}

export interface RepartoHilo { turnos: number; lineasUltimo: number }

const ALTO_TURNO = 58;

/** Cuántos turnos de la charla caben y cuántas líneas puede usar el último. */
export function repartirHilo(altoCuerpo: number, disponibles: number): RepartoHilo {
    const turnos = Math.min(disponibles, 6, Math.max(1, Math.floor(altoCuerpo / ALTO_TURNO)));
    const libre = altoCuerpo - (turnos - 1) * ALTO_TURNO - 18;
    return { turnos, lineasUltimo: Math.max(1, Math.min(10, Math.floor(libre / 19))) };
}
