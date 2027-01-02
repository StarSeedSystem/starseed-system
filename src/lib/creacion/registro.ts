// src/lib/creacion/registro.ts
// Registro único de herramientas de creación de StarSeed OS.
// Módulo puro: sin red, sin disco, sin node:*.

import { entityCreationOptions } from "@/lib/entity-kinds";
import { ESCENAS_GUIADAS, rutaEscena } from "./escenas-guiadas";

export type OrigenCreacion = "os" | "biblioteca" | "cuenta" | "nodo-publico";
export type VisibilidadCreacion = "privada" | "publica" | "malla";

export interface HerramientaCreacion {
    readonly id: string;
    readonly nombre: string;
    readonly icono: string;
    readonly area: string;
    readonly ruta: string;
    readonly ventana: boolean;
    readonly origen: OrigenCreacion;
    readonly visibilidad: VisibilidadCreacion;
}

let extraHerramientas: HerramientaCreacion[] = [];

const DEFAULT_HERRAMIENTAS: readonly HerramientaCreacion[] = [
    { id: "lienzo", nombre: "Lienzo Universal", icono: "Sparkles", area: "lienzo", ruta: "/crear?area=lienzo", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "editor", nombre: "Editor Universal", icono: "Pencil", area: "editor", ruta: "/crear?area=editor", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "fragua", nombre: "Fragua de Widgets", icono: "Hammer", area: "fragua", ruta: "/crear?area=fragua", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "pizarras", nombre: "Pizarras", icono: "Presentation", area: "pizarras", ruta: "/crear?area=pizarras", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "publicar", nombre: "Zona de Publicación", icono: "Send", area: "publicar", ruta: "/crear?area=publicar", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "estudio", nombre: "Estudio de Diseño", icono: "Palette", area: "estudio", ruta: "/estudio", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "design-canvas", nombre: "Design Canvas", icono: "Layout", area: "estudio", ruta: "/design-canvas", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "pizarra", nombre: "Pizarra Individual", icono: "Presentation", area: "pizarras", ruta: "/pizarra", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "pizarras", nombre: "Pizarras Abiertas", icono: "Presentation", area: "pizarras", ruta: "/pizarras", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "protomolecula", nombre: "Protomolécula", icono: "Cpu", area: "protomolecula", ruta: "/protomolecula", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "escena", nombre: "Escena 3D", icono: "Box", area: "escena", ruta: "/escena", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "tabla", nombre: "Tabla de Datos", icono: "Table", area: "tabla", ruta: "/tabla", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "documento", nombre: "Documento Colaborativo", icono: "FileText", area: "documento", ruta: "/documento/nuevo", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "presentacion", nombre: "Presentación", icono: "FileSpreadsheet", area: "presentacion", ruta: "/presentacion/nueva", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "convertir", nombre: "Convertidor", icono: "RefreshCw", area: "convertir", ruta: "/convertir", ventana: true, origen: "os", visibilidad: "publica" },
    // La habilidad «Humanizar texto» vive en el chat de Astraura (`chat-herramientas.ts`): se abre allí.
    { id: "humanizar-texto", nombre: "Humanizar texto con Astraura", icono: "Sparkles", area: "documento", ruta: "/agent/chat", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "publicar-rapido", nombre: "Publicación Rápida", icono: "Send", area: "publicar", ruta: "/publicar", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "video-ia", nombre: "Vídeo con IA (Wan2.2)", icono: "Video", area: "video", ruta: "/habilidades#generar-video", ventana: true, origen: "os", visibilidad: "publica" },
    // Se pide en el chat de Astraura: reparte entre los motores de imagen que tengas listos (`imagenes/plan.ts`).
    { id: "imagen-ia", nombre: "Imagen con IA (cartel, portada, infografía)", icono: "Palette", area: "imagen", ruta: "/agent/chat", ventana: true, origen: "os", visibilidad: "publica" },
    { id: "publish", nombre: "Publicación Externa", icono: "Share2", area: "publicar", ruta: "/publish", ventana: true, origen: "os", visibilidad: "publica" },
    // Cada técnica abre el chat de Astraura con su petición ya escrita (escenas-guiadas.ts).
    ...ESCENAS_GUIADAS.map((e): HerramientaCreacion => ({
        id: e.id, nombre: e.nombre, icono: "Sparkles", area: e.medio === "texto" ? "documento" : "escena",
        ruta: rutaEscena(e.id), ventana: true, origen: "os", visibilidad: "publica",
    })),
];

export function herramientas(): HerramientaCreacion[] {
    const entityTools: HerramientaCreacion[] = entityCreationOptions().map((opt) => ({
        id: `entidad-${opt.key}`,
        nombre: opt.label,
        icono: "Layers",
        area: "entidades",
        ruta: opt.href ?? `/crear?createEntity=${opt.createEntity ?? "page"}`,
        ventana: true,
        origen: "os" as const,
        visibilidad: "publica" as const,
    }));
    return [...DEFAULT_HERRAMIENTAS, ...entityTools, ...extraHerramientas];
}

export function porArea(area: string): HerramientaCreacion[] {
    return herramientas().filter((h) => h.area.toLowerCase() === area.toLowerCase());
}

export function buscar(texto: string): HerramientaCreacion[] {
    const q = texto.toLowerCase();
    return herramientas().filter(
        (h) => h.nombre.toLowerCase().includes(q) || h.id.toLowerCase().includes(q)
    );
}

export function registrar(h: HerramientaCreacion): void {
    extraHerramientas.push(h);
}

export function rutaDe(id: string): string | undefined {
    const found = herramientas().find((h) => h.id.toLowerCase() === id.toLowerCase());
    return found?.ruta;
}
