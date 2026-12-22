/**
 * API /api/mando/memorias-canal — Memorias por canal (solo servidor)
 * ─────────────────────────────────────────────────────────────────────────────
 * Lista, por canal, las memorias del memory root ordenadas por nivel de prioridad
 * (alma › ego › memoria › tareas › registros), con título, fecha y tamaño.
 * Lectura de un archivo específico por ruta validada (sin «..», sin .env ni claves).
 *
 * (2026-12-22) Solo se leen las más recientes de cada nivel; ver `memorias-canal-indice.ts`.
 *
 * Query:
 *   ?canal=<canal>          filtra por canal (principal, general, audiovisual, contactos).
 *   ?archivo=<ruta>        el detalle de una memoria concreta.
 *
 * ⚠️ Seguridad: puerta única `guardianMando` (404 fuera de local/STARSEED_MANDO).
 */

import { guardianMando } from "@/lib/mando/guardian";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { esRutaSegura, type IdCanal } from "@/lib/mando/memorias-canal";
import { crearLectorMemoriasCanal, TAMANO_MAX_ARCHIVO, tituloYResumen } from "@/lib/mando/memorias-canal-indice";

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

const RAIZ = raizDelProyecto();
const leerInformeCanal = crearLectorMemoriasCanal(path.join(RAIZ, "starseed_memory_root"));

async function leerDetalleArchivo(ruta: string): Promise<{ ruta: string; titulo: string; tamano: number; actualizado: string; resumen: string; vinculos: string[]; etiquetas: string[]; textoCompleto: string } | { error: string }> {
    if (!esRutaSegura(ruta)) return { error: "no encontrado" };
    const absoluta = path.join(RAIZ, ruta);
    try {
        const info = await stat(absoluta);
        if (!info.isFile() || info.size > TAMANO_MAX_ARCHIVO) return { error: "no encontrado" };
        const contenido = await readFile(absoluta, "utf-8");
        const { titulo, resumen } = tituloYResumen(contenido, path.basename(ruta));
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
        const informe = await leerInformeCanal(canal);
        return Response.json(informe, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
        return Response.json(
            { error: "Error al leer memorias", detalle: String(error) },
            { status: 500 }
        );
    }
}
