/**
 * /api/mando/higgsfield (HGF1129J)
 * ─────────────────────────────────────────────────────────────────────────────
 * Panel de Higgsfield en Genesis: saldo y créditos del mes (aviso al 80 %), gasto
 * por proyecto, propuestas pendientes (proyecto, pieza, modelo, cotización y
 * fotograma de Blender), etapa del paquete por proyecto y modelos sugeridos.
 *
 * GET  → los ficheros de `~/.starseed/produccion/higgsfield` y `…/paquetes`,
 *        resumidos por la función pura `resumirPanelHiggsfield`.
 * POST → { accion: "aprobar" | "rechazar", id, motivo? } delega en el puente de
 *        siempre (`acciones-de-alex.py`), que guarda quién aprobó y cuándo. La
 *        aprobación la pulsa Maggasukha en persona; ningún agente la firma.
 *
 * ⚠️ Solo local (`guardianMando`). Nunca devuelve claves, correos ni rutas del
 * disco: el fotograma se recorta a su nombre de archivo.
 */

import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { resumirPanelHiggsfield, type CrudoHiggsfield } from "@/lib/mando/acciones-alex";
import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ejecutarArchivo = promisify(execFile);
const sinCache = { "Cache-Control": "no-store" };

function dirHiggsfield(): string {
    return path.join(os.homedir(), ".starseed", "produccion", "higgsfield");
}

function dirPaquetes(): string {
    return path.join(os.homedir(), ".starseed", "produccion", "paquetes");
}

async function leerJson(ruta: string): Promise<unknown> {
    try {
        return JSON.parse(await readFile(ruta, "utf-8")) as unknown;
    } catch {
        return null;
    }
}

async function leerJsonl(ruta: string): Promise<unknown[]> {
    try {
        const texto = await readFile(ruta, "utf-8");
        return texto.split("\n").flatMap((linea) => {
            const limpia = linea.trim();
            if (!limpia) return [];
            try {
                return [JSON.parse(limpia) as unknown];
            } catch {
                return [];
            }
        });
    } catch {
        return [];
    }
}

async function leerPaquetes(): Promise<Record<string, unknown>> {
    const salida: Record<string, unknown> = {};
    try {
        const entradas = await readdir(dirPaquetes(), { withFileTypes: true });
        for (const entrada of entradas) {
            if (!entrada.isFile() || !entrada.name.endsWith(".json")) continue;
            const datos = await leerJson(path.join(dirPaquetes(), entrada.name));
            if (datos !== null && typeof datos === "object") {
                salida[entrada.name.replace(/\.json$/, "")] = datos;
            }
        }
    } catch {
        // Todavía no hay paquetes: el panel enseña lo que haya.
    }
    const suelto = await leerJson(path.join(dirHiggsfield(), "paquete.json"));
    if (suelto !== null && typeof suelto === "object") {
        const proyecto = (suelto as Record<string, unknown>).proyecto;
        const clave = typeof proyecto === "string" && proyecto.trim() ? proyecto.trim() : "paquete";
        salida[clave] = suelto;
    }
    return salida;
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    const dir = dirHiggsfield();
    const [cuenta, proyectos, propuestas, presupuestos, gastos, aprobaciones, catalogo, paquetes] =
        await Promise.all([
            leerJson(path.join(dir, "cuenta.json")),
            leerJson(path.join(dir, "proyectos.json")),
            leerJson(path.join(dir, "propuestas.json")),
            leerJson(path.join(dir, "presupuestos.json")),
            leerJsonl(path.join(dir, "gasto.jsonl")),
            leerJson(path.join(dir, "aprobaciones.json")),
            leerJson(path.join(dir, "catalogo.json")),
            leerPaquetes(),
        ]);

    const crudo: CrudoHiggsfield = {
        cuenta,
        proyectos,
        propuestas,
        presupuestos,
        gastos,
        aprobaciones,
        catalogo,
        paquetes,
    };

    return Response.json(resumirPanelHiggsfield(crudo), { headers: sinCache });
}

export async function POST(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    let cuerpo: unknown;
    try {
        cuerpo = await peticion.json();
    } catch {
        return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
    }
    const entrada = typeof cuerpo === "object" && cuerpo !== null ? (cuerpo as Record<string, unknown>) : {};
    const accion = typeof entrada.accion === "string" ? entrada.accion : "";
    const id = typeof entrada.id === "string" ? entrada.id.trim() : "";
    const motivo = typeof entrada.motivo === "string" ? entrada.motivo.trim().slice(0, 240) : "";

    if (!id || (accion !== "aprobar" && accion !== "rechazar")) {
        return Response.json({ error: "Acción o identificador no válidos" }, { status: 400 });
    }

    const raiz = raizDelProyecto();
    const guion = path.join(raiz, "scripts", "puente", "acciones-de-alex.py");
    const idAccion = id.startsWith("higgsfield-") ? id : `higgsfield-${id}`;
    const args =
        accion === "aprobar"
            ? [guion, "--aprobar", idAccion]
            : [guion, "--rechazar", idAccion, ...(motivo ? ["--motivo", motivo] : [])];

    try {
        const { stdout } = await ejecutarArchivo("python3", args, {
            cwd: raiz,
            encoding: "utf8",
            timeout: 30_000,
        });
        const datos = JSON.parse(stdout) as unknown;
        return Response.json(datos, { headers: sinCache });
    } catch {
        return Response.json({ error: "No se pudo registrar la decisión" }, { status: 500 });
    }
}
