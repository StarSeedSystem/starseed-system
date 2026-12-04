/**
 * GET /api/mando/llm-router — salud del enrutador de modelos (peticiones_llm.py).
 * Lee el estado compartido en starseed_memory_root/salud/estado.json.
 * Nunca devuelve claves, solo nombres de variables, rutas y huellas.
 */
import { guardianMando } from "@/lib/mando/guardian";
import { leerDatosLLMRouter, obtenerOrdenRutasPorSalud } from "@/lib/mando/llm-router-salud";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_CACHE = { "Cache-Control": "no-store" };

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    try {
        const datos = await leerDatosLLMRouter();
        const ahora = new Date();
        const orden = obtenerOrdenRutasPorSalud(datos.rutas, ahora);

        return Response.json(
            { datos, orden, generadoEn: new Date().toISOString() },
            { headers: SIN_CACHE }
        );
    } catch {
        return Response.json(
            { error: "No se pudo leer la salud del enrutador LLM." },
            { status: 500, headers: SIN_CACHE }
        );
    }
}
