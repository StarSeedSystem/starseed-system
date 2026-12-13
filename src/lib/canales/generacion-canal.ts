/**
 * IDE de generación del canal (modelo puro, sin node, sin red).
 * Qué herramientas de creación y edición EXISTEN de verdad para una etapa o un archivo, y cómo se pide al director
 * del canal «N variaciones». No genera nada: las herramientas se abren en su propia página y las variaciones las
 * escribe el director del canal. Lo de pago (Higgsfield) solo con aprobación de Maggasukha.
 */
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import type { EtapaProduccion } from "@/lib/library/store";
import {
    herramientasParaFormato,
    herramientasParaSuperficie,
    type FormatoCreativo,
} from "@/lib/library/puente-herramientas-creativas";
import type { IdCanalEspacio } from "@/lib/canales/espacio-canal";

export type MedioGeneracion = "en el aparato" | "en la nube" | "con aprobación";

export interface HerramientaGeneracion {
    id: string;
    nombre: string;
    /** Qué hace, en llano. */
    para: string;
    /** Ruta interna del OS (o `/library?q=…`). Nunca una ruta que no exista. */
    enlace: string;
    /** `true` solo si la página de destino lee de verdad el archivo. Hoy ninguna lo lee: se dice la verdad en la tarjeta. */
    llevaElArchivo: boolean;
    requiereAprobacion?: boolean;
    medio: MedioGeneracion;
}

/** Formatos de herramientas de diseño abierto por etapa (los mismos que usa la barra de herramientas del canal). */
export const FORMATOS_POR_ETAPA: Partial<Record<EtapaProduccion, readonly FormatoCreativo[]>> = {
    "04-bocetos-3d": ["vector"],
    "05-referencias": ["pizarra"],
    "06-assets": ["raster", "vector"],
    "07-higgsfield": ["3d", "video"],
    "08-montaje": ["video", "timeline"],
    "09-publicacion": ["video", "audio", "color-lut"],
};

export const VARIACIONES_MIN = 1;
export const VARIACIONES_MAX = 6;
export const VARIACIONES_POR_DEFECTO = 3;

interface HerramientaOS extends HerramientaGeneracion {
    /** Etapas donde sirve (vacío = todas). */
    etapas?: readonly EtapaProduccion[];
    /** Formatos de archivo donde sirve (vacío = cualquiera). */
    formatos?: readonly FormatoCreativo[];
}

/** Rutas del OS: cada una tiene su `page.tsx` en `src/app` (lo comprueba una prueba). */
export const HERRAMIENTAS_OS: readonly HerramientaOS[] = [
    {
        id: "estudio", nombre: "Estudio de diseño", enlace: "/estudio", llevaElArchivo: false, medio: "en el aparato",
        para: "Dibuja y edita piezas 2D y modelos 3D.",
        etapas: ["02-storyboard", "04-bocetos-3d", "05-referencias", "06-assets"],
        formatos: ["vector", "raster", "3d"],
    },
    {
        id: "lienzo", nombre: "Lienzo del Centro de Creación", enlace: "/crear?area=lienzo", llevaElArchivo: false, medio: "en el aparato",
        para: "Lienzo libre para componer una pieza gráfica.",
        etapas: ["02-storyboard", "04-bocetos-3d", "05-referencias", "06-assets", "09-publicacion"],
        formatos: ["vector", "raster", "pizarra"],
    },
    {
        id: "imaginacion", nombre: "Imaginación", enlace: "/imaginacion", llevaElArchivo: false, medio: "en el aparato",
        para: "Genera imágenes y vídeo con la IA local de Astraura.",
        etapas: ["02-storyboard", "04-bocetos-3d", "05-referencias", "06-assets", "07-higgsfield", "09-publicacion"],
        formatos: ["raster", "video"],
    },
    {
        id: "medios", nombre: "Generación de medios (Habilidades)", enlace: "/habilidades", llevaElArchivo: false, medio: "en la nube",
        para: "Panel de medios de la Biblioteca: por defecto usa un servicio gratis en la nube (también HF, AUTOMATIC1111 o ComfyUI si los tienes).",
        etapas: ["04-bocetos-3d", "05-referencias", "06-assets", "09-publicacion"],
        formatos: ["raster", "video", "audio"],
    },
    {
        id: "voces", nombre: "Estudio de voces", enlace: "/voces", llevaElArchivo: false, medio: "en el aparato",
        para: "Crea locuciones y voces para la pieza.",
        etapas: ["01-guion", "06-assets", "08-montaje", "09-publicacion"],
        formatos: ["audio"],
    },
    {
        id: "pizarras", nombre: "Pizarras", enlace: "/pizarras", llevaElArchivo: false, medio: "en el aparato",
        para: "Pizarra para ordenar referencias e ideas.",
        etapas: ["02-storyboard", "03-plan-escenas", "05-referencias"],
        formatos: ["pizarra"],
    },
    {
        id: "protomolecula", nombre: "Protomolécula", enlace: "/protomolecula", llevaElArchivo: false, medio: "en el aparato",
        para: "Catálogo de átomos de creación y edición audiovisual y 3D.",
    },
];

const HIGGSFIELD: HerramientaGeneracion = {
    id: "higgsfield", nombre: "Higgsfield", enlace: "/metagenesis", llevaElArchivo: false, requiereAprobacion: true,
    medio: "con aprobación",
    para: "Vídeo e imagen de pago: se prepara como propuesta (pestaña Higgsfield de Genesis) y solo se genera con la palabra de Maggasukha.",
};

const ETAPAS_HIGGSFIELD: readonly EtapaProduccion[] = ["03-plan-escenas", "07-higgsfield"];

