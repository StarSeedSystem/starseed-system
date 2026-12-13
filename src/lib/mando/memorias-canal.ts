export type IdCanal = "principal" | "general" | "audiovisual" | "contactos";

export interface ArchivoMemoriaRecibo {
    ruta: string;
    titulo: string;
    tamano: number;
    actualizado: string;
    resumen: string;
    vinculos: string[];
    etiquetas: string[];
}

export interface EntradaMemoriaCanal {
    nivel: NivelPrioridad;
    archivos: ArchivoMemoriaRecibo[];
    total: number;
    tamanoTotal: number;
}

export type NivelPrioridad = "alma" | "ego" | "memoria" | "tareas" | "registros";

export const NIVELES_PRIORIDAD: NivelPrioridad[] = ["alma", "ego", "memoria", "tareas", "registros"];

export const RUTAS_NIVEL: Record<NivelPrioridad, string> = {
    alma: "soul",
    ego: "ego",
    memoria: "memory",
    tareas: "tasks",
    registros: "logs",
};

export interface ArchivoConRuta {
    ruta: string;
    tamano: number;
    actualizado: string;
    titulo: string;
    resumen: string;
    vinculos: string[];
    etiquetas: string[];
}

export function clasificarPorNivel(archivo: ArchivoConRuta, canal: IdCanal): NivelPrioridad {
    const ruta = archivo.ruta.toLowerCase();
    if (ruta.startsWith("starseed_memory_root/directores/")) return "ego";
    if (ruta.startsWith(`starseed_memory_root/${canal}/directores/`) || ruta.includes("/directores/")) return "ego";
    if (ruta.includes("/soul/")) return "alma";
    if (ruta.includes("/ego/")) return "ego";
    if (ruta.includes("/memory/") || ruta.startsWith("memory/")) return "memoria";
    if (ruta.includes("/tasks/") || ruta.includes("tareas")) return "tareas";
    if (ruta.includes("/logs/") || ruta.includes("logs.md")) return "registros";
    if (ruta.startsWith("starseed_memory_root/ola")) return "memoria";
    return "memoria";
}

export function ordenarPorPrioridad(archivos: ArchivoConRuta[], canal: IdCanal): ArchivoConRuta[] {
    const mapa = new Map<NivelPrioridad, ArchivoConRuta[]>();
    for (const nivel of NIVELES_PRIORIDAD) {
        mapa.set(nivel, []);
    }
    for (const a of archivos) {
        const nivel = clasificarPorNivel(a, canal);
        const bucket = mapa.get(nivel) ?? [];
        bucket.push(a);
        mapa.set(nivel, bucket);
    }
    const resultado: ArchivoConRuta[] = [];
    for (const nivel of NIVELES_PRIORIDAD) {
        const bucket = mapa.get(nivel) ?? [];
        bucket.sort((a, b) => (a.actualizado < b.actualizado ? 1 : a.actualizado > b.actualizado ? -1 : 0));
        resultado.push(...bucket);
    }
    return resultado;
}

export interface InformeCanal {
    canal: IdCanal;
    entradas: EntradaMemoriaCanal[];
    archivos: ArchivoConRuta[];
    totalArchivos: number;
    tamanoTotal: number;
}

export interface DetalleMemoriaCanal {
    ruta: string;
    titulo: string;
    tamano: number;
    actualizado: string;
    resumen: string;
    vinculos: string[];
    etiquetas: string[];
    textoCompleto: string;
}

export function agruparPorNivelYPrioridad(archivos: ArchivoConRuta[], canal: IdCanal = "principal"): EntradaMemoriaCanal[] {
    const mapa = new Map<NivelPrioridad, ArchivoConRuta[]>();
    for (const nivel of NIVELES_PRIORIDAD) {
        mapa.set(nivel, []);
    }
    for (const a of archivos) {
        const nivel = clasificarPorNivel(a, canal);
        const bucket = mapa.get(nivel) ?? [];
        bucket.push(a);
        mapa.set(nivel, bucket);
    }
    const entradas: EntradaMemoriaCanal[] = [];
    for (const nivel of NIVELES_PRIORIDAD) {
        const bucket = mapa.get(nivel) ?? [];
        const ordenados = bucket.sort((a, b) =>
            a.actualizado < b.actualizado ? 1 : a.actualizado > b.actualizado ? -1 : 0
        );
        const total = ordenados.length;
        const tamanoTotal = ordenados.reduce((s, a) => s + a.tamano, 0);
        entradas.push({
            nivel,
            archivos: ordenados.map((a) => ({
                ruta: a.ruta,
                titulo: a.titulo,
                tamano: a.tamano,
                actualizado: a.actualizado,
                resumen: a.resumen,
                vinculos: a.vinculos,
                etiquetas: a.etiquetas,
            })),
            total,
            tamanoTotal,
        });
    }
    return entradas;
}

export function filtrarPorCanal(archivos: ArchivoConRuta[], canal: IdCanal): ArchivoConRuta[] {
    if (canal === "principal") return archivos;
    return archivos.filter((a) =>
        a.ruta.includes(`/mando/${canal}/`) ||
        a.ruta.includes(`/canales/${canal}`) ||
        a.ruta.includes(`starseed_memory_root/${canal}/`)
    );
}

export function esRutaSegura(ruta: string): boolean {
    if (typeof ruta !== "string") return false;
    if (ruta.length === 0 || ruta.length > 512) return false;
    if (ruta.includes("\0")) return false;
    const normal = ruta.replace(/\\/g, "/");
    if (/^[a-zA-Z]:\//.test(normal)) return false;
    if (normal.startsWith("/")) return false;
    if (normal.split("/").some((seg) => seg === "." || seg === "..")) return false;
    if (ruta.includes("env") || ruta.includes(".key") || ruta.includes("token") || ruta.includes("secret")) return false;
    return true;
}

export interface FuenteMemoria {
    nombre: string;
    ruta: string;
    tipo: "soul" | "ego" | "memory" | "tareas" | "logs" | "agente" | "external";
    tamano: number;
    actualizado: string;
    resumen: string;
}

export function contarArchivos(arr: string[], extensiones: string[] = [".md", ".json"]): number {
    return arr.filter((ruta) => extensiones.includes(ruta.split(".").pop() ?? "")).length;
}

export function formatearTamano(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(1)} MB`;
}