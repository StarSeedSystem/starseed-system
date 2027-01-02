// StarSeed OS — Centro de Creación · Herramientas nativas de la Biblioteca
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤120 líneas.

export type AreaCentroCreacion = "diseno" | "foto" | "video" | "audio" | "3d" | "pizarras";
export type ModoAperturaNativa = "web-incrustada" | "lanzador-nativo" | "cli-servidor";

export interface HerramientaNativa {
  readonly id: string;
  readonly nombre: string;
  readonly areas: readonly AreaCentroCreacion[];
  readonly modoApertura: ModoAperturaNativa;
  readonly instalada: boolean;
  readonly fichaBiblioteca: string;
}

export const HERRAMIENTAS_NATIVAS: readonly HerramientaNativa[] = [
  {
    id: "inkscape",
    nombre: "Inkscape",
    areas: ["diseno"],
    modoApertura: "web-incrustada",
    instalada: false,
    fichaBiblioteca: "inkscape",
  },
  {
    id: "penpot",
    nombre: "Penpot",
    areas: ["diseno", "pizarras"],
    modoApertura: "web-incrustada",
    instalada: false,
    fichaBiblioteca: "penpot",
  },
  {
    id: "krita",
    nombre: "Krita",
    areas: ["foto"],
    modoApertura: "lanzador-nativo",
    instalada: false,
    fichaBiblioteca: "krita",
  },
  {
    id: "blender",
    nombre: "Blender",
    areas: ["3d", "video"],
    modoApertura: "lanzador-nativo",
    instalada: false,
    fichaBiblioteca: "blender",
  },
  {
    id: "kdenlive",
    nombre: "Kdenlive",
    areas: ["video"],
    modoApertura: "lanzador-nativo",
    instalada: false,
    fichaBiblioteca: "kdenlive",
  },
  {
    id: "olive",
    nombre: "Olive",
    areas: ["video"],
    modoApertura: "lanzador-nativo",
    instalada: false,
    fichaBiblioteca: "olive",
  },
  {
    id: "natron",
    nombre: "Natron",
    areas: ["video"],
    modoApertura: "lanzador-nativo",
    instalada: false,
    fichaBiblioteca: "natron",
  },
  {
    id: "opentimelineio",
    nombre: "OpenTimelineIO",
    areas: ["video"],
    modoApertura: "cli-servidor",
    instalada: false,
    fichaBiblioteca: "opentimelineio",
  },
  {
    id: "hyperframes",
    nombre: "HyperFrames",
    areas: ["video"],
    modoApertura: "cli-servidor",
    instalada: false,
    fichaBiblioteca: "hyperframes",
  },
  {
    id: "ffmpeg",
    nombre: "FFmpeg",
    areas: ["video", "audio"],
    modoApertura: "cli-servidor",
    instalada: false,
    fichaBiblioteca: "ffmpeg",
  },
  {
    id: "audacity",
    nombre: "Audacity",
    areas: ["audio"],
    modoApertura: "lanzador-nativo",
    instalada: false,
    fichaBiblioteca: "audacity",
  },
  {
    id: "tldraw",
    nombre: "tldraw",
    areas: ["pizarras"],
    modoApertura: "web-incrustada",
    instalada: false,
    fichaBiblioteca: "tldraw",
  },
  {
    id: "excalidraw",
    nombre: "Excalidraw",
    areas: ["pizarras"],
    modoApertura: "web-incrustada",
    instalada: false,
    fichaBiblioteca: "excalidraw",
  },
  {
    id: "mengto-skills",
    nombre: "MengTo Skills",
    areas: ["3d", "diseno", "video"],
    modoApertura: "web-incrustada",
    instalada: false,
    fichaBiblioteca: "mengto-skills",
  },
] as const;

export function herramientasPorArea(area: AreaCentroCreacion): readonly HerramientaNativa[] {
  return HERRAMIENTAS_NATIVAS.filter((h) => h.areas.includes(area));
}

export function herramientasPorModoApertura(modo: ModoAperturaNativa): readonly HerramientaNativa[] {
  return HERRAMIENTAS_NATIVAS.filter((h) => h.modoApertura === modo);
}

export function buscarHerramientaNativa(texto: string): HerramientaNativa | undefined {
  const q = texto.toLowerCase();
  return HERRAMIENTAS_NATIVAS.find(
    (h) => h.id.toLowerCase() === q || h.nombre.toLowerCase().includes(q)
  );
}

type AjusteHerramienta = Record<string, unknown>;
const ajustesPorPersona = new Map<string, AjusteHerramienta>();

function claveAjuste(herramientaId: string, personaId: string): string {
  return `${herramientaId}|${personaId}`;
}

export function estaInstalada(herramientaId: string, personaId: string): boolean {
  return false;
}

export function registrarAjustePersona(
  herramientaId: string,
  personaId: string,
  ajuste: AjusteHerramienta
): void {
  const clave = claveAjuste(herramientaId, personaId);
  ajustesPorPersona.set(clave, ajuste);
}

export function obtenerAjustePersona(
  herramientaId: string,
  personaId: string
): AjusteHerramienta | undefined {
  const clave = claveAjuste(herramientaId, personaId);
  return ajustesPorPersona.get(clave);
}