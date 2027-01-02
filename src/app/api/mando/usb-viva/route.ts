/**
 * GET /api/mando/usb-viva — la USB StarSeed Viva desde cualquier neurona (USV1223B). Sus archivos, solo lectura.
 *   ?accion=estado · ?accion=carpeta&ruta= · ?accion=buscar&q= · ?accion=archivo&ruta= (admite Range) · ?accion=sobras
 * POST { id, decision: "borrar" | "conservar" | "nada" } — anota qué se hace con un grupo de la revisión mensual
 *   (USV0101A). Solo un dueño de MetaGenesis, o la propia página en esta Mac. Aquí no se borra nada.
 * Puerta: `guardianMando` (esta máquina, o sesión de una cuenta con acceso a MetaGenesis).
 */
import { createClient as clienteConToken } from "@supabase/supabase-js";
import { guardianMando } from "@/lib/mando/guardian";
import { esPeticionDeEstaMaquina } from "@/lib/seguridad/misma-maquina";
import { createClient } from "@/utils/supabase/server";
import { decidirSobras, verSobras } from "@/lib/usb-viva/sobras-servidor";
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
            case "sobras":
                return Response.json(await verSobras(), { headers: cabeceras });
            default:
                return Response.json({ error: "Acción desconocida." }, { status: 400, headers: cabeceras });
        }
    } catch {
        return Response.json({ error: "La USB no respondió. Puede que se acabe de desconectar." }, { status: 503, headers: cabeceras });
    }
}

/** Borrar es cosa de quien manda en MetaGenesis, no de cualquier cuenta que pueda mirar ni de un proceso suelto. */
async function puedeDecidir(req: Request): Promise<boolean> {
    const token = req.headers.get("authorization")?.match(/^Bearer\s+(\S{20,})$/)?.[1];
    // Sin token manda la cookie o el estar en esta Mac: entonces tiene que venir de la propia página.
    if (!token && req.headers.get("sec-fetch-site") !== "same-origin") return false;
    if (!token && esPeticionDeEstaMaquina(req)) return true;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anon) return false;
    const sb = token
        ? clienteConToken(url, anon, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers: { Authorization: `Bearer ${token}` } } })
        : await createClient();
    const { data, error } = await sb.rpc("es_metagenesis_dueno");
    return !error && data === true;
}

export async function POST(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;
    const cabeceras = { "Cache-Control": "no-store" };
    const c = (await req.json().catch(() => null)) as { id?: unknown; decision?: unknown } | null;
    const decision = c?.decision;
    if (typeof c?.id !== "string" || (decision !== "borrar" && decision !== "conservar" && decision !== "nada")) {
        return Response.json({ error: "Falta qué se decide." }, { status: 400, headers: cabeceras });
    }
    try {
        if (!(await puedeDecidir(req))) return Response.json({ error: "Solo un dueño de MetaGenesis decide qué se borra de la USB." }, { status: 403, headers: cabeceras });
        if (!(await decidirSobras(c.id, decision))) return Response.json({ error: "Esa parte de la lista cambió. Vuelve a mirarla." }, { status: 409, headers: cabeceras });
        return Response.json(await verSobras(), { headers: cabeceras });
    } catch {
        return Response.json({ error: "No se pudo guardar la decisión." }, { status: 503, headers: cabeceras });
    }
}
