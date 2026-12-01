/**
 * Aspectos mayores de la carta: conjunción, oposición, trígono, cuadratura y sextil, con orbes
 * estándar. Puro y sin red: recibe las longitudes eclípticas ya calculadas y devuelve las
 * parejas ordenadas por exactitud, para dibujarlas en el centro de la rueda y listarlas.
 */
import { normalizarGrados, type ClavePlaneta } from "./cielo";

export type ClaveAspecto = "conjuncion" | "oposicion" | "trigono" | "cuadratura" | "sextil";

export interface DefinicionAspecto {
    clave: ClaveAspecto;
    nombre: string;
    simbolo: string;
    /** Ángulo exacto en grados. */
    angulo: number;
    /** Desviación máxima admitida, en grados. */
    orbe: number;
    color: string;
}

/** Orbes estándar de los cinco aspectos mayores. */
export const ASPECTOS: DefinicionAspecto[] = [
    { clave: "conjuncion", nombre: "Conjunción", simbolo: "☌", angulo: 0, orbe: 8, color: "#FFBF00" },
    { clave: "oposicion", nombre: "Oposición", simbolo: "☍", angulo: 180, orbe: 8, color: "#DC143C" },
    { clave: "trigono", nombre: "Trígono", simbolo: "△", angulo: 120, orbe: 7, color: "#10B981" },
    { clave: "cuadratura", nombre: "Cuadratura", simbolo: "□", angulo: 90, orbe: 7, color: "#FF6B4A" },
    { clave: "sextil", nombre: "Sextil", simbolo: "⚹", angulo: 60, orbe: 6, color: "#38a7ff" },
];

export interface Aspecto {
    a: ClavePlaneta;
    b: ClavePlaneta;
    clave: ClaveAspecto;
    nombre: string;
    simbolo: string;
    color: string;
    /** Separación real entre los dos cuerpos, 0-180°. */
    separacion: number;
    /** Distancia al ángulo exacto: 0 es un aspecto partil. */
    orbe: number;
}

export interface CuerpoAspecto { clave: ClavePlaneta; lon: number }

/** Separación angular por el giro más corto, en grados [0, 180]. */
export function separacionGrados(a: number, b: number): number {
    const x = normalizarGrados(Math.abs(normalizarGrados(a) - normalizarGrados(b)));
    return x > 180 ? 360 - x : x;
}

/** El aspecto mayor más ajustado entre dos longitudes, o null si no cae dentro de ningún orbe. */
export function aspectoEntre(a: number, b: number): (DefinicionAspecto & { separacion: number; orbe: number }) | null {
    const separacion = separacionGrados(a, b);
    let mejor: (DefinicionAspecto & { separacion: number; orbe: number }) | null = null;
    for (const d of ASPECTOS) {
        const orbe = Math.abs(separacion - d.angulo);
        if (orbe <= d.orbe && (!mejor || orbe < mejor.orbe)) mejor = { ...d, separacion, orbe };
    }
    return mejor;
}

const esNodo = (c: ClavePlaneta) => c === "nodo-norte" || c === "nodo-sur";

/** Todos los aspectos mayores entre los cuerpos, sin repetir parejas ni enfrentar los dos nodos. */
export function calcularAspectos(cuerpos: readonly CuerpoAspecto[]): Aspecto[] {
    const salida: Aspecto[] = [];
    for (let i = 0; i < cuerpos.length; i++) {
        for (let j = i + 1; j < cuerpos.length; j++) {
            const a = cuerpos[i], b = cuerpos[j];
            if (esNodo(a.clave) && esNodo(b.clave)) continue;
            const d = aspectoEntre(a.lon, b.lon);
            if (!d) continue;
            salida.push({
                a: a.clave, b: b.clave, clave: d.clave, nombre: d.nombre, simbolo: d.simbolo,
                color: d.color, separacion: d.separacion, orbe: d.orbe,
            });
        }
    }
    return salida.sort((x, y) => x.orbe - y.orbe);
}

/** Texto legible de un aspecto para títulos y lectores de pantalla. */
export function describirAspecto(a: Aspecto, nombres: Record<ClavePlaneta, string>): string {
    return `${nombres[a.a]} ${a.nombre.toLowerCase()} ${nombres[a.b]} · orbe ${a.orbe.toFixed(1)}°`;
}
