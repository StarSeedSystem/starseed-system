/**
 * Habilidades que de verdad aplican a un tipo de archivo (modelo PURO: sin node, sin red).
 *
 * Criterio (honesto, sin inventar afinidades): una habilidad aplica a una clase de archivo SOLO si lo que ella
 * misma declara en el catálogo (`meta.category`, `meta.tags`, `meta.toolset` y `meta.triggers`) contiene alguna
 * palabra del vocabulario de esa clase. No se mira el nombre ni la descripción libre: eso sería adivinar.
 *  - Una habilidad sin ninguna de esas etiquetas es «sin clasificar»: no se puede decidir, y no se incluye.
 *  - Si ninguna habilidad del catálogo trae etiquetas, o ninguna declara servir a esa clase, o la clase es «otro»,
 *    se devuelven TODAS y un `motivo` que lo dice (nunca una lista vacía fingida ni una afinidad inventada).
 */
import type { TipoArchivo } from "./espacio-canal";

export const CLASES_ARCHIVO: TipoArchivo[] = ["texto", "codigo", "imagen", "video", "audio", "3d", "otro"];

export const NOMBRE_CLASE: Record<TipoArchivo, string> = {
    texto: "texto", codigo: "código", imagen: "imagen", video: "vídeo", audio: "audio", "3d": "3D", otro: "otro tipo",
};

/** ¿Es una clase de archivo válida (la que llega por `?tipo=`)? */
export function esClaseArchivo(v: unknown): v is TipoArchivo {
    return typeof v === "string" && (CLASES_ARCHIVO as string[]).includes(v);
}

/** Palabras (ya normalizadas: minúsculas y sin tildes) que, en una etiqueta del catálogo, indican esa clase. */
export const VOCABULARIO_CLASE: Record<TipoArchivo, string[]> = {
    texto: ["texto", "text", "documento", "documentos", "document", "markdown", "escritura", "writing", "redaccion", "docs", "notas", "notes"],
    codigo: ["codigo", "code", "coding", "desarrollo", "development", "programacion", "programming", "dev", "software", "typescript", "python"],
    imagen: ["imagen", "imagenes", "image", "images", "ilustracion", "foto", "fotografia", "grafico", "graficos", "diseno", "design"],
    video: ["video", "videos", "animacion", "animation", "motion", "edicion-de-video"],
    audio: ["audio", "voz", "voice", "musica", "music", "sonido", "sound", "tts", "podcast"],
    "3d": ["3d", "modelado", "mesh", "escena3d", "glb", "gltf", "blender"],
    otro: [],
};

/** Lo mínimo que se lee de una habilidad (la `Ability` del hub lo cumple tal cual). */
export interface HabilidadCatalogada {
    kind?: string;
    ref?: string;
    name?: string;
    meta?: Record<string, unknown>;
}

export interface HabilidadesDeTipo<T> {
    habilidades: T[];
    /** `true` si se filtró de verdad; `false` si se devuelven todas por falta de información. */
    filtrado: boolean;
    /** Por qué no se pudo filtrar, o qué quedó fuera por no estar clasificado. */
    motivo?: string;
    /** Cuántas habilidades del catálogo no declaran ninguna etiqueta. */
    sinClasificar: number;
}

function normalizar(t: string): string {
    return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Etiquetas declaradas por la habilidad, partidas en palabras normalizadas. */
export function etiquetasDeclaradas(h: HabilidadCatalogada): string[] {
    const m = h.meta ?? {};
    const crudas: unknown[] = [m.category, m.toolset];
    for (const lista of [m.tags, m.triggers]) if (Array.isArray(lista)) crudas.push(...lista);
    const fuera: string[] = [];
    for (const c of crudas) {
        if (typeof c !== "string" || !c.trim()) continue;
        const n = normalizar(c.trim());
        fuera.push(n);
        for (const p of n.split(/[^a-z0-9]+/)) if (p) fuera.push(p);
    }
    return fuera;
}

export function habilidadesPorTipo<T extends HabilidadCatalogada>(clase: TipoArchivo, catalogo: T[]): HabilidadesDeTipo<T> {
    const etiquetadas = catalogo.map((h) => ({ h, e: etiquetasDeclaradas(h) }));
    const sinClasificar = etiquetadas.filter((x) => x.e.length === 0).length;
    const todas = (motivo: string): HabilidadesDeTipo<T> => ({ habilidades: [...catalogo], filtrado: false, motivo, sinClasificar });
    if (catalogo.length === 0) return { habilidades: [], filtrado: false, motivo: "El catálogo de habilidades está vacío o aún no cargó.", sinClasificar: 0 };
    const vocab = VOCABULARIO_CLASE[clase];
    if (vocab.length === 0) return todas("«Otro tipo» no tiene afinidades en el catálogo: se muestran todas las habilidades.");
    if (sinClasificar === catalogo.length) return todas("El catálogo no declara categorías ni etiquetas en sus habilidades: no se puede decidir cuáles aplican, así que se muestran todas.");
    const aplican = etiquetadas.filter((x) => x.e.some((t) => vocab.includes(t))).map((x) => x.h);
    if (aplican.length === 0) return todas(`Ninguna habilidad del catálogo declara servir a archivos de ${NOMBRE_CLASE[clase]}: se muestran todas.`);
    return {
        habilidades: aplican,
        filtrado: true,
        sinClasificar,
        motivo: sinClasificar > 0 ? `${sinClasificar} habilidad(es) no declaran categoría ni etiquetas y quedan fuera del filtro; con «Ver todas» aparecen.`: undefined,
    };
}
