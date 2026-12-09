/**
 * /api/mando/espacios — estado de espacios dedicados y nodos — SOLO local.
 * ─────────────────────────────────────────────────────────────────────────────
 * GET: devuelve el estado actual de los espacios dedicados, nodos y Claude.
 * Puerta: el guardián común de `/api/mando/*` (404 en producción; pasa sin sesión en local).
 * Nunca devuelve claves, tokens ni rutas absolutas del disco del usuario.
 */

import { guardianMando } from "@/lib/mando/guardian";
import { spawn } from "node:child_process";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function runPython(args: string[]): Promise<{ ok: boolean; data?: unknown; error?: string }> {
    return new Promise((resolve) => {
        const script = process.env.SPACIOS_DEDICADOS_SCRIPT ?? "scripts/puente/espacios_dedicados.py";
        const child = spawn("python3", [script, ...args], { stdio: ["ignore", "pipe", "pipe"] });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => (stdout += d.toString()));
        child.stderr.on("data", (d) => (stderr += d.toString()));
        child.on("close", (code) => {
            if (code !== 0) {
                resolve({ ok: false, error: stderr || `código ${code}` });
                return;
            }
            try {
                const data = JSON.parse(stdout.trim());
                resolve({ ok: true, data });
            } catch {
                resolve({ ok: false, error: "salida no es JSON válido" });
            }
        });
        child.on("error", (e) => resolve({ ok: false, error: e.message }));
    });
}

export async function GET(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;

    const result = await runPython(["estado", "--json"]);
    if (!result.ok) {
        return Response.json(
            { error: result.error ?? "No se pudo leer el estado de los espacios dedicados." },
            { status: 500, headers: { "Cache-Control": "no-store" } }
        );
    }
    return Response.json(result.data, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;

    try {
        const body = await request.json();
        const { accion, id, prioridad } = body as { accion: "cancelar" | "prioridad"; id: string; prioridad?: number };

        if (accion === "cancelar") {
            const result = await runPython(["cancelar", id]);
            if (!result.ok) {
                return Response.json({ error: result.error ?? "No se pudo cancelar" }, { status: 500 });
            }
            return Response.json({ ok: true, id }, { headers: { "Cache-Control": "no-store" } });
        }

        if (accion === "prioridad" && typeof prioridad === "number") {
            const result = await runPython(["prioridad", id, String(prioridad)]);
            if (!result.ok) {
                return Response.json({ error: result.error ?? "No se pudo cambiar la prioridad" }, { status: 500 });
            }
            return Response.json(result.data, { headers: { "Cache-Control": "no-store" } });
        }

        return Response.json({ error: "Acción no soportada" }, { status: 400 });
    } catch {
        return Response.json({ error: "Cuerpo inválido" }, { status: 400 });
    }
}