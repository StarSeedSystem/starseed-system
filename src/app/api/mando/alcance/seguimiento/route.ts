/**
 * /api/mando/alcance/seguimiento · Panel de seguimiento para el canal Contactos y difusión
 * ─────────────────────────────────────────────────────────────────────────────
 * Ruta SOLO LOCAL (guardianMando): en producción responde 404.
 * Lee el almacén privado `~/.starseed/alcance_seguimiento/` (estadillos y borradores).
 * NUNCA devuelve credenciales ni rutas del disco.
 */
import { guardianMando } from "@/lib/mando/guardian";
import {
  estadoSeguimientoContactos,
  borrarVinculo,
} from "@/lib/alcance/seguimiento-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };
const responder = (cuerpo: unknown, status = 200) =>
  Response.json(cuerpo, { status, headers: SIN_CACHE });

export async function GET(peticion: Request): Promise<Response> {
  const veto = await guardianMando(peticion);
  if (veto) return veto;

  const url = new URL(peticion.url);
  const filtroEstado = url.searchParams.get("estado") || null;
  const idLista = url.searchParams.get("lista") || null;

  try {
    const lista = idLista || null;
    const estado = await estadoSeguimientoContactos(filtroEstado, undefined);
    return responder({ estado });
  } catch (e) {
    return responder({ error: "No se pudo leer el seguimiento de contactos." }, 500);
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

  const accion = typeof crudo.accion === "string" ? crudo.accion.trim() : "";

  try {
    if (accion === "suprimir") {
      const id = typeof crudo.vinculoId === "string" ? crudo.vinculoId.trim() : "";
      if (!id) return responder({ error: "Falta el id del vínculo a borrar." }, 400);
      const r = await borrarVinculo(id);
      return r.ok ? responder({ ok: true }) : responder({ ok: false, error: r.error }, 400);
    }

    return responder({ error: "Acción desconocida: suprimir." }, 400);
  } catch (e) {
    return responder({ error: "No se pudo procesar la acción." }, 500);
  }
}