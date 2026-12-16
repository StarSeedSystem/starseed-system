/**
 * /api/mando/canales/archivos · «Carpetas y archivos» de cada canal de dirección (solo lectura)
 * GET ?canal=principal|general|audiovisual|contactos &ruta=<ruta> &ver=lista|archivo|bytes|historial|arbol|buscar (arbol: [&raiz=<id>][&profundidad=1..4], sin ruta; buscar: &q=<consulta>, sin ruta)
 * Misma puerta que el resto de `/api/mando/*` (`guardianMando`). Contrato:
 * `architecture/canales-espacios-de-trabajo-1212.md`. La lógica está en `espacio-canal-servidor.ts`.
 */
import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { esCanalEspacio } from "@/lib/canales/espacio-canal";
import { arbolEspacio, buscarEspacio, compararEspacio, historialEspacio, leerArchivoEspacio, leerBytesEspacio, listarEspacio, versionEspacio } from "@/lib/canales/espacio-canal-servidor";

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
    if (ver === "buscar") {
        const r = await buscarEspacio(canal, q.get("q"), { raizRepo: raizDelProyecto() });
        return Response.json(r.cuerpo, { status: r.status, headers: cabeceras });
    }
    if (ver === "arbol") {
        const prof = q.get("profundidad");
        const r = await arbolEspacio(
            canal,
            { raizId: q.get("raiz") || undefined, profundidad: prof === null || prof === "" ? undefined : Number(prof) },
            { raizRepo: raizDelProyecto() },
        );
        return Response.json(r.cuerpo, { status: r.status, headers: cabeceras });
    }
    if (!ruta) return Response.json({ ok: false, error: "Falta la ruta." }, { status: 400, headers: cabeceras });
    const deps = { raizRepo: raizDelProyecto() };
    if (ver === "bytes") {
        const b = await leerBytesEspacio(canal, ruta, deps);
        if (b.status === 200 && "bytes" in b) {
            return new Response(new Uint8Array(b.bytes), {
                status: 200,
                headers: {
                    "Content-Type": b.tipo,
                    "Cache-Control": "no-store",
                    "X-Content-Type-Options": "nosniff",
                    "Content-Disposition": "inline",
                },
            });
        }
        const cuerpo = "cuerpo" in b ? b.cuerpo : { ok: false, error: "No pude abrir esa imagen." };
        return Response.json(cuerpo, { status: b.status, headers: cabeceras });
    }
    const sha = q.get("sha") ?? "";
    const r =
        ver === "version" ? await versionEspacio(canal, ruta, sha, deps)
        : ver === "comparar" ? await compararEspacio(canal, ruta, sha, deps)
        : ver === "archivo" ? await leerArchivoEspacio(canal, ruta, deps)
        : ver === "historial" ? await historialEspacio(canal, ruta, deps)
        : ver === "lista" ? await listarEspacio(canal, ruta, deps)
        : { status: 400, cuerpo: { ok: false, error: "Vista desconocida." } };
    return Response.json(r.cuerpo, { status: r.status, headers: cabeceras });
}
