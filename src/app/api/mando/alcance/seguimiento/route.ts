/**
 * /api/mando/alcance/seguimiento (CON1206F) · panel del canal «Contactos y difusión»
 * ─────────────────────────────────────────────────────────────────────────────
 * Ruta SOLO LOCAL (guardianMando): en producción responde 404 y JAMÁS devuelve
 * claves, credenciales ni rutas del disco.
 *
 * GET  → la vista de contactos con listas, estados, notas activas y borradores
 *        que esperan aprobación.
 */
import { guardianMando } from "@/lib/mando/guardian";
import {
    leerVistaContactos,
    leerBorradoresPendientes,
    type PanelContactosVista,
    type BorradoresVista,
} from "@/lib/alcance/seguimiento-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    try {
        const vista = await leerVistaContactos();
        const borradores = await leerBorradoresPendientes();

        return Response.json(
            {
                vista,
                borradores,
                generadoEn: new Date().toISOString(),
            },
            { headers: SIN_CACHE },
        );
    } catch (err) {
        const detalle = err instanceof Error ? err.message : String(err);
        return Response.json({ error: `No se pudo leer el seguimiento de contactos: ${detalle}` }, {
            status: 500,
            headers: SIN_CACHE,
        });
    }
}