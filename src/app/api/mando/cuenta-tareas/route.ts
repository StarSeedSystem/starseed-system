/**
 * /api/mando/cuenta-tareas — la cuenta honesta de tareas para «Procesos en marcha» (POT1223C) — SOLO local.
 *
 * GET → `{ dato, recontando, aviso }`: el último recuento con lista blanca (ni rutas del disco ni nombres de archivo).
 * Si tiene más de 15 minutos se repite en segundo plano: quien pregunta recibe ya el que hay.
 * Puerta: el guardián común de `/api/mando/*` (404 donde la consola está apagada).
 */
import { estadoCuentaTareas } from "@/lib/mando/cuenta-tareas-ruta";
import { guardianMando } from "@/lib/mando/guardian";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    return Response.json(await estadoCuentaTareas(), { headers: { "Cache-Control": "no-store" } });
}
