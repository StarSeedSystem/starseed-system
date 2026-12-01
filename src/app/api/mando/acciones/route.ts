import { guardianMando } from "@/lib/mando/guardian";
import { normalizarPanelHiggsfield } from "@/lib/mando/acciones-alex";
import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export const runtime = "nodejs";

const ejecutarArchivo = promisify(execFile);

const DIR_PRODUCCION = join(homedir(), ".starseed", "produccion");
const DIR_HIGGSFIELD = join(DIR_PRODUCCION, "higgsfield");
const DIR_PAQUETES = join(DIR_PRODUCCION, "paquetes");

function leerJson(ruta: string): unknown {
    try {
        return JSON.parse(readFileSync(ruta, "utf-8"));
    } catch {
        return null;
    }
}

function leerJsonl(ruta: string): unknown[] {
    try {
        return readFileSync(ruta, "utf-8")
            .split("\n")
            .map((linea) => linea.trim())
            .filter(Boolean)
            .flatMap((linea) => {
                try {
                    return [JSON.parse(linea)];
                } catch {
                    return [];
                }
            });
    } catch {
        return [];
    }
}

function leerDirectorioJson(dir: string): Record<string, unknown> {
    const salida: Record<string, unknown> = {};
    try {
        for (const nombre of readdirSync(dir)) {
            if (!nombre.endsWith(".json")) continue;
            const valor = leerJson(join(dir, nombre));
            if (valor !== null) salida[nombre.replace(/\.json$/, "")] = valor;
        }
    } catch {
        return salida;
    }
    return salida;
}

function leerHiggsfield(): Record<string, unknown> {
    const paquetes = leerDirectorioJson(DIR_PAQUETES);
    const paqueteSuelto = leerJson(join(DIR_HIGGSFIELD, "paquete.json"));
    if (paqueteSuelto && typeof paqueteSuelto === "object") paquetes.paquete = paqueteSuelto;

    return {
        cuenta: leerJson(join(DIR_HIGGSFIELD, "cuenta.json")),
        proyectos: leerJson(join(DIR_HIGGSFIELD, "proyectos.json")),
        propuestas: leerJson(join(DIR_HIGGSFIELD, "propuestas.json")),
        aprobaciones: leerJson(join(DIR_HIGGSFIELD, "aprobaciones.json")),
        gastos: leerJsonl(join(DIR_HIGGSFIELD, "gasto.jsonl")),
        presupuestos: leerJson(join(DIR_HIGGSFIELD, "presupuestos.json")),
        catalogo: leerJson(join(DIR_HIGGSFIELD, "catalogo.json")),
        paquetes,
    };
}

export async function GET(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;

    const raiz = process.env.STARSEED_ROOT ?? "/Users/alex/Documents/starseed-os-main";
    const ruta = join(raiz, "starseed_memory_root", "mando", "acciones-de-alex.json");
    const higgsfield = normalizarPanelHiggsfield(leerHiggsfield());

    if (!existsSync(ruta)) {
        return Response.json({ generado: new Date().toISOString(), acciones: [], higgsfield });
    }

    try {
        const contenido = readFileSync(ruta, "utf-8");
        const datos: unknown = JSON.parse(contenido);
        const base =
            datos && typeof datos === "object" && !Array.isArray(datos)
                ? (datos as Record<string, unknown>)
                : { acciones: [] };
        return Response.json({ ...base, higgsfield });
    } catch {
        return Response.json({ generado: new Date().toISOString(), acciones: [], higgsfield });
    }
}

export async function POST(req: Request): Promise<Response> {
    const veto = await guardianMando(req);
    if (veto) return veto;

    const cuerpo: unknown = await req.json().catch(() => null);
    const entrada = cuerpo as { accion?: unknown; id?: unknown; motivo?: unknown } | null;
    const accion = typeof entrada?.accion === "string" ? entrada.accion : "";
    const id = typeof entrada?.id === "string" ? entrada.id.trim() : "";

    if (!id || !["verificar", "aprobar", "rechazar"].includes(accion)) {
        return Response.json({ error: "Acción o identificador no válidos" }, { status: 400 });
    }

    const raiz = process.env.STARSEED_ROOT ?? "/Users/alex/Documents/starseed-os-main";
    const guion = join(raiz, "scripts", "puente", "acciones-de-alex.py");
    const args =
        accion === "aprobar"
            ? [guion, "--aprobar", id]
            : accion === "rechazar"
              ? [
                    guion,
                    "--rechazar",
                    id,
                    ...(typeof entrada?.motivo === "string" && entrada.motivo.trim()
                        ? ["--motivo", entrada.motivo.trim().slice(0, 240)]
                        : []),
                ]
              : [guion, "--verificar", id];

    try {
        // El guion vuelve a medir o resolver la realidad; duplicar aquí esa lógica recrearía el desfase.
        const { stdout } = await ejecutarArchivo("python3", args, {
            cwd: raiz,
            encoding: "utf8",
            timeout: 30_000,
        });
        return new Response(stdout, { headers: { "content-type": "application/json; charset=utf-8" } });
    } catch {
        return Response.json({ error: "No se pudo procesar la acción" }, { status: 500 });
    }
}