const EXTENSIONES: Record<string, FormatoCreativo> = {
    svg: "vector", ai: "vector",
    png: "raster", jpg: "raster", jpeg: "raster", webp: "raster", gif: "raster", psd: "raster", kra: "raster",
    blend: "3d", glb: "3d", gltf: "3d", obj: "3d", fbx: "3d",
    mp4: "video", mov: "video", webm: "video", mkv: "video",
    otio: "timeline", kdenlive: "timeline",
    wav: "audio", mp3: "audio", flac: "audio", ogg: "audio", m4a: "audio",
    excalidraw: "pizarra", tldraw: "pizarra",
    cube: "color-lut", "3dl": "color-lut",
};

/** Formato creativo de un archivo según su extensión, o `null` si no se reconoce. PURA. */
export function formatoDe(ruta: string | null | undefined): FormatoCreativo | null {
    if (!ruta) return null;
    const nombre = ruta.replace(/\\/g, "/").split("/").pop() ?? "";
    const punto = nombre.lastIndexOf(".");
    if (punto <= 0) return null;
    return EXTENSIONES[nombre.slice(punto + 1).toLowerCase()] ?? null;
}

/** Etapa de producción de una ruta: la carpeta `NN-etapa` (o solo `NN`) → su etapa de `ETAPAS_PRODUCCION`. PURA. */
export function etapaDe(ruta: string | null | undefined): EtapaProduccion | null {
    if (!ruta) return null;
    for (const segmento of ruta.replace(/\\/g, "/").split("/")) {
        const m = /^(\d{2})(?:[-_ .]|$)/.exec(segmento.trim());
        if (!m) continue;
        const etapa = ETAPAS_PRODUCCION.find((e) => e.startsWith(`${m[1]}-`));
        if (etapa) return etapa;
    }
    return null;
}

/**
 * Herramientas REALES para lo elegido. Con archivo de formato conocido, las de ese formato; si no, las de la etapa;
 * sin nada (todo el canal), las generales del OS. PURA.
 */
export function herramientasPara(
    canal: IdCanalEspacio,
    archivo: string | null | undefined,
    etapa: EtapaProduccion | null | undefined,
): HerramientaGeneracion[] {
    const et = etapa ?? etapaDe(archivo);
    const fmt = formatoDe(archivo);
    const audiovisual = canal === "audiovisual";
    const salida: HerramientaGeneracion[] = [];

    for (const h of HERRAMIENTAS_OS) {
        const sirve =
            fmt ? !h.formatos || h.formatos.includes(fmt)
            : et ? !h.etapas || h.etapas.includes(et)
            : true;
        if (!sirve) continue;
        salida.push({
            id: h.id, nombre: h.nombre, para: h.para, enlace: h.enlace, llevaElArchivo: h.llevaElArchivo, medio: h.medio,
        });
    }

    // Herramientas de diseño abierto (Inkscape, Krita, Blender…): por formato del archivo o por etapa; se buscan en la Biblioteca.
    const formatos: readonly FormatoCreativo[] = fmt ? [fmt] : et ? FORMATOS_POR_ETAPA[et] ?? [] : [];
    if (formatos.length > 0) {
        const metagenesis = new Set(herramientasParaSuperficie("metagenesis").map((h) => h.id));
        const vistos = new Set<string>();
        for (const f of formatos) {
            for (const h of herramientasParaFormato(f)) {
                if (!metagenesis.has(h.id) || vistos.has(h.id)) continue;
                vistos.add(h.id);
                salida.push({
                    id: h.id, nombre: h.nombre, enlace: `/library?q=${encodeURIComponent(h.nombre)}`, llevaElArchivo: false,
                    medio: "en el aparato",
                    para: "Herramienta abierta: se busca en la Biblioteca para instalarla o abrirla en tu aparato.",
                });
            }
        }
    }

    if (audiovisual && (!et || ETAPAS_HIGGSFIELD.includes(et))) salida.push({ ...HIGGSFIELD });
    return salida;
}

/** Acota N al rango permitido (1–6); lo que no es número vale 3. PURA. */
export function acotarVariaciones(n: unknown): number {
    const v = typeof n === "number" ? n : Number(n);
    if (!Number.isFinite(v)) return VARIACIONES_POR_DEFECTO;
    return Math.min(VARIACIONES_MAX, Math.max(VARIACIONES_MIN, Math.round(v)));
}

export interface PeticionVariaciones {
    n: number;
    ruta?: string | null;
    etapa?: string | null;
    objetivo?: string | null;
    herramienta?: string | null;
    canal?: IdCanalEspacio;
}

/**
 * El mensaje para el director del canal. El director audiovisual lee el número de «N variaciones» / «N versiones»
 * (`variaciones_pedidas` en `director_audiovisual.py`), por eso el número va primero y con esa palabra. PURA.
 */
export function textoVariaciones(p: PeticionVariaciones): string {
    const n = acotarVariaciones(p.n);
    const palabra = n === 1 ? "variación" : "variaciones";
    const verbo = (p.canal ?? "audiovisual") === "audiovisual" ? "Haz" : "Propón";
    const ruta = (p.ruta ?? "").trim().slice(0, 300);
    const etapa = (p.etapa ?? "").trim().slice(0, 60);
    const herramienta = (p.herramienta ?? "").trim().slice(0, 80);
    const objetivo = (p.objetivo ?? "").trim().replace(/\s+/g, " ").slice(0, 600);
    let t = `${verbo} ${n} ${palabra} de ${ruta ? `\`${ruta}\`` : "lo que produce este canal"}`;
    if (etapa) t += ` (etapa ${etapa})`;
    if (herramienta) t += ` con ${herramienta}`;
    t += objetivo ? `: ${objetivo}` : ".";
    return t;
}
