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
        const body = (await request.json()) as { id?: string; prioridad?: number };
        const id = body.id?.trim();
        const prioridad = body.prioridad;
        if (!id) return Response.json({ ok: false, error: "Falta id" }, { status: 400 });
        if (typeof prioridad !== "number" || prioridad < 1 || prioridad > 3) {
            return Response.json({ ok: false, error: "Prioridad inválida (1-3)" }, { status: 400 });
        }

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
            return Response.json({ ok: false, error: `No se puede cambiar prioridad: está ${espacio.estado}` }, { status: 400 });
        }

        if (espacio.prioridad === prioridad) {
            return Response.json({ ok: true, id, prioridad, mensaje: "Sin cambios" });
        }

        espacio.prioridad = prioridad;

        const tmp = ARCHIVO_SOLICITUDES + ".tmp";
        await writeFile(tmp, JSON.stringify(solicitudes, null, 1), "utf-8");
        await import("node:fs/promises").then((fs) => fs.rename(tmp, ARCHIVO_SOLICITUDES));

        return Response.json({ ok: true, id, prioridad });
    } catch (err) {
        const mensaje = err instanceof Error ? err.message : String(err);
        return Response.json({ ok: false, error: mensaje }, { status: 500 });
    }
}