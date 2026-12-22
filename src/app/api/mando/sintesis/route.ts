/**
 * Síntesis diarias por canal (SIN1222). GET: lo último que contó el motor (vive en el A1). POST `{canal, texto}`: una orden,
 * la misma frase que en el chat («pausa una semana», «a las 7:30», «ahora»). Pasa por `sintesis_canales_enlace.py`.
 */
import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { ordenSintesis, type RespuestaSintesis, type SintesisCanal } from "@/lib/mando/sintesis-canales-tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SIN_CACHE = { "Cache-Control": "no-store" };
const correr = promisify(execFile);

interface Enlace {
    t?: number;
    motor?: { canales?: SintesisCanal[] };
    fallo?: { motivo?: string } | null;
}

async function leer(): Promise<RespuestaSintesis> {
    const ruta = path.join(homedir(), ".starseed", "sintesis-canales", "enlace.json");
    const e = await readFile(ruta, "utf8").then((x) => JSON.parse(x) as Enlace).catch(() => ({}) as Enlace);
    return {
        canales: e.motor?.canales ?? [],
        hace_ms: e.t ? Math.max(0, Date.now() - e.t * 1000) : null,
        fallo: e.fallo?.motivo ?? null,
    };
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    return Response.json(await leer(), { headers: SIN_CACHE });
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const orden = ordenSintesis(await peticion.json().catch(() => null));
    if ("error" in orden) return Response.json(orden, { status: 400, headers: SIN_CACHE });
    try {
        await correr("python3", ["scripts/puente/sintesis_canales_enlace.py", "--orden", orden.canal, orden.texto], {
            cwd: raizDelProyecto(),
            timeout: 55_000,
        });
        return Response.json(await leer(), { headers: SIN_CACHE });
    } catch {
        // La orden ya quedó guardada: el cartero la lleva en su próxima vuelta.
        const aviso = "El A1 no contestó a tiempo. Tu cambio está guardado y se aplicará en unos minutos.";
        return Response.json({ ...(await leer()), fallo: aviso }, { status: 202, headers: SIN_CACHE });
    }
}
