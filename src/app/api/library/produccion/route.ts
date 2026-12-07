// ════════════════════════════════════════════════════════════════════════════
// API: Producción StarSeed (capa personal) — local-first
// ---------------------------------------------------------------------------
// · Sin parámetros: índice de casos de la capa desde la neurona del dueño.
// · ?ruta=…: listado saneado de una carpeta de la capa (Maggabox espejada).
// · ?archivo=…: bytes de un archivo de la capa con MIME seguro.
// Ninguna ruta puede salir de la capa: se rechazan «..» y rutas absolutas.
// Nada de esto va a Supabase — es local-first.
// ════════════════════════════════════════════════════════════════════════════

import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

import type { ProduccionStarSeedIndex } from "@/lib/library/capas-personales";
import {
  CAPA_PRODUCCION,
  construirEntradasCapa,
  enlaceDriveCapa,
  normalizarRutaCapa,
  planLecturaCapa,
} from "@/lib/library/capa-navegacion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

const URL_NEURONA_DEFAULT = process.env.NEURONA_URL || "http://localhost:8765";
const CABECERAS_CAPA = { "Cache-Control": "no-store" };

interface RespuestaProduccion {
  casos: ProduccionStarSeedIndex["casos"];
  capa: ProduccionStarSeedIndex["capa"];
  actualizado: ProduccionStarSeedIndex["actualizado"];
}

const DATOS_VACIOS: RespuestaProduccion = {
  casos: [],
  capa: ["neurona"],
  actualizado: new Date().toISOString(),
};

async function indiceProduccion(): Promise<Response> {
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
      return Response.json(DATOS_VACIOS, { status: 200 });
    }

    const datos = (await respuesta.json()) as RespuestaProduccion;

    const casosFiltrados = (datos.casos || []).map((caso) => ({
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
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      },
    });
  } catch {
    return Response.json(DATOS_VACIOS, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      },
    });
  }
}

// ── Capa «Producción StarSeed»: listar carpetas y leer archivos ─────────────
// La capa vive en la Maggabox y se espeja en la Mac; aquí se lee la copia
// local-first. Toda ruta pasa por `normalizarRutaCapa` y por la comprobación de
// que el resultado sigue dentro de la raíz (sin `..` ni rutas absolutas).

function raizCapa(): string {
  return (
    process.env.STARSEED_CAPA_PRODUCCION ||
    path.join(homedir(), "StarSeed-almacen", "capas_privadas", "maggasukha", "produccion-starseed")
  );
}

function absolutaDentroDeCapa(rel: string): string | null {
  const raiz = path.resolve(raizCapa());
  const absoluta = path.resolve(raiz, rel);
  return absoluta === raiz || absoluta.startsWith(raiz + path.sep) ? absoluta : null;
}

async function listarCarpetaCapa(ruta: string): Promise<Response> {
  const rel = normalizarRutaCapa(ruta);
  if (rel === null) {
    return Response.json({ error: "Ruta no permitida" }, { status: 400, headers: CABECERAS_CAPA });
  }
  const absoluta = absolutaDentroDeCapa(rel);
  if (!absoluta) {
    return Response.json({ error: "Ruta no permitida" }, { status: 400, headers: CABECERAS_CAPA });
  }

  try {
    const dirents = await readdir(absoluta, { withFileTypes: true });
    const crudos = await Promise.all(
      dirents
        .filter((d) => !d.name.startsWith("."))
        .map(async (d) => {
          try {
            const info = await stat(path.join(absoluta, d.name));
            return {
              nombre: d.name,
              esCarpeta: d.isDirectory(),
              tamanoBytes: d.isDirectory() ? undefined : info.size,
              modificado: info.mtime.toISOString(),
            };
          } catch {
            return null;
          }
        }),
    );
    const entradas = construirEntradasCapa(
      rel,
      crudos.filter((c): c is NonNullable<typeof c> => c !== null),
    );
    return Response.json(
      { capa: CAPA_PRODUCCION, ruta: rel, entradas, driveUrl: enlaceDriveCapa(rel) },
      { headers: CABECERAS_CAPA },
    );
  } catch {
    return Response.json(
      {
        error: "Carpeta no encontrada en la capa",
        capa: CAPA_PRODUCCION,
        ruta: rel,
        entradas: [],
        driveUrl: enlaceDriveCapa(rel),
      },
      { status: 404, headers: CABECERAS_CAPA },
    );
  }
}

async function leerArchivoCapa(archivo: string): Promise<Response> {
  const plan = planLecturaCapa(archivo);
  if (!plan) {
    return Response.json({ error: "Archivo no permitido" }, { status: 400, headers: CABECERAS_CAPA });
  }
  const absoluta = absolutaDentroDeCapa(plan.ruta);
  if (!absoluta) {
    return Response.json({ error: "Ruta no permitida" }, { status: 400, headers: CABECERAS_CAPA });
  }

  try {
    const contenido = await readFile(absoluta);
    const nombre = path.basename(plan.ruta);
    return new Response(contenido, {
      headers: {
        ...CABECERAS_CAPA,
        "Content-Type": plan.mime,
        "Content-Length": String(contenido.byteLength),
        "Content-Disposition": `${plan.inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(nombre)}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch {
    return Response.json({ error: "Archivo no encontrado" }, { status: 404, headers: CABECERAS_CAPA });
  }
}

// GET sin parámetros → índice de casos (compatibilidad).
// GET ?ruta=…            → listado de una carpeta de la capa.
// GET ?archivo=…         → bytes del archivo, con MIME seguro.
export async function GET(peticion: Request): Promise<Response> {
  const { searchParams } = new URL(peticion.url);
  const archivo = searchParams.get("archivo");
  if (archivo !== null) return leerArchivoCapa(archivo);
  const ruta = searchParams.get("ruta");
  if (ruta !== null) return listarCarpetaCapa(ruta);
  return indiceProduccion();
}