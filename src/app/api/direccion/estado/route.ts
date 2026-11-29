/**
 * GET /api/direccion/estado (DIR1128G)
 * ─────────────────────────────────────────────────────────────────────────────
 * Endpoint público y de solo lectura que devuelve el último evento
 * 'estado-direccion' del bus `relevo_eventos` (tipo=estado-direccion,
 * quien=direccion-estado).
 *
 * Respuesta:
 *   200 { v: 1, t, enjambre, publicacion, pruebas, mac, antigüedad_s }
 *   200 { v: 1, sin_datos: true } si no hay evento.
 *
 * Cabeceras:
 *   Cache-Control: public, max-age=60
 *
 * No acepta POST ni parámetros. No escribe nada.
 */

import { createClient } from "@/utils/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIPO_EVENTO = "estado-direccion";
const QUIEN_EVENTO = "direccion-estado";

export async function GET(): Promise<Response> {
    try {
        const supabase = await createClient();

        const { data, error } = await supabase
            .from("relevo_eventos")
            .select("id, t, datos")
            .eq("tipo", TIPO_EVENTO)
            .eq("quien", QUIEN_EVENTO)
            .order("id", { ascending: false })
            .limit(1);

        if (error || !data || data.length === 0) {
            return Response.json(
                { v: 1, sin_datos: true },
                {
                    headers: {
                        "Content-Type": "application/json; charset=utf-8",
                        "Cache-Control": "public, max-age=60",
                    },
                },
            );
        }

        const fila = data[0];
        const datos = (fila.datos ?? {}) as Record<string, unknown>;
        const tEvento = String(fila.t ?? "");
        const ahora = Date.now();
        const tEventoMs = Date.parse(tEvento);
        const antigüedad_s = Number.isFinite(tEventoMs) ? Math.max(0, Math.floor((ahora - tEventoMs) / 1000)) : 0;

        const respuesta = {
            v: 1,
            t: tEvento,
            enjambre: datos.enjambre ?? {},
            publicacion: datos.publicacion ?? {},
            pruebas: datos.pruebas ?? {},
            mac: datos.mac ?? {},
            antigüedad_s,
        };

        return Response.json(respuesta, {
            headers: {
                "Content-Type": "application/json; charset=utf-8",
                "Cache-Control": "public, max-age=60",
            },
        });
    } catch {
        // En cualquier error inesperado, devolvemos sin_datos para no romper el cliente
        return Response.json(
            { v: 1, sin_datos: true },
            {
                headers: {
                    "Content-Type": "application/json; charset=utf-8",
                    "Cache-Control": "public, max-age=60",
                },
            },
        );
    }
}

// No exportamos POST, PUT, DELETE, etc. → Next.js devuelve 405 automáticamente.