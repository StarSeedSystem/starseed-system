// ════════════════════════════════════════════════════════════════════════════
// API: Producción StarSeed (capa personal) — sin claves, datos sin privacidad
// ---------------------------------------------------------------------------
// Sirve el índice de casos de Producción StarSeed desde la neurona del dueño.
// Soporta listado de carpetas y lectura de archivos por ruta dentro de la capa.
// Si la neurona no responde, devuelve datos vacíos (sin datos privados).
// Nada de esto va a Supabase — es local-first.
// ════════════════════════════════════════════════════════════════════════════

import { NextRequest, NextResponse } from "next/server";
import type { ProduccionStarSeedIndex } from "@/lib/library/capas-personales";
import {
  listarCarpetaCapa,
  leerArchivoCapa,
  validarRutaSegura,
  type CapaProduccionContenido,
  type ArchivoCapaProduccion,
} from "@/lib/library/capa-produccion";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const CAPA_NOMBRE = "produccion-starseed";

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

export async function GET(request: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const accion = searchParams.get("accion") || "indice";
  const ruta = searchParams.get("ruta") || "";

  const urlBase = process.env.NEURONA_URL || "http://localhost:8765";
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
      return NextResponse.json(DATOS_VACIOS, {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        },
      });
    }

    const datos = (await respuesta.json()) as ProduccionStarSeedIndex;

    if (accion === "carpeta") {
      if (!validarRutaSegura(ruta)) {
        return NextResponse.json(
          { error: "Ruta no válida" },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const contenido = await listarCarpetaCapa(ruta, CAPA_NOMBRE);
      return NextResponse.json(contenido, {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        },
      });
    }

    if (accion === "archivo") {
      if (!validarRutaSegura(ruta)) {
        return NextResponse.json(
          { error: "Ruta de archivo no válida" },
          { status: 400, headers: { "Cache-Control": "no-store" } }
        );
      }

      const archivo = await leerArchivoCapa(ruta, CAPA_NOMBRE);
      return NextResponse.json(archivo, {
        headers: {
          "Cache-Control": "no-store",
          "Content-Type": "application/json",
        },
      });
    }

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

    return NextResponse.json(respuestaFiltrada, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      },
    });
  } catch {
    return NextResponse.json(DATOS_VACIOS, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": "application/json",
      },
    });
  }
}