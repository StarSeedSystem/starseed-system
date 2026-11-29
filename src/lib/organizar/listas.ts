/**
 * CTL1128 · organizar · listas ordenables: criterio de orden elegible, filtro de texto y agrupación de repetidos.
 * PURA: sin DOM, sin red, sin almacenamiento. La usan `ListaOrdenable` y `TarjetaAparato` (control entre neuronas, cerebros…).
 */

/** Lo mínimo que necesita un elemento para ordenarse, filtrarse y agruparse. */
export interface ElementoOrdenable {
    id: string;
    nombre: string;
    /** Rango del estado: menor = más arriba (p. ej. 0 conectada, 1 pendiente, 2 sin conexión). */
    estado?: number;
    /** Epoch ms de la última vez que se vio / de la fecha que manda (aceptado desde, creado…). */
    visto?: number;
    sistema?: string;
    /** Texto extra por el que también se puede buscar (código, id…). */
    buscar?: string;
}

export type CriterioOrden = "nombre" | "estado" | "visto" | "sistema";

export const TEXTO_CRITERIO: Record<CriterioOrden, string> = {
    nombre: "Nombre",
    estado: "Estado",
    visto: "Última vez",
    sistema: "Sistema",
};

/** PURA. Minúsculas y sin acentos, para comparar y buscar como lo haría una persona. */
export function normalizarTexto(t: string | undefined | null): string {
    return (t ?? "")
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .toLowerCase()
        .replace(/\s+/g, " ")
        .trim();
}

const porNombre = <T extends ElementoOrdenable>(a: T, b: T) => a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base", numeric: true }) || a.id.localeCompare(b.id);

/**
 * PURA. Ordena sin tocar la lista original. «visto» va del más reciente al más antiguo; los que no tienen dato, al final.
 * «estado» va del rango menor al mayor; dentro de cada criterio desempata el nombre.
 */
export function ordenarElementos<T extends ElementoOrdenable>(elementos: readonly T[], criterio: CriterioOrden): T[] {
    const copia = [...elementos];
    switch (criterio) {
        case "estado":
            return copia.sort((a, b) => (a.estado ?? 99) - (b.estado ?? 99) || porNombre(a, b));
        case "visto":
            return copia.sort((a, b) => (b.visto ?? -Infinity) - (a.visto ?? -Infinity) || porNombre(a, b));
        case "sistema":
            return copia.sort((a, b) => {
                const sa = normalizarTexto(a.sistema);
                const sb = normalizarTexto(b.sistema);
                if (!sa !== !sb) return sa ? -1 : 1;
                return sa.localeCompare(sb, "es") || porNombre(a, b);
            });
        default:
            return copia.sort(porNombre);
    }
}

/** PURA. Filtra por nombre, sistema y texto extra; cada palabra escrita tiene que aparecer (sin importar acentos). */
export function filtrarElementos<T extends ElementoOrdenable>(elementos: readonly T[], texto: string): T[] {
    const palabras = normalizarTexto(texto).split(" ").filter(Boolean);
    if (!palabras.length) return [...elementos];
    return elementos.filter((e) => {
        const pajar = normalizarTexto(`${e.nombre} ${e.sistema ?? ""} ${e.buscar ?? ""}`);
        return palabras.every((p) => pajar.includes(p));
    });
}

export interface GrupoRepetidos<T> {
    /** Clave del grupo (normalizada). */
    clave: string;
    /** El más reciente: el que se enseña. */
    principal: T;
    /** Los demás del mismo grupo, del más reciente al más antiguo: van plegados. */
    repetidos: T[];
}

/**
 * PURA. Agrupa los elementos repetidos (misma clave; por defecto, el mismo nombre). En cada grupo el más reciente
 * (`visto` mayor) es el principal y el resto queda en `repetidos`. Los grupos conservan el orden de su primer elemento
 * en la lista recibida, así que primero se ordena y luego se agrupa.
 */
export function agruparRepetidos<T extends ElementoOrdenable>(elementos: readonly T[], claveDe: (e: T) => string = (e) => normalizarTexto(e.nombre)): GrupoRepetidos<T>[] {
    const grupos = new Map<string, T[]>();
    const orden: string[] = [];
    for (const e of elementos) {
        const k = claveDe(e) || e.id;
        if (!grupos.has(k)) {
            grupos.set(k, []);
            orden.push(k);
        }
        grupos.get(k)!.push(e);
    }
    return orden.map((k) => {
        const miembros = [...grupos.get(k)!].sort((a, b) => (b.visto ?? -Infinity) - (a.visto ?? -Infinity));
        return { clave: k, principal: miembros[0], repetidos: miembros.slice(1) };
    });
}

/** PURA. Ordena, filtra y agrupa en un solo paso (lo que pinta `ListaOrdenable`). */
export function prepararLista<T extends ElementoOrdenable>(
    elementos: readonly T[],
    opciones: { criterio: CriterioOrden; filtro?: string; agrupar?: boolean | ((e: T) => string) },
): GrupoRepetidos<T>[] {
    const filtrados = filtrarElementos(elementos, opciones.filtro ?? "");
    const ordenados = ordenarElementos(filtrados, opciones.criterio);
    if (!opciones.agrupar) return ordenados.map((e) => ({ clave: e.id, principal: e, repetidos: [] }));
    return agruparRepetidos(ordenados, typeof opciones.agrupar === "function" ? opciones.agrupar : undefined);
}

function dosCifras(n: number): string {
    return String(n).padStart(2, "0");
}

/**
 * PURA. «Última vez» en palabras: «ahora», «hace 5 min», «hoy a las 09:23», «ayer a las 20:10», «12/11/2026».
 * La hora se escribe en la zona del aparato (como el resto de la interfaz).
 */
export function textoVisto(ms: number | undefined | null, ahora: number = Date.now()): string {
    if (ms === undefined || ms === null || !Number.isFinite(ms) || ms <= 0) return "Sin datos";
    const dif = ahora - ms;
    if (dif < 60_000 && dif > -60_000) return "Ahora";
    if (dif > 0 && dif < 60 * 60_000) return `Hace ${Math.round(dif / 60_000)} min`;
    const f = new Date(ms);
    const h = new Date(ahora);
    const hora = `${dosCifras(f.getHours())}:${dosCifras(f.getMinutes())}`;
    const mismoDia = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
    if (mismoDia(f, h)) return `Hoy a las ${hora}`;
    const ayer = new Date(ahora - 24 * 60 * 60_000);
    if (mismoDia(f, ayer)) return `Ayer a las ${hora}`;
    return `${dosCifras(f.getDate())}/${dosCifras(f.getMonth() + 1)}/${f.getFullYear()}`;
}
