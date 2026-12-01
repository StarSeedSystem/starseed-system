/**
 * Aspectos mayores del cielo (PURO, sin red): conjunción, sextil, cuadratura, trígono y
 * oposición entre los planetas, con los orbes estándar de la astrología occidental. Los nodos
 * lunares se dibujan en la rueda pero no entran aquí: están siempre en oposición entre sí y
 * llenarían el centro con una línea fija que no dice nada.
 */
import type { ClavePlaneta, PosicionPlaneta } from "./cielo";

export type ClaseAspecto = "conjuncion" | "sextil" | "cuadratura" | "trigono" | "oposicion";

export interface DefinicionAspecto {
    clave: ClaseAspecto;
    nombre: string;
    glifo: string;
    /** Separación angular exacta, en grados. */
    angulo: number;
    /** Orbe máximo admitido, en grados. */
    orbe: number;
    color: string;
}

export const ASPECTOS: DefinicionAspecto[] = [
    { clave: "conjuncion", nombre: "Conjunción", glifo: "☌", angulo: 0, orbe: 8, color: "#FFBF00" },
    { clave: "sextil", nombre: "Sextil", glifo: "⚹", angulo: 60, orbe: 6, color: "#10B981" },
    { clave: "cuadratura", nombre: "Cuadratura", glifo: "□", angulo: 90, orbe: 7, color: "#DC143C" },
    { clave: "trigono", nombre: "Trígono", glifo: "△", angulo: 120, orbe: 7, color: "#38a7ff" },
    { clave: "oposicion", nombre: "Oposición", glifo: "☍", angulo: 180, orbe: 8, color: "#ff7a59" },
];

export interface AspectoCielo {
    a: ClavePlaneta;
    b: ClavePlaneta;
    clase: ClaseAspecto;
    nombre: string;
    glifo: string;
    color: string;
    /** Separación real entre los dos astros, 0-180°. */
    separacion: number;
    /** Cuánto se aparta del ángulo exacto (menor = más fuerte). */
    orbe: number;
}

const separacion = (a: number, b: number) => {
    const x = Math.abs(a - b) % 360;
    return x > 180 ? 360 - x : x;
};

const NODOS: ClavePlaneta[] = ["nodoNorte", "nodoSur"];

/** Los aspectos mayores entre los planetas, del más exacto al más abierto. */
export function aspectosDelCielo(posiciones: PosicionPlaneta[]): AspectoCielo[] {
    const cuerpos = posiciones.filter((p) => !NODOS.includes(p.clave));
    const salida: AspectoCielo[] = [];
    for (let i = 0; i < cuerpos.length; i++) {
        for (let j = i + 1; j < cuerpos.length; j++) {
            const sep = separacion(cuerpos[i].lon, cuerpos[j].lon);
            for (const asp of ASPECTOS) {
                const orbe = Math.abs(sep - asp.angulo);
                if (orbe <= asp.orbe) {
                    salida.push({
                        a: cuerpos[i].clave, b: cuerpos[j].clave, clase: asp.clave, nombre: asp.nombre,
                        glifo: asp.glifo, color: asp.color, separacion: sep, orbe,
                    });
                    break;
                }
            }
        }
    }
    return salida.sort((x, y) => x.orbe - y.orbe);
}
