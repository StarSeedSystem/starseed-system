import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
import { vistaBucle, type VistaBucle, type FaseBucle } from "@/lib/mando/bucle-automejora";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RUTA_BAP_ESTADO = path.join(os.homedir(), ".starseed", "produccion", "bap-estado.json");

async function leerEstadoBap(): Promise<{ fase?: string; iteracion?: number; motivo?: unknown; faseAnterior?: string } | null> {
    try {
        const contenido = await readFile(RUTA_BAP_ESTADO, "utf-8");
        return JSON.parse(contenido) as { fase?: string; iteracion?: number; motivo?: unknown; faseAnterior?: string };
    } catch {
        return null;
    }
}

export async function GET(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;

    const estadoCrudo = await leerEstadoBap();
    const vista: VistaBucle = vistaBucle(estadoCrudo);

    return Response.json(
        {
            vista,
            estado: estadoCrudo,
        },
        { headers: { "Cache-Control": "no-store" } },
    );
}

export type { FaseBucle };