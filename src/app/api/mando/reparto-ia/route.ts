/**
 * Reparto de IA de este nodo (REP1222B). GET: servidor, nodos que contestan, modelos y reparto en marcha.
 * POST: `{accion:"servidor", encender}`, `{accion:"repartir", modelo, ayudantes}` o `{accion:"apagar"}`.
 */
import { guardianMando } from "@/lib/mando/guardian";
import { cumplirOrden, estadoReparto } from "@/lib/recursos-ia/reparto-nodo-servidor";
import { leerOrden } from "@/lib/recursos-ia/reparto-nodo-tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SIN_CACHE = { "Cache-Control": "no-store" };

function fallo(e: unknown): Response {
    const err = e as { stderr?: string; message?: string };
    return Response.json({ error: `No se pudo: ${(err.stderr || err.message || String(e)).trim().slice(0, 200)}` }, { status: 500, headers: SIN_CACHE });
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    try {
        return Response.json(await estadoReparto(), { headers: SIN_CACHE });
    } catch (e) {
        return fallo(e);
    }
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    try {
        const orden = leerOrden(await peticion.json().catch(() => null), await estadoReparto());
        if ("error" in orden) return Response.json(orden, { status: 400, headers: SIN_CACHE });
        await cumplirOrden(orden);
        return Response.json(await estadoReparto(), { headers: SIN_CACHE });
    } catch (e) {
        return fallo(e);
    }
}
