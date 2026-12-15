/**
 * /api/mando/alcance/seguimiento (INV1025P) · seguimiento de contactos por canal
 * ─────────────────────────────────────────────────────────────────────────────
 * Ruta SOLO LOCAL (guardianMando, como /api/mando/alcance): en producción
 * responde 404 y JAMÁS devuelve claves, credenciales ni rutas del disco.
 *
 * GET  `?id=<vinculo>` → `{ vista }` con el estado de seguimiento y todo lo
 *        que el panel pinta; la dirección del destino se resuelve SOLO para
 *        mostrarla en la confirmación (R5: nunca se guarda).
 * GET  `?resumen=1` → `{ ok, resumen, embudo }` con conteos por estado y embudo
 *        calculado (sin datos personales, sin ids, sin nombres).
 * POST `{ accion, id, … }`
 *   · `leer`          Devuelve el estado actual del vínculo.
 *   · `anotar-nota`   Añade una nota activa al vínculo { texto, autor, proximoPaso, proximoPasoFecha }.
 *   · `anotar-recuerdo` Añade un recuerdo al vínculo { mensaje, autor }.
 *   · `marcar`        Marca el estado del vínculo { estado }.
 *
 * Lo que toca disco y red vive en `src/lib/alcance/seguimiento-servidor.ts` (SOLO servidor).
 */
import { guardianMando } from "@/lib/mando/guardian";
import {
  leerVinculo, anadirNota, anadirRecuerdo, marcarVinculo, resumenSeguimiento,
} from "@/lib/alcance/seguimiento-servidor";
import { construirEmbudo } from "@/lib/alcance/embudo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

/** Id de la petición, validado; "" si no es un id razonable. PURA. */
function idDe(v: unknown): string {
  return typeof v === "string" && v.trim() && v.trim().length <= 160 ? v.trim() : "";
}

export async function GET(peticion: Request): Promise<Response> {
  const veto = await guardianMando(peticion);
  if (veto) return veto;
  const params = new URL(peticion.url).searchParams;
  const quiereResumen = params.get("resumen") === "1";
  if (quiereResumen) {
    try {
      const resumen = await resumenSeguimiento(
        {
          readdir: async (ruta: string) => (await import("node:fs/promises")).readdir(ruta),
          readFile: async (ruta: string, encoding: "utf-8") => (await import("node:fs/promises")).readFile(ruta, encoding),
        },
        {}
      );
      return responder({ ok: true, resumen, embudo: construirEmbudo(resumen) });
    } catch {
      return responder({ error: "No se pudo generar el resumen de seguimiento." }, 500);
    }
  }
  const id = idDe(params.get("id"));
  if (!id) return responder({ error: "Falta el id del vínculo de contacto." }, 400);
  try {
    const vista = await leerVinculo(id);
    if (!vista) return responder({ error: "No existe ese vínculo de contacto." }, 404);
    return responder({ vista });
  } catch {
    return responder({ error: "No se pudo leer el estado del vínculo." }, 500);
  }
}

export async function POST(peticion: Request): Promise<Response> {
  const veto = await guardianMando(peticion);
  if (veto) return veto;
  let crudo: Record<string, unknown>;
  try {
    crudo = (await peticion.json()) as Record<string, unknown>;
  } catch {
    return responder({ error: "Cuerpo JSON inválido." }, 400);
  }
  const accion = texto(crudo.accion, 40);
  const id = idDe(crudo.id);
  if (!id) return responder({ error: "Falta el id del vínculo de contacto." }, 400);

  try {
    if (accion === "leer") {
      const r = await leerVinculo(id);
      return r ? responder({ vista: r }) : responder({ error: "No se pudo leer." }, 404);
    }
    if (accion === "anotar-nota") {
      const r = await anadirNota(id, {
        texto: texto(crudo.texto, 500),
        autor: texto(crudo.autor, 100),
        proximoPaso: texto(crudo.proximoPaso, 200),
        proximoPasoFecha: texto(crudo.proximoPasoFecha, 100),
      });
      return r.ok ? responder({ ok: true }) : responder({ error: r.error ?? "No se pudo anotar." }, 400);
    }
    if (accion === "anotar-recuerdo") {
      const r = await anadirRecuerdo(id, texto(crudo.mensaje, 1000), texto(crudo.autor, 100));
      return r.ok ? responder({ ok: true }) : responder({ error: r.error ?? "No se pudo anotar." }, 400);
    }
    if (accion === "marcar") {
      const r = await marcarVinculo(id, texto(crudo.estado, 30));
      return r.ok ? responder({ ok: true }) : responder({ error: r.error ?? "No se pudo marcar." }, 400);
    }
    return responder({ error: "Acción desconocida: leer, anotar-nota, anotar-recuerdo o marcar." }, 400);
  } catch {
    return responder({ error: "No se pudo guardar el cambio del vínculo." }, 500);
  }
}

function responder(cuerpo: unknown, status = 200): Response {
  return Response.json(cuerpo, { status, headers: SIN_CACHE });
}