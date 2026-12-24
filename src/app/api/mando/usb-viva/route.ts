/**
 * GET /api/mando/usb-viva — la USB StarSeed Viva desde cualquier neurona (USV1223B). Solo lectura.
 *   ?accion=estado · ?accion=carpeta&ruta= · ?accion=buscar&q= · ?accion=archivo&ruta= (admite Range)
 * Puerta: `guardianMando` (esta máquina, o sesión de una cuenta con acceso a MetaGenesis).
 */
import { guardianMando } from "@/lib/mando/guardian";
import { buscar, servirArchivo, verCarpeta, verEstado } from "@/lib/usb-viva/servidor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;
    const p = new URL(req.url).searchParams;
    const cabeceras = { "Cache-Control": "no-store" };
    try {
        switch (p.get("accion") ?? "estado") {
            case "estado":
                return Response.json(await verEstado(), { headers: cabeceras });
            case "carpeta": {
                const c = await verCarpeta(p.get("ruta"));
                return c ? Response.json(c, { headers: cabeceras }) : Response.json({ error: "Esa carpeta no está en la USB." }, { status: 404, headers: cabeceras });
            }
            case "buscar":
                return Response.json(await buscar((p.get("q") ?? "").slice(0, 200)), { headers: cabeceras });
            case "archivo":
                return await servirArchivo(p.get("ruta"), req.headers.get("range"));
            default:
                return Response.json({ error: "Acción desconocida." }, { status: 400, headers: cabeceras });
        }
    } catch {
        return Response.json({ error: "La USB no respondió. Puede que se acabe de desconectar." }, { status: 503, headers: cabeceras });
    }
}
