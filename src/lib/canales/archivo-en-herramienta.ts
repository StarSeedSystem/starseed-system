/**
 * Abrir un archivo de un canal de producción DENTRO de una herramienta del OS (Protomolécula, Design canvas,
 * Pizarras, Habilidades…). Módulo PURO (lo importa el navegador: nada de `node:*`).
 *
 * Contrato del enlace: `/<herramienta>?canal=<id del canal>&ruta=<ruta del archivo>`. La herramienta lee los dos
 * parámetros con `refDesdeParametros`, pide el archivo por la misma puerta de siempre
 * (`/api/mando/canales/archivos`, solo en la MetaGenesis local) y dice a la vista lo que cargó o por qué no.
 * Nunca se finge una carga: si el archivo no llega, el estado es «error» con su motivo.
 */
import { esCanalEspacio, tipoDeArchivo, type IdCanalEspacio, type TipoArchivo } from "@/lib/canales/espacio-canal";

export interface RefArchivoCanal {
    canal: IdCanalEspacio;
    ruta: string;
}

export const TOPE_RUTA_REF = 600;
/** Lo que se sirve como imagen por `ver=bytes` (el SVG es texto: se abre como texto, no como bytes). */
export const EXTENSIONES_IMAGEN_BYTES: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    gif: "image/gif",
    avif: "image/avif",
};

/** El tipo de imagen servible de un nombre de archivo, o null. */
export function tipoImagenBytes(nombre: string): string | null {
    const ext = nombre.includes(".") ? nombre.slice(nombre.lastIndexOf(".") + 1).toLowerCase() : "";
    return EXTENSIONES_IMAGEN_BYTES[ext] ?? null;
}

/** Lee `?canal=&ruta=`. Devuelve null si falta algo o no es válido (la herramienta se abre como siempre). */
export function refDesdeParametros(q: { get(clave: string): string | null } | null | undefined): RefArchivoCanal | null {
    if (!q) return null;
    const canal = q.get("canal");
    const ruta = (q.get("ruta") ?? "").trim();
    if (!esCanalEspacio(canal) || !ruta || ruta.length > TOPE_RUTA_REF) return null;
    if (ruta.startsWith("/") || ruta.includes("\\") || ruta.includes("\0")) return null;
    if (ruta.split("/").some((parte) => parte === ".." || parte === "." || parte === "")) return null;
    return { canal, ruta };
}

export function parametrosDe(ref: RefArchivoCanal): string {
    return `canal=${encodeURIComponent(ref.canal)}&ruta=${encodeURIComponent(ref.ruta)}`;
}

/** El enlace que abre `base` (p. ej. "/protomolecula") con ese archivo del canal. Respeta lo que `base` ya lleve. */
export function enlaceHerramienta(base: string, ref: RefArchivoCanal): string {
    return `${base}${base.includes("?") ? "&" : "?"}${parametrosDe(ref)}`;
}

export function urlArchivo(ref: RefArchivoCanal): string {
    return `/api/mando/canales/archivos?${parametrosDe(ref)}&ver=archivo`;
}

export function urlBytes(ref: RefArchivoCanal): string {
    return `/api/mando/canales/archivos?${parametrosDe(ref)}&ver=bytes`;
}

/** Vuelta al canal del que salió el archivo. */
export function enlaceCanal(ref: RefArchivoCanal): string {
    return `/metagenesis?canal=${encodeURIComponent(ref.canal)}`;
}

export function nombreDe(ref: RefArchivoCanal): string {
    return ref.ruta.split("/").pop() ?? ref.ruta;
}

export type ArchivoCargado =
    | { estado: "cargando"; nombre: string }
    | { estado: "texto"; nombre: string; clase: TipoArchivo; texto: string; recortado: boolean }
    | { estado: "imagen"; nombre: string; url: string }
    | { estado: "binario"; nombre: string; clase: TipoArchivo; motivo: string }
    | { estado: "error"; nombre: string; motivo: string };

/**
 * PURA: qué hacer con la respuesta de `ver=archivo`. Una imagen servible pasa a «imagen» con la URL de sus bytes
 * (el navegador la pide aparte); el resto de binarios se dicen tal cual, sin inventar contenido.
 */
export function interpretarArchivo(status: number, cuerpo: unknown, ref: RefArchivoCanal): ArchivoCargado {
    const nombre = nombreDe(ref);
    const c = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
    if (status === 404 && typeof c.error !== "string") {
        return { estado: "error", nombre, motivo: "Los archivos de los canales solo se abren en la MetaGenesis de esta Mac (localhost)." };
    }
    if (status !== 200 || c.ok !== true) {
        return { estado: "error", nombre, motivo: typeof c.error === "string" ? c.error : `No se pudo abrir el archivo (respuesta ${status}).` };
    }
    const clase = (typeof c.clase === "string" ? c.clase : tipoDeArchivo(nombre)) as TipoArchivo;
    if (c.binario === true) {
        if (tipoImagenBytes(nombre)) return { estado: "imagen", nombre, url: urlBytes(ref) };
        return { estado: "binario", nombre, clase, motivo: "Este tipo de archivo no se abre aquí: ábrelo desde su carpeta o desde la Biblioteca." };
    }
    if (typeof c.texto !== "string") return { estado: "error", nombre, motivo: "El archivo llegó sin contenido." };
    return { estado: "texto", nombre, clase, texto: c.texto, recortado: c.recortado === true };
}
