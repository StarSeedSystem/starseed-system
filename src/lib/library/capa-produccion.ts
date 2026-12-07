"use server";

import type { ProduccionStarSeedIndex, ProduccionStarSeed } from "./capas-personales";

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

const CAPA_NOMBRE = "produccion-starseed";
const URL_NEURONA_DEFAULT = process.env.NEURONA_URL || "http://localhost:8765";
const DRIVE_ROOT_FOLDER_ID = process.env.STARSEED_DRIVE_PRODUCCION_ROOT_ID;

function validarRutaSegura(ruta: string): boolean {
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

function determinarTipoArchivo(nombre: string, extension?: string): "text" | "image" | "video" | "markdown" | "json" | "binary" {
  const ext = (extension || obtenerExtension(nombre) || "").toLowerCase();
  if (["md", "markdown", "txt"].includes(ext)) return "markdown";
  if (["json"].includes(ext)) return "json";
  if (["png", "jpg", "jpeg", "webp", "gif", "svg", "avif"].includes(ext)) return "image";
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) return "video";
  if (["js", "ts", "tsx", "jsx", "py", "rs", "go", "html", "css", "scss", "yaml", "yml", "toml", "ini", "cfg", "conf"].includes(ext)) return "text";
  return "binary";
}

export async function obtenerIndiceCapa(capa: string = CAPA_NOMBRE): Promise<ProduccionStarSeedIndex> {
  const urlBase = URL_NEURONA_DEFAULT;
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
      return { casos: [], capa: [capa], actualizado: new Date().toISOString() };
    }

    const datos = (await respuesta.json()) as ProduccionStarSeedIndex;
    return datos;
  } catch {
    return { casos: [], capa: [capa], actualizado: new Date().toISOString() };
  }
}

function construirArbolDesdeCasos(casos: ProduccionStarSeed[]): Map<string, CapaProduccionItem[]> {
  const arbol = new Map<string, CapaProduccionItem[]>();
  const driveIds = new Map<string, string>();

  for (const caso of casos) {
    if (!caso.ficha && !caso.guion && !caso.indice && !caso.driveLink) continue;

    const rutaBase = caso.categoria;
    if (!arbol.has(rutaBase)) {
      arbol.set(rutaBase, []);
    }
    if (caso.driveLink) {
      const folderId = extraerDriveFolderId(caso.driveLink);
      if (folderId) {
        driveIds.set(rutaBase, folderId);
      }
    }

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

function extraerDriveFolderId(driveLink: string): string | null {
  const match = driveLink.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : null;
}

function construirDriveFolderId(rutaBase: string, driveIds: Map<string, string>): string | undefined {
  return driveIds.get(rutaBase);
}

try {
    const datos = (await respuesta.json()) as ProduccionStarSeedIndex;
    return datos;
  } catch {
    return { casos: [], capa: [capa], actualizado: new Date().toISOString() };
  }
}

export function construirArbolDesdeCasos(casos: ProduccionStarSeed[]): Map<string, CapaProduccionItem[]> {
  const arbol = new Map<string, CapaProduccionItem[]>();

  for (const caso of casos) {
    if (!caso.ficha && !caso.guion && !caso.indice && !caso.driveLink) continue;

    const rutaBase = caso.categoria;
    if (!arbol.has(rutaBase)) {
      arbol.set(rutaBase, []);
    }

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

export async function listarCarpetaCapa(ruta: string, capa: string = CAPA_NOMBRE): Promise<CapaProduccionContenido> {
  if (!validarRutaSegura(ruta)) {
    throw new Error("Ruta no válida: contiene secuencias prohibidas");
  }

  const indice = await obtenerIndiceCapa(capa);
  const arbol = construirArbolDesdeCasos(indice.casos);
  const driveIds = new Map<string, string>();

  for (const caso of indice.casos) {
    if (caso.driveLink) {
      const folderId = extraerDriveFolderId(caso.driveLink);
      if (folderId) {
        driveIds.set(caso.categoria, folderId);
      }
    }
  }

  const rutaNormalizada = ruta.replace(/\\/g, "/").replace(/\/+$/, "");
  const items = arbol.get(rutaNormalizada) || [];

  const carpetasHijas = new Set<string>();
  for (const [key] of arbol) {
    if (key.startsWith(rutaNormalizada + "/")) {
      const resto = key.slice(rutaNormalizada.length + 1);
      const primerNivel = resto.split("/")[0];
      carpetasHijas.add(primerNivel);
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
        driveLink: driveFolderId ? `https://drive.google.com/drive/folders/${driveFolderId}` : undefined,
      };
    }),
    ...items,
  ];

  const driveFolderIdRaiz = rutaNormalizada === "" ? DRIVE_ROOT_FOLDER_ID : driveIds.get(rutaNormalizada.split("/")[0]);

  return {
    items: itemsConCarpetas,
    ruta: rutaNormalizada,
    capa,
    actualizado: indice.actualizado,
    driveFolderId: driveFolderIdRaiz,
  };
}

export async function leerArchivoCapa(rutaArchivo: string, capa: string = CAPA_NOMBRE): Promise<ArchivoCapaProduccion> {
  if (!validarRutaSegura(rutaArchivo)) {
    throw new Error("Ruta de archivo no válida: contiene secuencias prohibidas");
  }

  const indice = await obtenerIndiceCapa(capa);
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

export { validarRutaSegura, construirRutaCompleta, obtenerExtension, determinarTipoArchivo };