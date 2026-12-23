/**
 * Potencia de Claude (NIV1222A). GET: nivel, si Claude puede trabajar ahora y con qué modelo va cada especialista.
 * POST: `{nivel}` o `{especialista, modelo}`. Todo pasa por `scripts/puente/nivelador_claude.py`, la misma puerta
 * que leen el enjambre y los directores.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { compartirCalculo } from "@/lib/mando/calculo-compartido";
import { guardianMando } from "@/lib/mando/guardian";
import { argumentosNivelador, type EstadoNivelador } from "@/lib/mando/nivelador-claude-tipos";
import { raizDelProyecto } from "@/lib/mando/raiz";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SIN_CACHE = { "Cache-Control": "no-store" };
const correr = promisify(execFile);

async function guion(args: string[]): Promise<string> {
    const { stdout } = await correr("python3", ["scripts/puente/nivelador_claude.py", ...args], {
        cwd: raizDelProyecto(),
        timeout: 50_000,
        maxBuffer: 1_000_000,
    });
    return stdout;
}

/** Preguntar al CLI de Claude tarda (40 s con la Mac sin memoria): con una respuesta anterior nadie espera a la nueva. */
const leerEstado = compartirCalculo(
    async () => JSON.parse(await guion(["estado", "--json"])) as EstadoNivelador,
    20_000,
    () => Date.now(),
    250,
);

function fallo(e: unknown): Response {
    const err = e as { stderr?: string; message?: string };
    const detalle = (err.stderr || err.message || String(e)).trim().slice(0, 200);
    return Response.json({ error: `No pude usar el nivelador: ${detalle}` }, { status: 500, headers: SIN_CACHE });
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    try {
        return Response.json(await leerEstado(), { headers: SIN_CACHE });
    } catch (e) {
        return fallo(e);
    }
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const orden = argumentosNivelador(await peticion.json().catch(() => null));
    if ("error" in orden) return Response.json(orden, { status: 400, headers: SIN_CACHE });
    try {
        const estado = JSON.parse(await guion([...orden.args, "--json"])) as EstadoNivelador;
        leerEstado.olvidar();
        leerEstado.sembrar(estado, Date.now());
        return Response.json(estado, { headers: SIN_CACHE });
    } catch (e) {
        return fallo(e);
    }
}
