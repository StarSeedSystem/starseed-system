// ════════════════════════════════════════════════════════════════════════════
// API: Producción StarSeed (capa personal) — sin claves, datos sin privacidad
// ---------------------------------------------------------------------------
// Sirve el índice de casos de Producción StarSeed desde la neurona del dueño.
// También lista carpetas y lee archivos de la capa "produccion-starseed"
// servida por la neurona desde la Maggabox (local-first).
// ════════════════════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from "next/server";
import type { ProduccionStarSeedIndex } from "@/lib/library/capas-personales";
import {
  listarCarpetaCapa,
  leerArchivoCapa,
  obtenerEnlaceDrive,
  type CapaProduccion,
  type ArbolCapa,
  type ResultadoLectura,
} from "@/lib/library/capas-produccion";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const URL_NEURONA_DEFAULT = process.env.NEURONA_URL || "http://localhost:8765";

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

async function obtenerIndiceNeurona(): Promise<RespuestaProduccion> {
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
      return DATOS_VACIOS;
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

    return {
      casos: casosFiltrados,
      capa: datos.capa || ["neurona"],
      actualizado: datos.actualizado || new Date().toISOString(),
    };
  } catch {
    return DATOS_VACIOS;
  }
}

export async function GET(request: NextRequest): Promise<Response> {
  const { searchParams } = new URL(request.url);
  const capa = searchParams.get("capa") as CapaProduccion | null;
  const ruta = searchParams.get("ruta")?.replace(/^\/+/, "").replace(/\/+$/, "") ?? "";
  const archivo = searchParams.get("archivo")?.replace(/^\/+/, "") ?? null;

  if (capa === "produccion-starseed") {
    if (archivo) {
      const rutaArchivo = ruta ? `${ruta}/${archivo}` : archivo;
      try {
        const resultado = await leerArchivoCapa(capa, rutaArchivo);
        if (resultado.esBinario) {
          const uint8 = resultado.contenido as Uint8Array<ArrayBuffer>;
          return new Response(new Blob([uint8]), {
            headers: {
              "Content-Type": resultado.mimeType,
              "Cache-Control": "no-store",
            },
          });
        }
        return NextResponse.json({
          contenido: resultado.contenido,
          mimeType: resultado.mimeType,
          ruta: rutaArchivo,
        });
      } catch {
        return NextResponse.json({ error: "No se pudo leer el archivo" }, { status: 404 });
      }
    }

    if (ruta !== undefined) {
      try {
        const arbol = await listarCarpetaCapa(capa, ruta);
        const itemsConDrive = arbol.items.map((item) => ({
          ...item,
          driveLink: item.tipo === "carpeta" ? obtenerEnlaceDrive(item.ruta) : null,
        }));
        return NextResponse.json({
          ...arbol,
          items: itemsConDrive,
        });
      } catch {
        return NextResponse.json({ error: "No se pudo listar la carpeta" }, { status: 404 });
      }
    }
  }

  const indice = await obtenerIndiceNeurona();
  return NextResponse.json(indice, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Type": "application/json",
    },
  });
}