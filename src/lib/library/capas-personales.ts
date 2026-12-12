// (DIR1212Q) Sin «use server»: este módulo exporta tipos, constantes y funciones síncronas, y un archivo de
// Server Actions solo puede exportar funciones async: con la directiva, next build fallaba desde el 11-12
// («Server Actions must be async functions») y MetaGenesis no se podía reconstruir. El límite de servidor es la
// ruta /api/library/produccion.
import type { EntityRef } from "@/lib/sync/entity-state";
import { currentUserRef } from "@/lib/sync/entity-state";
import { listLibrary, readLibrarySnapshot } from "./entity-library";
import { listPublicItems, type PublicCategory, type PublicItem } from "./public-catalog";
import type { CapaPersonal, ProduccionStarSeed, CategoriaProduccion, EstadoProduccion, EtapaProduccion, FaseProduccion, HistorialEntrada } from "./store";

export type { CapaPersonal, ProduccionStarSeed, CategoriaProduccion, EstadoProduccion, EtapaProduccion, FaseProduccion, HistorialEntrada };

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

// ═══════════════════════════════════════════════════════════════════════
// Capa «Producción StarSeed» (neurona / Maggabox, local-first)
// ---------------------------------------------------------------------
// Listado de carpetas y lectura de archivos por ruta dentro de la capa,
// sin salir de ella: rechaza «..», rutas absolutas y esquemas remotos.
// ═══════════════════════════════════════════════════════════════════════

export type CapaProduccionItemType = "folder" | "file";

export interface CapaProduccionItem {
  nombre: string;
  tipo: CapaProduccionItemType;
  ruta: string;
  extension?: string;
  tamaño?: number;
  modificado?: string;
  driveLink?: string;
  driveFolderId?: string;
}

export interface CapaProduccionContenido {
  items: CapaProduccionItem[];
  ruta: string;
  capa: string;
  actualizado: string;
  driveFolderId?: string;
}

export interface ArchivoCapaProduccion {
  contenido: string;
  tipo: "text" | "image" | "video" | "markdown" | "json" | "binary";
  nombre: string;
  ruta: string;
  mime?: string;
  driveLink?: string;
}

const CAPA_NOMBRE_PERSONAL = "produccion-starseed";
const URL_NEURONA_PERSONAL = process.env.NEURONA_URL || "http://localhost:8765";
const DRIVE_ROOT_FOLDER_ID_PERSONAL = process.env.STARSEED_DRIVE_PRODUCCION_ROOT_ID;

export function validarRutaSegura(ruta: string): boolean {
  if (!ruta || ruta.trim() === "") return true;
  const normalizada = ruta.replace(/\\/g, "/");
  if (normalizada.startsWith("/")) return false;
  if (normalizada.includes("..")) return false;
  if (normalizada.includes("://")) return false;
  return true;
}

function construirRutaCompleta(rutaBase: string, nombre: string): string {
  const base = rutaBase.replace(/\\/g, "/").replace(/\/+$/, "");
  const nombreLimpio = nombre.replace(/\\/g, "/").replace(/^\/+/, "");
  return base ? `${base}/${nombreLimpio}` : nombreLimpio;
}

function obtenerExtension(nombre: string): string | undefined {
  const partes = nombre.split(".");
  return partes.length > 1 ? partes[partes.length - 1].toLowerCase() : undefined;
}

function determinarTipoArchivo(
  nombre: string,
  extension?: string,
): "text" | "image" | "video" | "markdown" | "json" | "binary" {
  const ext = (extension || obtenerExtension(nombre) || "").toLowerCase();
  if (["md", "markdown", "txt"].includes(ext)) return "markdown";
  if (["json"].includes(ext)) return "json";
  if (["png", "jpg", "jpeg", "webp", "gif", "svg", "avif"].includes(ext)) return "image";
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) return "video";
  if (
    [
      "js",
      "ts",
      "tsx",
      "jsx",
      "py",
      "rs",
      "go",
      "html",
      "css",
      "scss",
      "yaml",
      "yml",
      "toml",
      "ini",
      "cfg",
      "conf",
    ].includes(ext)
  )
    return "text";
  return "binary";
}

async function obtenerIndiceCapaPersonal(
  capa: string = CAPA_NOMBRE_PERSONAL,
): Promise<ProduccionStarSeedIndex> {
  const urlBase = URL_NEURONA_PERSONAL;
  const timeout = 3000;
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    const respuesta = await fetch(`${urlBase}/capa.json`, {
      headers: {
        Accept: "application/json",
        "User-Agent": "starseed-os-library",
      },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!respuesta.ok) {
      return { casos: [], capa: [capa as CapaPersonal], actualizado: new Date().toISOString() };
    }
    return (await respuesta.json()) as ProduccionStarSeedIndex;
  } catch {
    return { casos: [], capa: [capa as CapaPersonal], actualizado: new Date().toISOString() };
  }
}

