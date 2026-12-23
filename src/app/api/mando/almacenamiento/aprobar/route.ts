/**
 * /api/mando/almacenamiento/aprobar (POT1223G)
 * GET: la propuesta del revisor de almacenamiento (nombre, GB, motivo y destino; nunca rutas del disco).
 * POST {id, confirmacion}: aprueba y ejecuta UNA propuesta. `confirmacion` es TRASLADAR o BORRAR, escrita.
 *
 * ⚠️ Aprobar mueve o borra archivos en nombre del dueño: `guardianMando`, y además solo desde ESTA máquina y desde
 * la propia página (`Sec-Fetch-Site: same-origin`), como aprobar una versión de prueba. Un traslado puede durar
 * media hora: si no acaba pronto se responde 202 y el GET dice `enMarcha` y, al terminar, `ultimo`.
 */
import { aprobar, leerPropuesta } from "@/lib/mando/almacen-aprobar";
import { guardianMando } from "@/lib/mando/guardian";
import { esPeticionDeEstaMaquina } from "@/lib/seguridad/misma-maquina";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ESPERA_MS = 20_000;
const responder = (datos: unknown, status = 200) => Response.json(datos, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    return responder(await leerPropuesta());
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    if (!esPeticionDeEstaMaquina(peticion) || peticion.headers.get("sec-fetch-site") !== "same-origin") {
        return responder({ error: "Solo se aprueba desde Genesis en esta Mac." }, 403);
    }
    const cuerpo = (await peticion.json().catch(() => null)) as { id?: unknown; confirmacion?: unknown } | null;
    if (typeof cuerpo?.id !== "string" || !/^[0-9a-f]{12}$/.test(cuerpo.id)) {
        return responder({ error: "Falta el id de la propuesta." }, 400);
    }
    const r = await aprobar(cuerpo.id, cuerpo.confirmacion);
    if (!r.ok) return responder({ error: r.error }, r.status);

    let reloj: ReturnType<typeof setTimeout> | undefined;
    const espera = new Promise<null>((resolver) => { reloj = setTimeout(() => resolver(null), ESPERA_MS); });
    const fin = await Promise.race([r.fin, espera]);
    clearTimeout(reloj);
    if (!fin) return responder({ ok: true, enMarcha: true, id: cuerpo.id }, 202);
    return responder({ ok: fin.aplicado, ...fin }, fin.aplicado ? 200 : 409);
}
