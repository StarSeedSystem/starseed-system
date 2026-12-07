import { readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { guardianMando } from "@/lib/mando/guardian";
import type { EspacioSolicitud, EstadoEspacio } from "@/lib/mando/espacios-tipos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ARCHIVO_SOLICITUDES = path.join(os.homedir(), ".starseed", "espacios", "solicitudes.json");
const VIVOS: EstadoEspacio[] = ["pendiente", "cediendo", "en_curso"];

export async function POST(request: Request): Promise<Response> {
    const veto = await guardianMando(request);
    if (veto) return veto;

    try {
        const body = (await request.json()) as { id?: string };
        const id = body.id?.trim();
        if (!id) return Response.json({ ok: false, error: "Falta id" }, { status: 400 });

        let solicitudes: EspacioSolicitud[] = [];
        try {
            const contenido = await readFile(ARCHIVO_SOLICITUDES, "utf-8");
            const parseado = JSON.parse(contenido);
            if (Array.isArray(parseado)) solicitudes = parseado;
        } catch {
            return Response.json({ ok: false, error: "No hay solicitudes" }, { status: 404 });
        }

        const idx = solicitudes.findIndex((s) => s.id === id);
        if (idx === -1) return Response.json({ ok: false, error: "No encontrado" }, { status: 404 });

        const espacio = solicitudes[idx];
        if (!VIVOS.includes(espacio.estado)) {
            return Response.json({ ok: false, error: `Ya está ${espacio.estado}` }, { status: 400 });
        }

        if (espacio.estado === "en_curso" && espacio.pid) {
            try {
                const { spawn } = await import("node:child_process");
                if (espacio.nodo === "mac") {
                    process.kill(-espacio.pid, "SIGTERM");
                }
            } catch {
                // El proceso ya pudo terminar
            }
        }

        espacio.estado = "cancelado";
        espacio.fin = Date.now() / 1000;
        espacio.motivo = "cancelado a mano";

        const tmp = ARCHIVO_SOLICITUDES + ".tmp";
        await writeFile(tmp, JSON.stringify(solicitudes, null, 1), "utf-8");
        await import("node:fs/promises").then((fs) => fs.rename(tmp, ARCHIVO_SOLICITUDES));

        return Response.json({ ok: true, id });
    } catch (err) {
        const mensaje = err instanceof Error ? err.message : String(err);
        return Response.json({ ok: false, error: mensaje }, { status: 500 });
    }
}