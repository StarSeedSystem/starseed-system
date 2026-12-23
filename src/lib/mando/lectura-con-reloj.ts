/**
 * Lectura con reloj propio por medidor lento.
 *
 * Devuelve lo último bueno con su edad y refresca por detrás.
 * Una sola lectura en vuelo por nombre; abandona la que no vuelva.
 * Primera vez sin dato previo: espera topeMs y dice "sin medir", nunca 0.
 */
export interface OpcionesLecturaConReloj {
    frescoMs: number;
    topeMs: number;
    abandonoMs: number;
}

export interface LecturaConRelojResultado<T> {
    datos: T | "sin medir";
    edadMs: number;
    obsoleto: boolean;
}

export function lecturaConReloj<T>(
    _nombre: string,
    leer: () => Promise<T>,
    opciones: OpcionesLecturaConReloj,
    ahora: () => number,
): {
    obtener(): Promise<LecturaConRelojResultado<T>>;
    sembrar(datos: T, t: number): void;
} {
    const { frescoMs, topeMs, abandonoMs } = opciones;

    let p: Promise<T | null> | null = null;
    let desde = 0;
    let ultimo: { datos: T; t: number } | null = null;

    function sembrar(datos: T, t: number): void {
        if (!ultimo || t >= ultimo.t) {
            ultimo = { datos, t };
        }
    }

    async function obtener(): Promise<LecturaConRelojResultado<T>> {
        const ah = ahora();
        const u = ultimo;

        // Dato fresco: devolver sin leer
        if (u && ah - u.t < frescoMs) {
            return { datos: u.datos, edadMs: ah - u.t, obsoleto: false };
        }

        // Arrancar lectura si no hay una en vuelo o si la en vuelo pasó abandonoMs
        if (!p || ah - desde > abandonoMs) {
            const nuevoDesde = ah;
            const promesa = (async (): Promise<T | null> => {
                try {
                    const datos = await leer();
                    if (!ultimo || nuevoDesde >= ultimo.t) {
                        ultimo = { datos, t: ahora() };
                    }
                    return datos;
                } catch {
                    return null;
                } finally {
                    if (p === promesa) p = null;
                }
            })();
            p = promesa;
            desde = nuevoDesde;
        }

        const promesaActual = p as Promise<T | null>;

        // Sin dato previo: esperar topeMs como máximo
        if (!u) {
            const carrera = Promise.race([
                promesaActual,
                new Promise<"__tope__">((res) => setTimeout(() => res("__tope__"), topeMs)),
            ]);
            const r = await carrera;
            const ahoraDespues = ahora();
            if (r !== "__tope__" && r !== null) {
                return { datos: r, edadMs: 0, obsoleto: false };
            }
            return { datos: "sin medir", edadMs: ahoraDespues - desde, obsoleto: true };
        }

        // Con dato previo rancio: esperar topeMs, devolver viejo con obsoleto
        const viejo = u;
        const carrera = Promise.race([
            promesaActual,
            new Promise<"__tope__">((res) => setTimeout(() => res("__tope__"), topeMs)),
        ]);
        const r = await carrera;
        if (r !== "__tope__" && r !== null) {
            return { datos: r, edadMs: 0, obsoleto: false };
        }
        return { datos: viejo.datos, edadMs: ahora() - viejo.t, obsoleto: true };
    }

    return { obtener, sembrar };
}
