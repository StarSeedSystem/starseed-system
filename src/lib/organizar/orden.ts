/**
 * CTL1128 · organizar · orden y plegado de secciones, guardados por aparato.
 *
 * Lógica PURA (sin DOM) + lectura/escritura en un almacén tipo localStorage que nunca lanza.
 * La usan `SeccionesAcomodables` (control entre neuronas, cerebros…) y cualquier lista que la persona reordene.
 */

/** Lo que se guarda por clave: el orden de los ids y qué secciones están abiertas. */
export interface Organizacion {
    orden: string[];
    abiertas: Record<string, boolean>;
}

/** Almacén mínimo (localStorage cumple). Se inyecta en las pruebas. */
export interface Almacen {
    getItem(clave: string): string | null;
    setItem(clave: string, valor: string): void;
    removeItem(clave: string): void;
}

/** PURA. Mueve `id` un puesto arriba (-1) o abajo (+1). Si no se puede, devuelve una copia igual. */
export function moverEnOrden(orden: readonly string[], id: string, delta: -1 | 1): string[] {
    const salida = [...orden];
    const i = salida.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= salida.length) return salida;
    [salida[i], salida[j]] = [salida[j], salida[i]];
    return salida;
}

/** PURA. Lleva `id` al puesto de `destino` (arrastrar y soltar). Ids desconocidos: copia igual. */
export function moverA(orden: readonly string[], id: string, destino: string): string[] {
    const salida = [...orden];
    const i = salida.indexOf(id);
    const j = salida.indexOf(destino);
    if (i < 0 || j < 0 || i === j) return salida;
    salida.splice(i, 1);
    salida.splice(j, 0, id);
    return salida;
}

/**
 * PURA. Reconcilia un orden guardado con los ids que existen hoy: conserva el orden guardado de los que siguen,
 * descarta los que ya no existen y añade los nuevos detrás de su vecino anterior por defecto.
 */
export function normalizarOrden(guardado: unknown, ids: readonly string[]): string[] {
    const validos = new Set(ids);
    const base: string[] = [];
    if (Array.isArray(guardado)) {
        for (const x of guardado) if (typeof x === "string" && validos.has(x) && !base.includes(x)) base.push(x);
    }
    ids.forEach((id, k) => {
        if (base.includes(id)) return;
        const anterior = ids
            .slice(0, k)
            .reverse()
            .find((x) => base.includes(x));
        if (anterior === undefined) base.splice(0, 0, id);
        else base.splice(base.indexOf(anterior) + 1, 0, id);
    });
    return base;
}

/** PURA. ¿El orden es distinto del orden por defecto? (para enseñar «Restablecer orden»). */
export function ordenCambiado(orden: readonly string[], porDefecto: readonly string[]): boolean {
    if (orden.length !== porDefecto.length) return true;
    return orden.some((x, i) => x !== porDefecto[i]);
}

/** PURA. Interpreta lo guardado (texto JSON) sin fiarse de su forma. */
export function interpretarOrganizacion(crudo: string | null): Organizacion | null {
    if (!crudo) return null;
    try {
        const d: unknown = JSON.parse(crudo);
        if (!d || typeof d !== "object" || Array.isArray(d)) return null;
        const o = d as { orden?: unknown; abiertas?: unknown };
        const orden = Array.isArray(o.orden) ? o.orden.filter((x): x is string => typeof x === "string").slice(0, 200) : [];
        const abiertas: Record<string, boolean> = {};
        if (o.abiertas && typeof o.abiertas === "object" && !Array.isArray(o.abiertas)) {
            for (const [k, v] of Object.entries(o.abiertas as Record<string, unknown>)) if (typeof v === "boolean") abiertas[k] = v;
        }
        return { orden, abiertas };
    } catch {
        return null;
    }
}

function almacenPorDefecto(): Almacen | null {
    try {
        if (typeof window === "undefined" || !window.localStorage) return null;
        return window.localStorage;
    } catch {
        return null;
    }
}

/** Lee la organización guardada para `clave`. Nunca lanza: sin almacén o con datos rotos devuelve null. */
export function leerOrganizacion(clave: string, almacen: Almacen | null = almacenPorDefecto()): Organizacion | null {
    if (!almacen) return null;
    try {
        return interpretarOrganizacion(almacen.getItem(clave));
    } catch {
        return null;
    }
}

/** Guarda la organización. Nunca lanza (modo privado, cuota llena…): devuelve si se pudo. */
export function guardarOrganizacion(clave: string, datos: Organizacion, almacen: Almacen | null = almacenPorDefecto()): boolean {
    if (!almacen) return false;
    try {
        almacen.setItem(clave, JSON.stringify({ orden: datos.orden, abiertas: datos.abiertas }));
        return true;
    } catch {
        return false;
    }
}

/** Borra lo guardado (para «Restablecer orden»). Nunca lanza. */
export function borrarOrganizacion(clave: string, almacen: Almacen | null = almacenPorDefecto()): boolean {
    if (!almacen) return false;
    try {
        almacen.removeItem(clave);
        return true;
    } catch {
        return false;
    }
}
