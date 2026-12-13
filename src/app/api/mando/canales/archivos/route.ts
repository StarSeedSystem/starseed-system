/**
 * /api/mando/canales/archivos · «Carpetas y archivos» de cada canal de dirección (solo lectura)
 * GET ?canal=principal|general|audiovisual|contactos &ruta=<ruta> &ver=lista|archivo|historial
 * Misma puerta que el resto de `/api/mando/*` (`guardianMando`). Contrato:
 * `architecture/canales-espacios-de-trabajo-1212.md`. La lógica está en `espacio-canal-servidor.ts`.
 */
import { guardianMando } from "@/lib/mando/guardian";
import { esCanalEspacio } from "@/lib/canales/espacio-canal";
import { historialEspacio, leerArchivoEspacio, listarEspacio } from "@/lib/canales/espacio-canal-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const q = new URL(peticion.url).searchParams;
    const canal = q.get("canal") ?? "";
    const ruta = q.get("ruta") ?? "";
    const ver = q.get("ver") ?? "lista";
    const cabeceras = { "Cache-Control": "no-store" };
    if (!esCanalEspacio(canal)) {
        return Response.json({ ok: false, error: "Canal desconocido." }, { status: 400, headers: cabeceras });
    }
    if (!ruta) return Response.json({ ok: false, error: "Falta la ruta." }, { status: 400, headers: cabeceras });
    const deps = { raizRepo: process.cwd() };
    const r =
        ver === "archivo" ? await leerArchivoEspacio(canal, ruta, deps)
        : ver === "historial" ? await historialEspacio(canal, ruta, deps)
        : ver === "lista" ? await listarEspacio(canal, ruta, deps)
        : { status: 400, cuerpo: { ok: false, error: "Vista desconocida." } };
    return Response.json(r.cuerpo, { status: r.status, headers: cabeceras });
}
