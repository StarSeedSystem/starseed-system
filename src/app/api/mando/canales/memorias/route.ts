/**
 * /api/mando/canales/memorias · memorias y recuerdos por niveles de prioridad de cada canal
 * GET  ?canal=principal|general|audiovisual|contactos → { integrantes, niveles, generadoEn }
 * POST { canal, id, nivel: 1..5 | null } → guarda (o quita) la corrección del dueño en
 *      `starseed_memory_root/mando/canales/prioridades.json` (estado, no repo; escritura atómica).
 * Misma puerta que el resto de `/api/mando/*` (`guardianMando`). Lógica en `memorias-canal-servidor.ts`.
 */
import path from "node:path";
import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { esCanalEspacio } from "@/lib/canales/espacio-canal";
import { validarCorreccion } from "@/lib/canales/memorias-canal";
import { guardarCorreccion, leerMemoriasCanal } from "@/lib/canales/memorias-canal-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS = { "Cache-Control": "no-store" };

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const canal = new URL(peticion.url).searchParams.get("canal") ?? "";
    if (!esCanalEspacio(canal)) {
        return Response.json({ ok: false, error: "Canal desconocido." }, { status: 400, headers: CABECERAS });
    }
    try {
        const r = await leerMemoriasCanal(canal, { raizRepo: raizDelProyecto() });
        return Response.json({ ok: true, canal, ...r }, { headers: CABECERAS });
    } catch {
        return Response.json({ ok: false, error: "No se pudieron leer las memorias de este canal." }, { status: 500, headers: CABECERAS });
    }
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    let cuerpo: unknown;
    try {
        cuerpo = await peticion.json();
    } catch {
        return Response.json({ ok: false, error: "El cuerpo no es JSON válido." }, { status: 400, headers: CABECERAS });
    }
    const v = validarCorreccion(cuerpo);
    if (!v.ok) return Response.json({ ok: false, error: v.error }, { status: 400, headers: CABECERAS });
    try {
        const r = await guardarCorreccion(path.join(raizDelProyecto(), "starseed_memory_root"), v.canal, v.id, v.nivel);
        if (!r.ok) return Response.json({ ok: false, error: r.error }, { status: 409, headers: CABECERAS });
        return Response.json({ ok: true, canal: v.canal, id: v.id, nivel: v.nivel }, { headers: CABECERAS });
    } catch {
        return Response.json({ ok: false, error: "No se pudo guardar la prioridad." }, { status: 500, headers: CABECERAS });
    }
}
