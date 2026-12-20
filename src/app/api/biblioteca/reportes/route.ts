/**
 * /api/biblioteca/reportes · Reportes privados de fallo o mal uso (contrato 1218 §3).
 *
 * POST { paqueteId, version, tipo, plataforma, descripcion, pasos?, registros?, contacto?, aceptaRegistros? }
 * Valida, recorta cada campo a 10 KB, tacha claves y correos en los registros y entrega al destino de ESA
 * versión: StarSeed OS → cola `starseed_memory_root/olas/reportes-biblioteca.jsonl` + aviso al Chat Director.
 * Otros paquetes → los mantenedores de su manifiesto (cuyo dato aún no está cableado; aquí se informa el destino).
 * Nunca se guarda en comentarios ni se lee desde la ficha pública.
 */

import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";

import {
    ARCHIVO_COLA_OS,
    destinoDeReporte,
    type Reporte,
    validarReporte,
} from "@/lib/library/reportes";
import { publicarMensaje } from "@/lib/mando/chat-director";
import { raizDelProyecto } from "@/lib/mando/raiz";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };

export async function POST(req: Request): Promise<Response> {
  let cuerpo: unknown;
  try {
    cuerpo = await req.json();
  } catch {
    return Response.json({ ok: false, error: "El cuerpo no es JSON válido." }, { status: 400, headers: SIN_CACHE });
  }

  const resultado = validarReporte(cuerpo);
  if (!resultado.ok) {
    return Response.json({ ok: false, errores: resultado.errores }, { status: 400, headers: SIN_CACHE });
  }
  const reporte = resultado.reporte;

  const destino = destinoDeReporte(reporte.paqueteId, []);

  if (destino.via === "cola-os") {
    await entregarColaOS(reporte);
    await avisarDirector(reporte).catch(() => {});
  }

  return Response.json({ ok: true, destino }, { headers: SIN_CACHE });
}

async function entregarColaOS(reporte: Reporte): Promise<void> {
  const carpeta = path.join(raizDelProyecto(), "starseed_memory_root", "olas");
  await mkdir(carpeta, { recursive: true });
  await appendFile(path.join(carpeta, path.basename(ARCHIVO_COLA_OS)), JSON.stringify(reporte) + "\n", "utf8");
}

async function avisarDirector(reporte: Reporte): Promise<void> {
  await publicarMensaje({
    de: "sistema",
    rol: "sistema",
    tipo: "aviso",
    canal: "mando",
    texto: `Nuevo reporte privado de ${reporte.paqueteId}@${reporte.version} (${reporte.tipo}): ${reporte.descripcion}`,
  });
}
