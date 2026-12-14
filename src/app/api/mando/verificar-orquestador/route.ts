/**
 * GET /api/mando/verificar-orquestador (VER311-001)
 * ─────────────────────────────────────────────────────────────────────────────
 * Comprueba en vivo que el orquestador `starseed-enjambre.py` corre en esta
 * máquina, que Genesis responde HTTP 200 (su latido) y si hay agentes
 * colgados (>300 s sin avanzar en bytes). Reusa `orquestadoresVivos()` (lee
 * `ps`, nunca devuelve argumentos) y `leerLatidos()`, y juzga con el módulo
 * puro `verificar-orquestador`.
 *
 * Solo local vía `guardianMando` (404 fuera de local/STARSEED_MANDO); jamás
 * devuelve claves, rutas del disco ni la orden de los procesos.
 */

import { guardianMando } from "@/lib/mando/guardian";
import { leerLatidos } from "@/lib/mando/lector-local";
import { orquestadoresVivos } from "@/lib/mando/procesos-orquestador";
import { verificarOrquestador } from "@/lib/mando/verificar-orquestador";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SIN_ALMACEN = { "Cache-Control": "no-store" };

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    // Genesis en 200 se comprueba llamando a su propio latido en bucle local:
    // si esta ruta responde, el servidor está vivo; el código observado es la prueba.
    let genesisHttp: number | null = null;
    try {
        const url = new URL("/api/mando/latido", peticion.url);
        const respuesta = await fetch(url, { signal: AbortSignal.timeout(5000), cache: "no-store" });
        genesisHttp = respuesta.status;
    } catch {
        genesisHttp = null;
    }

    const [procesos, latidos] = await Promise.all([
        orquestadoresVivos().catch(() => []),
        leerLatidos().catch(() => []),
    ]);

    const veredicto = verificarOrquestador({
        procesos: procesos.map((p) => ({ cola: p.cola })),
        genesisHttp,
        agentes: latidos.map((l) => ({
            tarea: l.tarea,
            fase: l.fase,
            quietoSegundos: l.quietoSegundos,
            bytesLog: l.bytesLog,
        })),
        ahoraS: Date.now() / 1000,
    });

    return Response.json(
        { ...veredicto, hora: new Date().toISOString() },
        { status: veredicto.ok ? 200 : 503, headers: SIN_ALMACEN },
    );
}