function construirArbolDesdeCasosPersonal(
  casos: ProduccionStarSeed[],
): Map<string, CapaProduccionItem[]> {
  const arbol = new Map<string, CapaProduccionItem[]>();
  for (const caso of casos) {
    if (!caso.ficha && !caso.guion && !caso.indice && !caso.driveLink) continue;
    const rutaBase = caso.categoria;
    if (!arbol.has(rutaBase)) arbol.set(rutaBase, []);
    const items = arbol.get(rutaBase)!;
    if (caso.ficha) {
      items.push({
        nombre: "ficha.md",
        tipo: "file",
        ruta: construirRutaCompleta(rutaBase, "ficha.md"),
        extension: "md",
        driveLink: caso.driveLink,
      });
    }
    if (caso.guion) {
      items.push({
        nombre: "guion.md",
        tipo: "file",
        ruta: construirRutaCompleta(rutaBase, "guion.md"),
        extension: "md",
        driveLink: caso.driveLink,
      });
    }
    if (caso.indice) {
      items.push({
        nombre: "indice.md",
        tipo: "file",
        ruta: construirRutaCompleta(rutaBase, "indice.md"),
        extension: "md",
        driveLink: caso.driveLink,
      });
    }
  }
  return arbol;
}

function extraerDriveFolderIdPersonal(driveLink: string): string | null {
  const match = driveLink.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

export async function listarCarpetaCapa(
  ruta: string,
  capa: string = CAPA_NOMBRE_PERSONAL,
): Promise<CapaProduccionContenido> {
  if (!validarRutaSegura(ruta)) {
    throw new Error("Ruta no válida: contiene secuencias prohibidas");
  }
  const indice = await obtenerIndiceCapaPersonal(capa);
  const arbol = construirArbolDesdeCasosPersonal(indice.casos);
  const driveIds = new Map<string, string>();
  for (const caso of indice.casos) {
    if (caso.driveLink) {
      const folderId = extraerDriveFolderIdPersonal(caso.driveLink);
      if (folderId) driveIds.set(caso.categoria, folderId);
    }
  }
  const rutaNormalizada = ruta.replace(/\\/g, "/").replace(/\/+$/, "");
  const items = arbol.get(rutaNormalizada) || [];
  const carpetasHijas = new Set<string>();
  for (const [key] of arbol) {
    if (key.startsWith(rutaNormalizada + "/")) {
      carpetasHijas.add(key.slice(rutaNormalizada.length + 1).split("/")[0]);
    }
  }
  const itemsConCarpetas: CapaProduccionItem[] = [
    ...Array.from(carpetasHijas).map((nombre) => {
      const rutaCarpeta = construirRutaCompleta(rutaNormalizada, nombre);
      const driveFolderId = driveIds.get(nombre);
      return {
        nombre,
        tipo: "folder" as CapaProduccionItemType,
        ruta: rutaCarpeta,
        driveFolderId,
        driveLink: driveFolderId
          ? `https://drive.google.com/drive/folders/${driveFolderId}`
          : undefined,
      };
    }),
    ...items,
  ];
  const driveFolderIdRaiz =
    rutaNormalizada === ""
      ? DRIVE_ROOT_FOLDER_ID_PERSONAL
      : driveIds.get(rutaNormalizada.split("/")[0]);
  return {
    items: itemsConCarpetas,
    ruta: rutaNormalizada,
    capa,
    actualizado: indice.actualizado,
    driveFolderId: driveFolderIdRaiz,
  };
}

export async function leerArchivoCapa(
  rutaArchivo: string,
  capa: string = CAPA_NOMBRE_PERSONAL,
): Promise<ArchivoCapaProduccion> {
  if (!validarRutaSegura(rutaArchivo)) {
    throw new Error("Ruta de archivo no válida: contiene secuencias prohibidas");
  }
  const indice = await obtenerIndiceCapaPersonal(capa);
  const rutaNormalizada = rutaArchivo.replace(/\\/g, "/").replace(/\/+$/, "");
  for (const caso of indice.casos) {
    const rutaCaso = caso.categoria;
    const nombreArchivo = rutaNormalizada.startsWith(rutaCaso + "/")
      ? rutaNormalizada.slice(rutaCaso.length + 1)
      : rutaNormalizada;
    let contenido: string | undefined;
    if (nombreArchivo === "ficha.md") contenido = caso.ficha;
    else if (nombreArchivo === "guion.md") contenido = caso.guion;
    else if (nombreArchivo === "indice.md") contenido = caso.indice;
    if (contenido !== undefined) {
      const extension = obtenerExtension(nombreArchivo);
      return {
        contenido,
        tipo: determinarTipoArchivo(nombreArchivo, extension),
        nombre: nombreArchivo,
        ruta: rutaNormalizada,
        mime: extension ? `text/${extension}` : "text/plain",
        driveLink: caso.driveLink,
      };
    }
  }
  throw new Error(`Archivo no encontrado: ${rutaArchivo}`);
}

export function tieneEspejoDrive(item: CapaProduccionItem): boolean {
  return !!item.driveLink;
}

export function construirEnlaceDrive(ruta: string, archivo?: string): string | null {
  const base = "https://drive.google.com/drive/folders/";
  const rutaLimpia = ruta.replace(/\\/g, "/").replace(/\/+$/, "");
  return `${base}${encodeURIComponent(rutaLimpia)}`;
}