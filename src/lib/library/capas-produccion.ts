"use server";

import { readdir, stat, readFile } from "node:fs/promises";
import { join, resolve, relative, extname, basename } from "node:path";

export type CapaProduccion = "produccion-starseed";

export interface ArchivoCapa {
  nombre: string;
  ruta: string;
  tipo: "archivo" | "carpeta";
  extension?: string;
  tamaño?: number;
  modificado?: string;
}

export interface ArbolCapa {
  ruta: string;
  items: ArchivoCapa[];
}

export interface ResultadoLectura {
  contenido: string | Uint8Array;
  mimeType: string;
  esBinario: boolean;
}

const CAPAS_BASE: Record<CapaProduccion, string> = {
  "produccion-starseed": "/home/starseed/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed",
};

function obtenerRutaBase(capa: CapaProduccion): string {
  return CAPAS_BASE[capa] ?? CAPAS_BASE["produccion-starseed"];
}

function esRutaSegura(rutaBase: string, rutaSolicitada: string): boolean {
  const absoluta = resolve(rutaBase, rutaSolicitada);
  const baseResuelta = resolve(rutaBase);
  return absoluta.startsWith(baseResuelta + "/") || absoluta === baseResuelta;
}

export function parsearParametrosCapa(searchParams: URLSearchParams): {
  capa: CapaProduccion | null;
  ruta: string;
  archivo: string | null;
} {
  const capa = searchParams.get("capa") as CapaProduccion | null;
  const ruta = searchParams.get("ruta")?.replace(/^\/+/, "").replace(/\/+$/, "") ?? "";
  const archivo = searchParams.get("archivo")?.replace(/^\/+/, "") ?? null;
  return { capa, ruta, archivo };
}

export function construirEnlaceBiblioteca(capa: CapaProduccion, ruta: string, archivo?: string): string {
  const params = new URLSearchParams();
  params.set("tab", "personal");
  params.set("capa", capa);
  if (ruta) params.set("ruta", ruta);
  if (archivo) params.set("archivo", archivo);
  return `/library?${params.toString()}`;
}

export async function listarCarpetaCapa(capa: CapaProduccion, rutaRelativa: string = ""): Promise<ArbolCapa> {
  const rutaBase = obtenerRutaBase(capa);
  const rutaCompleta = resolve(rutaBase, rutaRelativa);

  if (!esRutaSegura(rutaBase, rutaRelativa)) {
    throw new Error("Ruta no permitida");
  }

  try {
    const entradas = await readdir(rutaCompleta, { withFileTypes: true });
    const items: ArchivoCapa[] = [];

    for (const entrada of entradas) {
      const rutaEntrada = join(rutaCompleta, entrada.name);
      const stats = await stat(rutaEntrada);

      if (entrada.isDirectory()) {
        items.push({
          nombre: entrada.name,
          ruta: join(rutaRelativa, entrada.name),
          tipo: "carpeta",
          tamaño: stats.size,
          modificado: stats.mtime.toISOString(),
        });
      } else if (entrada.isFile()) {
        const ext = extname(entrada.name).toLowerCase().replace(".", "");
        items.push({
          nombre: entrada.name,
          ruta: join(rutaRelativa, entrada.name),
          tipo: "archivo",
          extension: ext || undefined,
          tamaño: stats.size,
          modificado: stats.mtime.toISOString(),
        });
      }
    }

    items.sort((a, b) => {
      if (a.tipo !== b.tipo) return a.tipo === "carpeta" ? -1 : 1;
      return a.nombre.localeCompare(b.nombre, "es", { sensitivity: "base" });
    });

    return { ruta: rutaRelativa, items };
  } catch {
    throw new Error("No se pudo leer la carpeta");
  }
}

export async function leerArchivoCapa(capa: CapaProduccion, rutaRelativa: string): Promise<ResultadoLectura> {
  const rutaBase = obtenerRutaBase(capa);
  const rutaCompleta = resolve(rutaBase, rutaRelativa);

  if (!esRutaSegura(rutaBase, rutaRelativa)) {
    throw new Error("Ruta no permitida");
  }

  try {
    const stats = await stat(rutaCompleta);
    if (!stats.isFile()) {
      throw new Error("No es un archivo");
    }

    const ext = extname(rutaCompleta).toLowerCase();
    const mimeTypes: Record<string, string> = {
      ".md": "text/markdown",
      ".txt": "text/plain",
      ".json": "application/json",
      ".js": "application/javascript",
      ".ts": "application/typescript",
      ".html": "text/html",
      ".css": "text/css",
      ".png": "image/png",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".webp": "image/webp",
      ".svg": "image/svg+xml",
      ".gif": "image/gif",
      ".mp4": "video/mp4",
      ".webm": "video/webm",
      ".mov": "video/quicktime",
      ".pdf": "application/pdf",
    };

    const mimeType = mimeTypes[ext] ?? "application/octet-stream";
    const esBinario = !mimeType.startsWith("text/") && mimeType !== "application/json";

    if (esBinario) {
      const buffer = await readFile(rutaCompleta);
      return { contenido: buffer, mimeType, esBinario: true };
    } else {
      const contenido = await readFile(rutaCompleta, "utf-8");
      return { contenido, mimeType, esBinario: false };
    }
  } catch {
    throw new Error("No se pudo leer el archivo");
  }
}

export function obtenerMimeType(extension: string): string {
  const mimeTypes: Record<string, string> = {
    md: "text/markdown",
    txt: "text/plain",
    json: "application/json",
    js: "application/javascript",
    ts: "application/typescript",
    html: "text/html",
    css: "text/css",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    svg: "image/svg+xml",
    gif: "image/gif",
    mp4: "video/mp4",
    webm: "video/webm",
    mov: "video/quicktime",
    pdf: "application/pdf",
  };
  return mimeTypes[extension.toLowerCase()] ?? "application/octet-stream";
}

export function esArchivoPrevisualizable(extension?: string): boolean {
  if (!extension) return false;
  const ext = extension.toLowerCase();
  const previsualizables = [
    "md", "txt", "json", "js", "ts", "html", "css",
    "png", "jpg", "jpeg", "webp", "svg", "gif",
    "mp4", "webm", "mov",
    "pdf",
  ];
  return previsualizables.includes(ext);
}

export function obtenerEnlaceDrive(rutaRelativa: string): string | null {
  const base = process.env.STARSEED_DRIVE_PRODUCCION;
  if (!base) return null;

  const rutaCompleta = join(base, rutaRelativa);
  try {
    const fs = require("node:fs");
    if (fs.existsSync(rutaCompleta)) {
      const xattr = require("node:child_process").execSync(
        `xattr -p com.google.drivefs.item-id#S "${rutaCompleta}" 2>/dev/null || echo ""`,
        { encoding: "utf-8" }
      ).trim();
      if (xattr && !xattr.startsWith("local")) {
        const esArchivo = fs.statSync(rutaCompleta).isFile();
        return `https://drive.google.com/${esArchivo ? "file/d" : "drive/folders"}/${xattr}${esArchivo ? "/view" : ""}`;
      }
    }
  } catch {
    return null;
  }
  return null;
}