/**
 * /api/mando/canales/propuesta · «Proponer este cambio» a un archivo del canal
 * POST {canal, raizId, ruta, baseSha256, nuevo, nota} → guarda la propuesta (NO toca el archivo) y devuelve
 *      {ok, id, texto}: el mensaje listo para mandar por el canal al director.
 * POST {accion:"encargar", id} → convierte esa propuesta en una cola del enjambre (no toca el archivo ni lanza nada).
 * GET ?canal=&ruta= → propuestas de ese archivo.
 * Misma puerta que el resto de `/api/mando/*` (`guardianMando`). La lógica está en `propuesta-cambio-servidor.ts`.
 */
import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { crearPropuesta, encargarPropuesta, listarPropuestas } from "@/lib/canales/propuesta-cambio-servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS = { "Cache-Control": "no-store" };
const TOPE_CUERPO = 400 * 1024;

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const q = new URL(peticion.url).searchParams;
    const r = await listarPropuestas(q.get("canal") ?? "", q.get("ruta") ?? "", { raizRepo: raizDelProyecto() });
    return Response.json(r.cuerpo, { status: r.status, headers: CABECERAS });
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const texto = await peticion.text().catch(() => "");
    if (texto.length > TOPE_CUERPO) {
        return Response.json({ ok: false, error: "La propuesta es demasiado grande." }, { status: 413, headers: CABECERAS });
    }
    let cuerpo: unknown;
    try {
        cuerpo = JSON.parse(texto);
    } catch {
        return Response.json({ ok: false, error: "La petición no es válida." }, { status: 400, headers: CABECERAS });
    }
    if (cuerpo && typeof cuerpo === "object" && (cuerpo as { accion?: unknown }).accion === "encargar") {
        const e = await encargarPropuesta((cuerpo as { id?: unknown }).id, { raizRepo: raizDelProyecto() });
        return Response.json(e.cuerpo, { status: e.status, headers: CABECERAS });
    }
    const r = await crearPropuesta(cuerpo, { raizRepo: raizDelProyecto() });
    return Response.json(r.cuerpo, { status: r.status, headers: CABECERAS });
}
