/**
 * Una lectura lenta con su propio reloj (POT1223I · 2026-12-23).
 *
 * QUÉ: devuelve lo último bueno con su edad, sin esperar, y refresca por detrás. Una sola lectura
 * en vuelo por nombre; la que no vuelve en `abandonoMs` se abandona y la siguiente llamada arranca
 * otra. Sin dato previo espera como mucho `topeMs` y dice «sin medir»: nunca un cero inventado.
 *
 * POR QUÉ: la reunión de los medidores esperaba juntas a sus fuentes lentas (de 5 a 87 s): una sola
 * lectura atascada retrasaba todas las cifras de la página.
 *
 * `leer` tiene que FALLAR si no pudo medir: si devolviera un vacío, borraría lo último bueno.
 * Puro (sin `node:*`): se prueba con un reloj falso.
 */

export interface OpcionesLectura {
    /** Un dato más joven que esto se devuelve sin volver a leer. */
    frescoMs: number;
    /** Sin dato previo, lo máximo que se espera a la primera lectura. */
    topeMs: number;
    /** Una lectura en vuelo más vieja que esto se da por perdida. */
    abandonoMs: number;
}

export type LecturaConReloj<T> =
    | { estado: "medido"; valor: T; medidoEn: number; edadMs: number }
    | { estado: "sin medir"; valor: null; medidoEn: null; edadMs: null };

/** La parte que viaja en el JSON: la edad, o «sin medir». */
export type EdadDeLectura = Pick<LecturaConReloj<unknown>, "estado" | "edadMs">;

interface Ficha {
    /** Lo último bueno; `desde` es cuándo EMPEZÓ esa lectura (una abandonada no pisa a otra más nueva). */
    ultimo: { valor: unknown; t: number; desde: number } | null;
    enVuelo: { desde: number; fin: Promise<void> } | null;
}

const fichas = new Map<string, Ficha>();

function arrancar(ficha: Ficha, leer: () => Promise<unknown>, abandonoMs: number, ahora: () => number): Promise<void> {
    if (ficha.enVuelo && ahora() - ficha.enVuelo.desde <= abandonoMs) return ficha.enVuelo.fin;
    const desde = ahora();
    const fin = (async () => {
        try {
            const valor = await leer();
            if (!ficha.ultimo || desde >= ficha.ultimo.desde) ficha.ultimo = { valor, t: ahora(), desde };
        } catch {
            /* un fallo no borra lo último bueno: su edad sigue creciendo a la vista */
        }
    })();
    const turno = { desde, fin };
    ficha.enVuelo = turno;
    void fin.then(() => {
        if (ficha.enVuelo === turno) ficha.enVuelo = null;
    });
    return fin;
}

export async function lecturaConReloj<T>(
    nombre: string,
    leer: () => Promise<T>,
    { frescoMs, topeMs, abandonoMs }: OpcionesLectura,
    ahora: () => number = () => Date.now(),
): Promise<LecturaConReloj<T>> {
    const ficha: Ficha = fichas.get(nombre) ?? { ultimo: null, enVuelo: null };
    fichas.set(nombre, ficha);

    if (!ficha.ultimo || ahora() - ficha.ultimo.t >= frescoMs) {
        const fin = arrancar(ficha, leer, abandonoMs, ahora);
        if (!ficha.ultimo) {
            let reloj: ReturnType<typeof setTimeout> | undefined;
            await Promise.race([fin, new Promise<void>((r) => (reloj = setTimeout(r, topeMs)))]);
            clearTimeout(reloj);
        }
    }
    const { ultimo } = ficha;
    if (!ultimo) return { estado: "sin medir", valor: null, medidoEn: null, edadMs: null };
    return { estado: "medido", valor: ultimo.valor as T, medidoEn: ultimo.t, edadMs: Math.max(0, ahora() - ultimo.t) };
}

/** De cuándo se midió cada lectura (`null` = sin medir) a la edad que tiene AHORA. */
export function edadesDeLecturas(
    medidas: Readonly<Record<string, number | null>>,
    ahoraMs: number = Date.now(),
): Record<string, EdadDeLectura> {
    return Object.fromEntries(
        Object.entries(medidas).map(([nombre, t]) => [
            nombre,
            t === null ? { estado: "sin medir", edadMs: null } : { estado: "medido", edadMs: Math.max(0, ahoraMs - t) },
        ]),
    );
}
