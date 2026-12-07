// ════════════════════════════════════════════════════════════════════════════
// API: Producción StarSeed (capa personal) — sin claves, datos sin privacidad
// ---------------------------------------------------------------------------
// Sirve el índice de casos de Producción StarSeed desde la neurona del dueño.
// Si la neurona no responde, devuelve datos vacíos (sin datos privados).
// Nada de esto va a Supabase — es local-first.
// Extendido: lista carpetas (ruta) y lee archivos (archivo) sin salir de la capa.
// ════════════════════════════════════════════════════════════════════════════

import type { ProduccionStarSeedIndex } from "@/lib/library/capas-personales";
import { normalizePath, isPathSafe, getMimeType } from "@/lib/library/capa-filesystem";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const URL_NEURONA_DEFAULT = process.env.NEURONA_URL || "http://localhost:8765";
const DRIVE_ROOTS = (process.env.DRIVE_PRODUCCION_ROOTS || "produccion-starseed").split(",").map((s) => s.trim());

interface RespuestaProduccion {
  casos: ProduccionStarSeedIndex["casos"];
  capa: ProduccionStarSeedIndex["capa"];
  actualizado: ProduccionStarSeedIndex["actualizado"];
}

interface CapaFolderEntry {
  name: string;
  path: string;
  isDirectory: boolean;
  size?: number;
  modified?: string;
  driveLink?: string;
}

interface CapaFileContent {
  name: string;
  path: string;
  content: string;
  mimeType: string;
  size: number;
  modified: string;
  driveLink?: string;
}

const DATOS_VACIOS: RespuestaProduccion = {
  casos: [],
  capa: ["neurona"],
  actualizado: new Date().toISOString(),
};

function buildFolderTreeFromCasos(casos: ProduccionStarSeedIndex["casos"], basePath: string): CapaFolderEntry[] {
  const normalizedBase = normalizePath(basePath);
  const entries: CapaFolderEntry[] = [];

  for (const caso of casos) {
    const driveLink = caso.driveLink;
    if (caso.ficha) {
      entries.push({
        name: "ficha.md",
        path: `${caso.id}/ficha.md`,
        isDirectory: false,
        modified: caso.actualizado,
        driveLink: driveLink ? `${driveLink}/ficha.md` : undefined,
      });
    }
    if (caso.guion) {
      entries.push({
        name: "guion.md",
        path: `${caso.id}/guion.md`,
        isDirectory: false,
        modified: caso.actualizado,
        driveLink: driveLink ? `${driveLink}/guion.md` : undefined,
      });
    }
    if (caso.indice) {
      entries.push({
        name: "indice.md",
        path: `${caso.id}/indice.md`,
        isDirectory: false,
        modified: caso.actualizado,
        driveLink: driveLink ? `${driveLink}/indice.md` : undefined,
      });
    }
    for (const etapa of caso.etapas) {
      entries.push({
        name: `${etapa}.md`,
        path: `${caso.id}/${etapa}.md`,
        isDirectory: false,
        modified: caso.actualizado,
        driveLink: driveLink ? `${driveLink}/${etapa}.md` : undefined,
      });
    }
  }

  const folderMap = new Map<string, CapaFolderEntry>();
  for (const entry of entries) {
    const parts = entry.path.split("/");
    let currentPath = "";
    for (let i = 0; i < parts.length - 1; i++) {
      currentPath = currentPath ? `${currentPath}/${parts[i]}` : parts[i];
      if (!folderMap.has(currentPath)) {
        folderMap.set(currentPath, {
          name: parts[i],
          path: currentPath,
          isDirectory: true,
          driveLink: driveLink ? `${driveLink}/${currentPath}` : undefined,
        });
      }
    }
    folderMap.set(entry.path, entry);
  }

  if (normalizedBase === "") {
    return Array.from(folderMap.values()).filter((e) => !e.path.includes("/"));
  }

  const prefix = normalizedBase + "/";
  return Array.from(folderMap.values())
    .filter((e) => e.path.startsWith(prefix) && !e.path.slice(prefix.length).includes("/"))
    .map((e) => ({
      ...e,
      driveLink: e.driveLink && DRIVE_ROOTS.some((root) => e.path!.startsWith(normalizePath(root)))
        ? e.driveLink
        : undefined,
    }));
}

