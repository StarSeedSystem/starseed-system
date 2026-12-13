/**
 * GET /api/mando/versiones-capas (2026-12-12)
 * ─────────────────────────────────────────────────────────────────────────────
 * La «Línea de versiones por capa» y las «Compilaciones en lista» de MetaGenesis › Publicación › Actualizaciones,
 * en una sola lectura. Solo lectura; mismo guardián que las demás rutas `/api/mando/*`. Nunca devuelve rutas del
 * disco ni claves: cada fila sale del registro de capas, de la autopublicación o del estado del director de pruebas.
 */

import { guardianMando } from "@/lib/mando/guardian";
import { reunirVersionesCapas } from "@/lib/mando/versiones-capas-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    try {
        return Response.json(await reunirVersionesCapas(), { headers: { "Cache-Control": "no-store" } });
    } catch {
        return Response.json({ error: "No se pudo leer la línea de versiones." }, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
}
