// ════════════════════════════════════════════════════════════════════════════
// API: Fichas de la Biblioteca (tanda 1213) agrupadas por paso de producción
// -----------------------------------------------------------------------------
// Sirve los ids de fichas por etapa para que el canal de producción sugiera
// la herramienta correcta en cada paso. Usa el módulo puro pasos-1213.ts.
// ════════════════════════════════════════════════════════════════════════════

import { NextResponse } from "next/server";
import { cargarTanda1213 } from "@/lib/library/repos-1213";
import { fichasPorPasoDesdeJSON } from "@/lib/library/pasos-1213";
import type { EtapaProduccion } from "@/lib/library/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

// Caché en memoria (la tanda 1213 no cambia en caliente)
let cache: { data: Record<EtapaProduccion, string[]>; timestamp: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000; // 10 minutos

export async function GET(): Promise<Response> {
    const now = Date.now();
    if (cache && now - cache.timestamp < CACHE_TTL) {
        return NextResponse.json(cache.data, { headers: { "Cache-Control": "no-store" } });
    }

    try {
        const fichas = await cargarTanda1213();
        const agrupadas = fichasPorPasoDesdeJSON(fichas);
        cache = { data: agrupadas, timestamp: now };
        return NextResponse.json(agrupadas, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        const msg = error instanceof Error ? error.message : "Error interno";
        return NextResponse.json({ error: msg }, { status: 500, headers: { "Cache-Control": "no-store" } });
    }
}
