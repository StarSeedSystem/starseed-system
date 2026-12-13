/**
 * /api/mando/memorias-canal · memorias y recuerdos por canal y nivel (solo local).
 * GET ?canal=principal|general|audiovisual|contactos → lista por canal y nivel.
 * GET ?archivo=<ruta> → texto redactado de un archivo válido del árbol.
 * Misma puerta que el resto de /api/mando/* (guardianMando): 404 en producción.
 */
import { lstat, readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { guardianMando } from "@/lib/mando/guardian";
import { extraerTitulo, redactarTexto } from "@/lib/mando/memorias";
import { raizDelProyecto } from "@/lib/mando/raiz";
import {
    canalValido, listarMemoriasCanal, nivelDeRuta, rutaMemoriaValida,
    type EntradaArbol,
} from "@/lib/mando/memorias-canal";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CABECERAS = { "Cache-Control": "no-store" };
const RAICES: readonly string[] = [
    "starseed_memory_root/soul", "starseed_memory_root/ego", "starseed_memory_root/memory",
    "starseed_memory_root/tasks", "starseed_memory_root/logs", "starseed_memory_root/mando/director",
];
const TOPE_ARCHIVOS = 2000;
const TOPE_TEXTO_BYTES = 256 * 1024;

async function recorrer(raizRepo: string, relativa: string, salida: EntradaArbol[], profundidad: number): Promise<void> {
    if (salida.length >= TOPE_ARCHIVOS || profundidad < 0) return;
    let nombres: string[] = [];
    try { nombres = await readdir(path.join(raizRepo, relativa)); } catch { return; }
    for (const nombre of nombres.sort()) {
        if (salida.length >= TOPE_ARCHIVOS) return;
        const ruta = `${relativa}/${nombre}`;
        let st;
        try { st = await lstat(path.join(raizRepo, ruta)); } catch { continue; }
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) {
            if (profundidad > 0) await recorrer(raizRepo, ruta, salida, profundidad - 1);
        } else if (st.isFile()) {
            let titulo: string | undefined;
            try {
                const texto = await readFile(path.join(raizRepo, ruta), "utf8");
                titulo = extraerTitulo(texto, nombre);
            } catch { titulo = undefined; }
            salida.push({ ruta, titulo, modificado: st.mtime.toISOString(), tamano: st.size });
        }
    }
}

async function leerArbol(raizRepo: string): Promise<EntradaArbol[]> {
    const salida: EntradaArbol[] = [];
    for (const raiz of RAICES) await recorrer(raizRepo, raiz, salida, 2);
    return salida;
}

async function leerArchivoSeguro(raizRepo: string, rutaCruda: string): Promise<Response> {
    if (!rutaMemoriaValida(rutaCruda)) {
        return Response.json({ ok: false, error: "Ruta no válida." }, { status: 400, headers: CABECERAS });
    }
    const nivel = nivelDeRuta(rutaCruda);
    if (!nivel) return Response.json({ ok: false, error: "Ruta no válida." }, { status: 400, headers: CABECERAS });
    const destino = path.join(raizRepo, rutaCruda);
    try {
        const st = await lstat(destino);
        if (!st.isFile() || st.isSymbolicLink()) {
            return Response.json({ ok: false, error: "No se encontró esa memoria." }, { status: 404, headers: CABECERAS });
        }
        if (st.size > TOPE_TEXTO_BYTES) {
            return Response.json({ ok: false, error: "Esa memoria es demasiado grande para abrirla aquí." }, { status: 413, headers: CABECERAS });
        }
        const texto = await readFile(destino, "utf8");
        const titulo = redactarTexto(extraerTitulo(texto, rutaCruda.split("/").pop() ?? rutaCruda));
        return Response.json({ ok: true, ruta: rutaCruda, nivel, titulo, texto: redactarTexto(texto), tamano: st.size, modificado: st.mtime.toISOString() }, { headers: CABECERAS });
    } catch {
        return Response.json({ ok: false, error: "No se encontró esa memoria." }, { status: 404, headers: CABECERAS });
    }
}

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;
    const q = new URL(peticion.url).searchParams;
    const raizRepo = raizDelProyecto();
    const archivo = q.get("archivo");
    if (archivo) return leerArchivoSeguro(raizRepo, archivo);
    const canal = q.get("canal");
    if (canal !== null && !canalValido(canal)) {
        return Response.json({ ok: false, error: "Canal desconocido." }, { status: 400, headers: CABECERAS });
    }
    try {
        const entradas = await leerArbol(raizRepo);
        const datos = listarMemoriasCanal(entradas, canal);
        return Response.json({ ok: true, ...datos }, { headers: CABECERAS });
    } catch {
        return Response.json({ ok: false, error: "No se pudieron leer las memorias de este canal." }, { status: 500, headers: CABECERAS });
    }
}
