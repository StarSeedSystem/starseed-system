"use server";

import type { EntityRef } from "@/lib/sync/entity-state";
import { currentUserRef } from "@/lib/sync/entity-state";
import { listLibrary, readLibrarySnapshot } from "./entity-library";
import { listPublicItems, type PublicCategory, type PublicItem } from "./public-catalog";

export type CapaPersonal = "neurona" | "aplicacion";

export type ProduccionStarSeed = {
  id: string;
  nombre: string;
  categoria: CategoriaProduccion;
  etapas: EtapaProduccion[];
  estado: EstadoProduccion;
  fase: FaseProduccion;
  hay: boolean;
  falta: string[];
  historial: HistorialEntrada[];
  tags?: string[];
  driveLink?: string;
  maggaboxLink?: string;
  higgsfieldLink?: string;
  ficha?: string;
  guion?: string;
  indice?: string;
};

export type CategoriaProduccion = "peliculas" | "explicativos" | "redes" | "identidad" | "alcance" | "banco-ideas";

export type EtapaProduccion = "00-ficha" | "01-guion" | "02-storyboard" | "03-plan-escenas" | "04-bocetos-3d" | "05-referencias" | "06-assets" | "07-higgsfield" | "08-montaje" | "09-publicacion";

export type EstadoProduccion = "listo" | "en-trabajo" | "en-espera" | "pausa" | "descartado";

export type FaseProduccion = 0 | 1 | 2 | 3 | 4 | 5;

export type HistorialEntrada = {
  fecha: string;
  que: string;
  de: string;
  prueba: string;
};

export type ProduccionStarSeedIndex = {
  casos: ProduccionStarSeed[];
  capa: CapaPersonal[];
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

export async function cargarDesdeNeuronas(
  urlBase: string,
  categoria?: CategoriaProduccion
): Promise<ProduccionStarSeedIndex> {
  try {
    const response = await fetch(`${urlBase}/capa.json`, { next: { revalidate: 300 } });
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