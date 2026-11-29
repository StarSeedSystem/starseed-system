/**
 * GET /api/direccion/estado (DIR1128G)
 * ─────────────────────────────────────────────────────────────────────────────
 * Endpoint público de solo lectura que devuelve el último estado de la dirección
 * publicado en el bus `relevo_eventos`.
 *
 * ⚠️ Seguridad: sin autenticación, sin escritura, sin parámetros.
 * Consulta: tipo='estado-direccion', quien='direccion-estado', order=id.desc, limit=1.
 * Respuesta: evento completo + antiguedad_s (segundos desde el evento).
 * Si no hay evento: 200 con {v:1, sin_datos:true}.
 * Cache-Control: public, max-age=60.
 */

import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE_MAX_AGE = 60;

interface EventoBus {
    id: number;
    t: string;
    tipo: string;
    quien: string;
    tarea: string | null;
    texto: string;
    datos: Record<string, unknown>;
}

export async function GET(): Promise<Response> {
    const supabase = await createClient();

    const { data, error } = await supabase
        .from("relevo_eventos")
        .select("id,t,tipo,quien,tarea,texto,datos")
        .eq("tipo", "estado-direccion")
        .eq("quien", "direccion-estado")
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();

    const ahora = Date.now();

    if (error || !data) {
        return new Response(
            JSON.stringify({ v: 1, sin_datos: true, t: new Date().toISOString() }, null, 2),
            {
                status: 200,
                headers: {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": `public, max-age=${CACHE_MAX_AGE}`,
                },
            }
        );
    }

    const evento = data as EventoBus;
    const tsEvento = Date.parse(evento.t);
    const antiguedad_s = Number.isFinite(tsEvento) ? Math.max(0, Math.floor((ahora - tsEvento) / 1000)) : null;

    const respuesta = {
        ...evento,
        datos: {
            ...evento.datos,
            antiguedad_s,
        },
    };

    return new Response(JSON.stringify(respuesta, null, 2), {
        status: 200,
        headers: {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": `public, max-age=${CACHE_MAX_AGE}`,
        },
    });
}