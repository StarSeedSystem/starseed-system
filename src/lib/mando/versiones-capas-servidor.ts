/**
 * Línea de versiones por capa · lectura de archivos (2026-12-12) · SOLO SERVIDOR.
 * Lecturas ligeras: del registro solo se lee la COLA (256 KB) y los JSON de estado se leen con tope de tamaño.
 * Nunca devuelve rutas del disco, claves ni URLs de túneles. Lo que falta es un estado, no un fallo.
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";

import { leerLineasFinalesSync } from "@/lib/mando/cola-archivo-servidor";
import { carpetaProduccion } from "@/lib/mando/lanzamientos-pruebas-fuentes";
import { raizDelProyecto } from "@/lib/mando/raiz";
import { parsearRegistro, reunirCapas, type RespuestaVersionesCapas } from "@/lib/mando/versiones-capas";

const TOPE_JSON = 2_000_000;
const COLA_REGISTRO = 262_144;

export interface OpcionesVersionesCapas {
    /** Raíz del repo (donde está `starseed_memory_root/`). */
    raiz?: string;
    /** Carpeta `~/.starseed/produccion`. */
    produccion?: string;
    ahora?: Date;
}

async function leerJsonAcotado(ruta: string): Promise<unknown> {
    try {
        const s = await stat(ruta);
        if (!s.isFile() || s.size > TOPE_JSON) return null;
        return JSON.parse(await readFile(ruta, "utf-8")) as unknown;
    } catch {
        return null;
    }
}

export async function reunirVersionesCapas(op: OpcionesVersionesCapas = {}): Promise<RespuestaVersionesCapas> {
    const raiz = op.raiz ?? raizDelProyecto();
    const produccion = op.produccion ?? carpetaProduccion();
    const mando = path.join(raiz, "starseed_memory_root", "mando");
    const [web, pantalla, director] = await Promise.all([
        leerJsonAcotado(path.join(produccion, "autopublicar-estado.json")),
        leerJsonAcotado(path.join(mando, "reconstruccion.json")),
        leerJsonAcotado(path.join(produccion, "pruebas-director-estado.json")),
    ]);
    const registro = parsearRegistro(leerLineasFinalesSync(path.join(mando, "versiones-capas.jsonl"), COLA_REGISTRO));
    const lista = typeof director === "object" && director !== null ? (director as Record<string, unknown>).lista_compilaciones : null;
    return reunirCapas({ registro, web, pantalla, lista, ahora: op.ahora });
}
