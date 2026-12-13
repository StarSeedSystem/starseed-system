/**
 * API /api/mando/memorias-canal — Memorias por canal (solo servidor)
 * ─────────────────────────────────────────────────────────────────────────────
 * Lista, por canal, las memorias del memory root ordenadas por nivel de prioridad
 * (alma › ego › memoria › tareas › registros), con título, fecha y tamaño.
 * Lectura de un archivo específico por ruta validada (sin «..», sin .env ni claves).
 *
 * Query:
 *   ?canal=<canal>          filtra por canal (principal, general, audiovisual, contactos).
 *   ?archivo=<ruta>        el detalle de una memoria concreta.
 *
 * ⚠️ Seguridad: puerta única `guardianMando` (404 fuera de local/STARSEED_MANDO).
 */

import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";
import type { IdCanal } from "@/lib/mando/memorias-canal";
import {
    ordenarPorPrioridad,
    filtrarPorCanal,
    agruparPorNivelYPrioridad,
    esRutaSegura,
    type ArchivoConRuta,
    type InformeCanal,
} from "@/lib/mando/memorias-canal";

import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

const RAIZ = raizDelProyecto();
const MEMORY_ROOT = path.join(RAIZ, "starseed_memory_root");

const TAMANO_MAX_ARCHIVO = 2 * 1024 * 1024;

async function listarArchivosEnDirectorio(dirAbs: string, extensiones: string[] = [".md", ".json"]): Promise<string[]> {
    const resultado: string[] = [];
    async function recorrer(dir: string): Promise<void> {
        let entradas;
        try {
            entradas = await readdir(dir, { withFileTypes: true });
        } catch {
            return;
        }
        for (const e of entradas) {
            const abs = path.join(dir, e.name);
            if (e.isDirectory()) {
                await recorrer(abs);
                continue;
            }
            if (!e.isFile()) continue;
            if (!extensiones.includes(path.extname(e.name).toLowerCase())) continue;
            resultado.push(abs);
        }
    }
    await recorrer(dirAbs);
    return resultado;
}

async function leerArchivo(rutaAbsoluta: string, etiquetaRelativa: string): Promise<ArchivoConRuta | null> {
    try {
        const info = await stat(rutaAbsoluta);
        if (!info.isFile() || info.size > TAMANO_MAX_ARCHIVO) return null;
        const contenido = await readFile(rutaAbsoluta, "utf-8");
        const lineas = contenido.split("\n");
        const titulo = lineas.find((l) => /^#{1,2}\s+\S/.test(l.trim()))?.replace(/^#{1,2}\s+/, "").trim() ?? path.basename(rutaAbsoluta);
        const resumen = lineas
            .map((l) => l.trim())
            .filter((l) => l.length > 0 && !/^[-=_*]{3,}$/.test(l))
            .slice(0, 6)
            .join(" ")
            .slice(0, 400);
        return {
            ruta: etiquetaRelativa,
            titulo,
            tamano: info.size,
            actualizado: info.mtime.toISOString(),
            resumen,
            vinculos: [],
            etiquetas: [],
        };
    } catch {
        return null;
    }
}

async function leerDetalleArchivo(ruta: string): Promise<{ ruta: string; titulo: string; tamano: number; actualizado: string; resumen: string; vinculos: string[]; etiquetas: string[]; textoCompleto: string } | { error: string }> {
    if (!esRutaSegura(ruta)) return { error: "no encontrado" };
    const absoluta = path.join(RAIZ, ruta);
    try {
        const info = await stat(absoluta);
        if (!info.isFile() || info.size > TAMANO_MAX_ARCHIVO) return { error: "no encontrado" };
        const contenido = await readFile(absoluta, "utf-8");
        const lineas = contenido.split("\n");
        const titulo = lineas.find((l) => /^#{1,2}\s+\S/.test(l.trim()))?.replace(/^#{1,2}\s+/, "").trim() ?? path.basename(ruta);
        const resumen = lineas
            .map((l) => l.trim())
            .filter((l) => l.length > 0 && !/^[-=_*]{3,}$/.test(l))
            .slice(0, 6)
            .join(" ")
            .slice(0, 400);
        return {
            ruta,
            titulo,
            tamano: info.size,
            actualizado: info.mtime.toISOString(),
            resumen,
            vinculos: [],
            etiquetas: [],
            textoCompleto: contenido.slice(0, 200000),
        };
    } catch {
        return { error: "no encontrado" };
    }
}

async function cargarMemoriasCanal(): Promise<ArchivoConRuta[]> {
    const archivosAbs = await listarArchivosEnDirectorio(MEMORY_ROOT);
    const resultados: ArchivoConRuta[] = [];
    for (const abs of archivosAbs) {
        const relativa = path.relative(MEMORY_ROOT, abs).split(path.sep).join("/");
        const leido = await leerArchivo(abs, `starseed_memory_root/${relativa}`);
        if (leido) resultados.push(leido);
    }
    return resultados;
}

const canalesValidos: IdCanal[] = ["principal", "general", "audiovisual", "contactos"];

export async function GET(peticion: Request): Promise<Response> {
    const veto = await guardianMando(peticion);
    if (veto) return veto;

    const { searchParams } = new URL(peticion.url);
    const canalParam = searchParams.get("canal");
    if (!canalParam) {
        return Response.json({ error: "Parámetro 'canal' requerido" }, { status: 400 });
    }

    const canal: IdCanal = canalParam as IdCanal;
    if (!canalesValidos.includes(canal)) {
        return Response.json({ error: "Canal no válido" }, { status: 400 });
    }

    const archivoParam = searchParams.get("archivo");
    if (archivoParam) {
        const detalle = await leerDetalleArchivo(archivoParam);
        if ("error" in detalle) {
            return Response.json(detalle, { headers: { "Cache-Control": "no-store" } });
        }
        return Response.json(detalle, { headers: { "Cache-Control": "no-store" } });
    }

    try {
        const archivos = await cargarMemoriasCanal();
        const filtrados = filtrarPorCanal(archivos, canal);
        const ordenados = ordenarPorPrioridad(filtrados, canal);
        const informe: InformeCanal = {
            canal,
            entradas: agruparPorNivelYPrioridad(ordenados, canal),
            archivos: ordenados,
            totalArchivos: ordenados.length,
            tamanoTotal: ordenados.reduce((s, a) => s + a.tamano, 0),
        };
        return Response.json(informe, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        return Response.json(
            { error: "Error al leer memorias", detalle: String(error) },
            { status: 500 }
        );
    }
}