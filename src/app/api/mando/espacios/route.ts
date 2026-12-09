/**
 * /api/mando/espacios — estado de espacios dedicados y nodos — SOLO local.
 * ─────────────────────────────────────────────────────────────────────────────
 * GET: devuelve el estado actual de los espacios dedicados, nodos y Claude.
 * Puerta: el guardián común de `/api/mando/*` (404 en producción; pasa sin sesión en local).
 * Nunca devuelve claves, tokens ni rutas absolutas del disco del usuario.
 */

import { guardianMando } from "@/lib/mando/guardian";
import { medirHardware } from "@/lib/mando/hardware";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;

    // Leer espacios dedicados desde el disco local
    import("scripts/puente/espacios_dedicados").then((E) => {
        // Medir hardware de la Mac
        const hardware = await medirHardware();
        return Response.json({ hardware }, { headers: { "Cache-Control": "no-store" } });
    }).catch((e) => {
        console.error("Error leyendo espacios dedicados:", e);
        return Response.json(
            { error: "No se pudo leer el estado de los espacios dedicados." },
            { status: 500, headers: { "Cache-Control": "no-store" } }
        );
    });
}