"use server";

import type { EntityRef } from "@/lib/sync/entity-state";
import { currentUserRef } from "@/lib/sync/entity-state";
import { listLibrary, readLibrarySnapshot } from "./entity-library";
import { listPublicItems, type PublicCategory, type PublicItem } from "./public-catalog";
import type { CapaPersonal, ProduccionStarSeed, CategoriaProduccion, EstadoProduccion, EtapaProduccion, FaseProduccion, HistorialEntrada } from "./store";

export type { CapaPersonal, ProduccionStarSeed, CategoriaProduccion, EstadoProduccion, EtapaProduccion, FaseProduccion, HistorialEntrada };

export type CapaPersonalExtendida = CapaPersonal | "drive-fallback";

export type ProduccionStarSeedIndex = {
  casos: ProduccionStarSeed[];
  capa: CapaPersonalExtendida[];
  actualizado: string;
};

export const CATEGORIAS_PRODUCCION: CategoriaProduccion[] = [
  "peliculas",
  "explicativos",
  "redes",
  "identidad",
  "alcance",
  "banco-ideas",
];

export const ETAPAS_PRODUCCION: EtapaProduccion[] = [
  "00-ficha",
  "01-guion",
  "02-storyboard",
  "03-plan-escenas",
  "04-bocetos-3d",
  "05-referencias",
  "06-assets",
  "07-higgsfield",
  "08-montaje",
  "09-publicacion",
];

export const ETAPA_LABELS: string[] = [
  "Ficha y plan",
  "Guion",
  "Storyboard",
  "Plan de escenas",
  "Bocetos 3D",
  "Referencias",
  "Assets",
  "Higgsfield",
  "Montaje",
  "Publicación y difusión",
];

export const CATEGORIA_LABELS: string[] = [
  "Películas y ensayos",
  "Explicativos del OS y la marca",
  "Redes y piezas cortas",
  "Identidad y personajes",
  "Alcance y comunidad",
  "Banco de ideas",
];

export const ESTADO_LABELS: Record<EstadoProduccion, string> = {
  listo: "✅ Listo",
  "en-trabajo": "🔄 En marcha",
  "en-espera": "🟡 En espera",
  pausa: "⏸ Pausa",
  descartado: "❌ Descartado",
};

export const FASE_LABELS: Record<FaseProduccion, string> = {
  0: "Fase 0 █░░░░░",
  1: "Fase 1 ██░░░░",
  2: "Fase 2 ███░░░",
  3: "Fase 3 ████░░",
  4: "Fase 4 █████░",
  5: "Fase 5 ██████",
};

export const PRODUCCION_DEFAULT: ProduccionStarSeed = {
  id: "default",
  nombre: "Caso sin nombre",
  categoria: "banco-ideas",
  etapas: [],
  estado: "en-espera",
  fase: 0,
  hay: false,
  falta: [],
  historial: [],
};

export function etiquetaEstado(estado: EstadoProduccion): string {
  return ESTADO_LABELS[estado] ?? estado;
}

function isClient(): boolean {
  return typeof window !== "undefined";
}

export async function obtenerCapaPersonal(
  capa: CapaPersonal = "neurona"
): Promise<ProduccionStarSeedIndex> {
  const ref = await currentUserRef();
  if (!ref) {
    return {
      casos: [],
      capa: [capa],
      actualizado: new Date().toISOString(),
    };
  }

  const doc = ref.kind === "user" ? readLibrarySnapshot(ref) : await listLibrary(ref);

  const items = doc.items.filter((it) => it.type === "file" || it.type === "page" || (it.type === "route" && it.route?.startsWith("/library")));

  const casos = items.map((item) => ({
    id: item.id,
    nombre: item.title,
    categoria: "banco-ideas" as CategoriaProduccion,
    etapas: [] as EtapaProduccion[],
    estado: "en-espera" as EstadoProduccion,
    fase: 0 as FaseProduccion,
    hay: item.type !== "alias",
    falta: [],
    historial: [],
    driveLink: item.url,
  }));

  return {
    casos,
    capa: [capa],
    actualizado: doc.updatedAt || new Date().toISOString(),
  };
}

export interface FetchCapaOptions {
  categoria?: CategoriaProduccion;
  timeoutMs?: number;
}

export async function fetchCapaFromNeuron(
  urlBase: string,
  options: FetchCapaOptions = {}
): Promise<ProduccionStarSeedIndex> {
  const { categoria, timeoutMs = 5000 } = options;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const response = await fetch(`${urlBase}/capa.json`, {
      signal: controller.signal,
      // next: { revalidate: 300 } is Next.js specific, omitted for standard fetch
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      return { casos: [], capa: ["neurona"], actualizado: new Date().toISOString() };
    }

    const data = (await response.json()) as ProduccionStarSeedIndex;

    if (categoria) {
      data.casos = data.casos.filter((c) => c.categoria === categoria);
    }

    return data;
  } catch {
    return { casos: [], capa: ["neurona"], actualizado: new Date().toISOString() };
  }
}

export interface DriveLinkProduccion {
  id: string;
  nombre: string;
  categoria: CategoriaProduccion;
  driveLink: string;
  etapaActual?: EtapaProduccion;
  estado?: EstadoProduccion;
  fase?: FaseProduccion;
}

