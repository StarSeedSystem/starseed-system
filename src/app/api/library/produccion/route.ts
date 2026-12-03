// ════════════════════════════════════════════════════════════════════════════
// API: Producción StarSeed (capa personal) — sin claves, datos sin privacidad
// ---------------------------------------------------------------------------
// Sirve el índice de casos de Producción StarSeed desde la neurona del dueño.
// Si la neurona no responde, devuelve datos vacíos (sin datos privados).
// Nada de esto va a Supabase — es local-first.
// ════════════════════════════════════════════════════════════════════════════

import type { ProduccionStarSeedIndex } from "@/lib/library/capas-personales";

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

export async function GET(): Promise<Response> {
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