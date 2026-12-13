/**
 * /api/mando/canales/sincronia · estado de sincronía por servidor de las carpetas de cada canal (solo lectura)
 * GET ?canal=principal|general|audiovisual|contactos
 * Misma puerta que el resto de `/api/mando/*` (`guardianMando`). La lógica está en `sincronia-canal-servidor.ts`.
 */
import { guardianMando } from "@/lib/mando/guardian";
import { esCanalEspacio } from "@/lib/canales/espacio-canal";
import { estadoSincronia } from "@/lib/canales/sincronia-canal-servidor";
import { raizDelProyecto } from "@/lib/mando/raiz";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const cabeceras = { "Cache-Control": "no-store" };
    const canal = new URL(peticion.url).searchParams.get("canal") ?? "";
    if (!esCanalEspacio(canal)) {
        return Response.json({ ok: false, error: "Canal desconocido." }, { status: 400, headers: cabeceras });
    }
    try {
        const cuerpo = await estadoSincronia(canal, { raizRepo: raizDelProyecto() });
        return Response.json({ ok: true, ...cuerpo }, { headers: cabeceras });
    } catch {
        return Response.json({ ok: false, error: "No se pudo medir la sincronía ahora." }, { status: 500, headers: cabeceras });
    }
}
