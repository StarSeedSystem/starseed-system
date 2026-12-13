/**
 * GET /api/mando/codigo?accion=listar|leer|buscar&ruta=…&texto=…
 * Explorador de código del programa dentro de MetaGenesis (solo lectura).
 *
 * Ruta solo local: puerta única `guardianMando` (404 fuera de local o sin
 * sesión en producción), lista blanca de carpetas y topes en el módulo puro.
 * Nunca devuelve claves ni rutas absolutas del disco.
 */

import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { guardianMando } from "@/lib/mando/guardian";
import {
    CARPETAS_PERMITIDAS,
    TOPE_RESULTADOS_BUSQUEDA,
    TOPE_TAMANO_LEER,
    buscarTexto,
    esArchivoTexto,
    listarCarpeta,
    leerArchivo,
    type SistemaArchivosInyectado,
} from "@/lib/mando/explorador-codigo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const execFileAsync = promisify(execFile);
const RAIZ = process.cwd();
const CABECERAS = { "Cache-Control": "no-store" } as const;

function rutaDisco(ruta: string): string {
    return path.join(RAIZ, ...ruta.split("/").filter(Boolean));
}

const sistemaReal: SistemaArchivosInyectado = {
    async listar(ruta) {
        const entradas = await readdir(rutaDisco(ruta), { withFileTypes: true });
        return Promise.all(
            entradas.map(async (entrada) => {
                const esCarpeta = entrada.isDirectory();
                let tamano: number | undefined;
                if (!esCarpeta) {
                    try {
                        tamano = (await stat(path.join(rutaDisco(ruta), entrada.name))).size;
                    } catch {
                        tamano = undefined;
                    }
                }
                return { nombre: entrada.name, esCarpeta, tamano };
            }),
        );
    },
    async leerTexto(ruta) {
        return readFile(rutaDisco(ruta), "utf8");
    },
    async estadoGit(ruta) {
        try {
            const { stdout } = await execFileAsync("git", ["status", "--porcelain", "--", ruta], {
                cwd: RAIZ,
                timeout: 5_000,
                windowsHide: true,
            });
            return stdout.trim() ? "cambiado" : "limpio";
        } catch {
            return "limpio";
        }
    },
};

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    const url = new URL(peticion.url);
    const accion = (url.searchParams.get("accion") ?? "listar").trim().toLowerCase();
    const ruta = url.searchParams.get("ruta") ?? "";

    if (accion === "listar") {
        const r = await listarCarpeta(ruta, sistemaReal);
        const cuerpo = r.ok
            ? {
                  ...r,
                  carpetasPermitidas: [...CARPETAS_PERMITIDAS],
                  entradas: r.entradas.map((e) => ({ ...e, esTexto: !e.esCarpeta && esArchivoTexto(e.ruta) })),
              }
            : r;
        return Response.json(cuerpo, { status: r.ok ? 200 : 400, headers: CABECERAS });
    }
    if (accion === "leer") {
        const r = await leerArchivo(ruta, sistemaReal);
        const cuerpo = { ...r, topeTamano: TOPE_TAMANO_LEER };
        return Response.json(cuerpo, { status: r.ok ? 200 : 400, headers: CABECERAS });
    }
    if (accion === "buscar") {
        const texto = url.searchParams.get("texto") ?? "";
        const r = await buscarTexto(texto, ruta, sistemaReal);
        const cuerpo = { ...r, topeResultados: TOPE_RESULTADOS_BUSQUEDA };
        return Response.json(cuerpo, { status: r.ok ? 200 : 400, headers: CABECERAS });
    }
    return Response.json({ ok: false, error: "Acción no válida." }, { status: 400, headers: CABECERAS });
}