const ESTRUCTURA_DRIVE_BASE: DriveLinkProduccion[] = [
  { id: "01", nombre: "Una solución para la paz :)", categoria: "peliculas", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder01" },
  { id: "02", nombre: "StarSeed OS: El sistema operativo social", categoria: "explicativos", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder02" },
  { id: "03", nombre: "Avatar de Aurora", categoria: "identidad", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder03" },
  { id: "04", nombre: "El origen del símbolo", categoria: "peliculas", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder04" },
  { id: "05", nombre: "Cómo funciona la red StarSeed", categoria: "explicativos", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder05" },
  { id: "06", nombre: "Memorias del futuro", categoria: "peliculas", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder06" },
  { id: "07", nombre: "La protomolécula en acción", categoria: "peliculas", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder07" },
  { id: "08", nombre: "Píldoras de conciencia", categoria: "redes", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder08" },
  { id: "09", nombre: "Personajes del multiverso", categoria: "identidad", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder09" },
  { id: "10", nombre: "Comunidad StarSeed: de la semilla al bosque", categoria: "alcance", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder10" },
  { id: "11", nombre: "Microdosis de StarSeed", categoria: "redes", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder11" },
  { id: "12", nombre: "Biblioteca viva: el conocimiento que crece", categoria: "explicativos", driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY?resourcekey=0-folder12" },
];

export async function getDriveLinksForProduccion(): Promise<DriveLinkProduccion[]> {
  return ESTRUCTURA_DRIVE_BASE.map((link) => ({
    ...link,
    etapaActual: "00-ficha",
    estado: "en-espera" as EstadoProduccion,
    fase: 0 as FaseProduccion,
  }));
}

export async function getProduccionIndex(
  urlNeurona?: string,
  options: FetchCapaOptions = {}
): Promise<ProduccionStarSeedIndex> {
  const driveLinks = await getDriveLinksForProduccion();

  let neuronaData: ProduccionStarSeedIndex | null = null;

  if (urlNeurona) {
    neuronaData = await fetchCapaFromNeuron(urlNeurona, options);
  }

  if (neuronaData && neuronaData.casos.length > 0) {
    const casosCombinados = [...neuronaData.casos];

    const idsNeurona = new Set(neuronaData.casos.map((c) => c.id));
    const casosFaltantes = driveLinks.filter((dl) => !idsNeurona.has(dl.id));

    for (const driveLink of casosFaltantes) {
      casosCombinados.push({
        id: driveLink.id,
        nombre: driveLink.nombre,
        categoria: driveLink.categoria,
        etapas: driveLink.etapaActual ? [driveLink.etapaActual] : [],
        estado: driveLink.estado ?? "en-espera",
        fase: driveLink.fase ?? 0,
        hay: false,
        falta: ["en desarrollo"],
        historial: [],
        driveLink: driveLink.driveLink,
      });
    }

    return {
      casos: casosCombinados,
      capa: [...(neuronaData.capa || []), "drive-fallback"] as CapaPersonalExtendida[],
      actualizado: neuronaData.actualizado,
    };
  }

  const casosDrive = driveLinks.map((dl) => ({
    id: dl.id,
    nombre: dl.nombre,
    categoria: dl.categoria,
    etapas: dl.etapaActual ? [dl.etapaActual] : [],
    estado: dl.estado ?? "en-espera",
    fase: dl.fase ?? 0,
    hay: false,
    falta: ["en desarrollo"],
    historial: [],
    driveLink: dl.driveLink,
  }));

  return {
    casos: casosDrive,
    capa: ["drive-fallback"] as CapaPersonalExtendida[],
    actualizado: new Date().toISOString(),
  };
}

export async function cargarDesdeNeuronas(
  urlBase: string,
  categoria?: CategoriaProduccion
): Promise<ProduccionStarSeedIndex> {
  try {
    const response = await fetch(`${urlBase}/capa.json`);
    if (!response.ok) return { casos: [], capa: ["neurona"], actualizado: new Date().toISOString() };

    const data = (await response.json()) as ProduccionStarSeedIndex;

    if (categoria) {
      data.casos = data.casos.filter((c) => c.categoria === categoria);
    }

    return data;
  } catch {
    return { casos: [], capa: ["neurona"], actualizado: new Date().toISOString() };
  }
}

export async function obtenerEnlacesPublicos(
  categoria?: string
): Promise<PublicItem[]> {
  let items: PublicItem[] = [];
  try {
    if (categoria) {
      const cat = categoria as PublicCategory;
      items = await listPublicItems({ category: cat });
    } else {
      items = await listPublicItems();
    }
  } catch {
    items = [];
  }
  return items;
}

export type { PublicItem, PublicCategory };

export function estaSinRed(item: ProduccionStarSeed): boolean {
  return item.hay === false;
}

export function casosPorEstado(
  casos: ProduccionStarSeed[],
  estado: EstadoProduccion
): ProduccionStarSeed[] {
  return casos.filter((c) => c.estado === estado);
}

export function casosPorCategoria(
  casos: ProduccionStarSeed[],
  categoria: CategoriaProduccion
): ProduccionStarSeed[] {
  return casos.filter((c) => c.categoria === categoria);
}

export function obtenerProximaEtapa(item: ProduccionStarSeed): EtapaProduccion | null {
  const completadas = item.etapas.filter((e) => e !== "00-ficha");
  if (completadas.length === 0) return "01-guion";
  const ultima = completadas[completadas.length - 1];
  const indice = ETAPAS_PRODUCCION.indexOf(ultima);
  return indice >= 0 && indice < ETAPAS_PRODUCCION.length - 1
    ? ETAPAS_PRODUCCION[indice + 1]
    : null;
}