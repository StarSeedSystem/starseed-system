/**
 * LAB1220G · la calidad MEDIDA por enlace (pareja × carril) que dejan las tandas de pruebas, para que el radar de Señales
 * la lea sin conocer el banco. Almacén en memoria con suscripción (`useSyncExternalStore`). Puro: sin `node:*`, sin red.
 *
 * Lo que no se midió va `null` («sin medir»); nunca se rellena con un número.
 */
import type { CalidadEnlace } from "./tandas-pruebas";

export type { CalidadEnlace } from "./tandas-pruebas";

let calidad: readonly CalidadEnlace[] = [];
const oyentes = new Set<() => void>();

/** Lo publica el ejecutor de tandas tras cada tanda (la lista entera sustituye a la anterior). */
export function publicarCalidadEnlaces(c: readonly CalidadEnlace[]): void {
    calidad = Object.freeze([...c]);
    for (const cb of Array.from(oyentes)) {
        try {
            cb();
        } catch {
            /* un oyente roto no tumba a los demás */
        }
    }
}

/** Lo que lee el radar: la última calidad medida de cada enlace probado. */
export function leerCalidadEnlaces(): readonly CalidadEnlace[] {
    return calidad;
}

/** La calidad de un enlace concreto (pareja sin orden) o null si nunca se probó. */
export function calidadDe(a: string, b: string, carril: string): CalidadEnlace | null {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()].sort();
    return calidad.find((q) => q.a === x && q.b === y && q.carril === carril) ?? null;
}

export function suscribirCalidadEnlaces(cb: () => void): () => void {
    oyentes.add(cb);
    return () => oyentes.delete(cb);
}