function findFileInCasos(casos: ProduccionStarSeedIndex["casos"], targetPath: string): CapaFileContent | null {
  const normalizedTarget = normalizePath(targetPath);
  for (const caso of casos) {
    const basePath = caso.id;
    const driveBase = caso.driveLink;
    const files: Record<string, string> = {};
    if (caso.ficha) files[`${basePath}/ficha.md`] = caso.ficha;
    if (caso.guion) files[`${basePath}/guion.md`] = caso.guion;
    if (caso.indice) files[`${basePath}/indice.md`] = caso.indice;
    for (const etapa of caso.etapas) {
      files[`${basePath}/${etapa}.md`] = `[Contenido de ${etapa} para ${caso.nombre}]`;
    }
    if (files[normalizedTarget]) {
      return {
        name: normalizedTarget.split("/").pop() || normalizedTarget,
        path: normalizedTarget,
        content: files[normalizedTarget],
        mimeType: getMimeType(normalizedTarget),
        size: Buffer.byteLength(files[normalizedTarget], "utf-8"),
        modified: caso.actualizado || new Date().toISOString(),
        driveLink: driveBase ? `${driveBase}/${normalizedTarget.split("/").slice(1).join("/")}` : undefined,
      };
    }
  }
  return null;
}

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const capa = searchParams.get("capa") || "produccion-starseed";
  const ruta = searchParams.get("ruta") || "";
  const archivo = searchParams.get("archivo") || "";

  if (!isPathSafe(ruta) || (archivo && !isPathSafe(archivo))) {
    return Response.json({ error: "Ruta no permitida" }, { status: 400 });
  }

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
      if (ruta) {
        return Response.json({ entries: [] }, { status: 200 });
      }
      if (archivo) {
        return Response.json({ error: "Archivo no encontrado" }, { status: 404 });
      }
      return Response.json(DATOS_VACIOS, { status: 200 });
    }

    const datos = (await respuesta.json()) as RespuestaProduccion;
    const casos = datos.casos || [];

    if (archivo) {
      const fileContent = findFileInCasos(casos, archivo);
      if (!fileContent) {
        return Response.json({ error: "Archivo no encontrado" }, { status: 404 });
      }
      return Response.json(fileContent, {
        headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
      });
    }

    if (ruta) {
      const entries = buildFolderTreeFromCasos(casos, ruta);
      return Response.json({ entries }, {
        headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
      });
    }

    const casosFiltrados = casos.map((caso) => ({
      id: caso.id,
      nombre: caso.nombre,
      categoria: caso.categoria,
      etapas: caso.etapas || [],
      estado: caso.estado || "en-espera",
      fase: caso.fase ?? 0,
      hay: caso.hay ?? false,
      falta: caso.falta || [],
      historial: caso.historial || [],
      driveLink: caso.driveLink,
      ficha: caso.ficha,
      guion: caso.guion,
      indice: caso.indice,
    }));

    const respuestaFiltrada: RespuestaProduccion = {
      casos: casosFiltrados,
      capa: datos.capa || ["neurona"],
      actualizado: datos.actualizado || new Date().toISOString(),
    };

    return Response.json(respuestaFiltrada, {
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
    });
  } catch {
    if (ruta) {
      return Response.json({ entries: [] }, { status: 200 });
    }
    if (archivo) {
      return Response.json({ error: "Archivo no encontrado" }, { status: 404 });
    }
    return Response.json(DATOS_VACIOS, {
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
    });
  }
}