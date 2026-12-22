/**
 * Las memorias de un canal sin leer el memory root entero (2026-12-22, VEL1222A).
 * ─────────────────────────────────────────────────────────────────────────────
 * POR QUÉ, medido en la Mac: el memory root tiene 19.457 archivos (348 MB) y abrir el chat los leía
 * TODOS, uno a uno, para enseñar título y resumen. El servidor pasaba de 1 GB, la Mac de 8 GB se
 * iba a la swap y MetaGenesis dejaba de contestar durante minutos.
 *
 * CÓMO: 1) un índice con solo ruta, fecha y tamaño (un `stat` por archivo, sin abrirlo), compartido
 * y reutilizado un minuto; 2) de cada nivel, las `VISIBLES_POR_NIVEL` más recientes; 3) solo de esas
 * se leen los primeros 8 KB, y se recuerdan mientras no cambien. Los totales siguen siendo los reales.
 *
 * Solo de servidor.
 */
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

import { crearCacheArchivos, leerCabecera, porTandas, suelto } from "@/lib/mando/cache-archivos";
import { compartirCalculo } from "@/lib/mando/calculo-compartido";
import {
    agruparPorNivelYPrioridad,
    filtrarPorCanal,
    type ArchivoConRuta,
    type IdCanal,
    type InformeCanal,
} from "@/lib/mando/memorias-canal";

export const TAMANO_MAX_ARCHIVO = 2 * 1024 * 1024;
export const VISIBLES_POR_NIVEL = 60;
const CABECERA_BYTES = 8 * 1024;
const PREFIJO = "starseed_memory_root";
const EXTENSIONES = new Set([".md", ".json"]);

/** PURA. Título y resumen de una memoria a partir de su texto (o de su principio). */
export function tituloYResumen(contenido: string, nombre: string): { titulo: string; resumen: string } {
    const lineas = contenido.split("\n").map((l) => l.trim());
    const titulo = lineas.find((l) => /^#{1,2}\s+\S/.test(l))?.replace(/^#{1,2}\s+/, "").trim() ?? nombre;
    const resumen = lineas
        .filter((l) => l.length > 0 && !/^[-=_*]{3,}$/.test(l))
        .slice(0, 6)
        .join(" ")
        .slice(0, 400);
    return { titulo: suelto(titulo), resumen: suelto(resumen) };
}

async function indexar(raizMemoria: string): Promise<ArchivoConRuta[]> {
    const rutas: string[] = [];
    let carpetas = [raizMemoria];
    while (carpetas.length > 0) {
        const hijas: string[] = [];
        await porTandas(carpetas, 8, async (dir) => {
            const entradas = await readdir(dir, { withFileTypes: true }).catch(() => []);
            for (const e of entradas) {
                if (e.isDirectory()) hijas.push(path.join(dir, e.name));
                else if (e.isFile() && EXTENSIONES.has(path.extname(e.name).toLowerCase())) rutas.push(path.join(dir, e.name));
            }
        });
        carpetas = hijas;
    }
    const fichas = await porTandas(rutas, 16, async (abs): Promise<ArchivoConRuta | null> => {
        const s = await stat(abs).catch(() => null);
        if (!s || !s.isFile() || s.size > TAMANO_MAX_ARCHIVO) return null;
        return {
            ruta: `${PREFIJO}/${path.relative(raizMemoria, abs).split(path.sep).join("/")}`,
            titulo: "",
            resumen: "",
            tamano: s.size,
            actualizado: s.mtime.toISOString(),
            vinculos: [],
            etiquetas: [],
        };
    });
    return fichas.filter((f): f is ArchivoConRuta => f !== null);
}

/** El lector de informes por canal de una raíz (`…/starseed_memory_root`). */
export function crearLectorMemoriasCanal(raizMemoria: string, visibles = VISIBLES_POR_NIVEL): (canal: IdCanal) => Promise<InformeCanal> {
    const indice = compartirCalculo(() => indexar(raizMemoria), 60_000, undefined, 250, 5 * 60_000);
    const cabecera = crearCacheArchivos(
        async (ruta) => tituloYResumen(await leerCabecera(ruta, CABECERA_BYTES), path.basename(ruta)),
        1_500,
    );
    return async (canal) => {
        const delCanal = filtrarPorCanal(await indice(), canal);
        const entradas = agruparPorNivelYPrioridad(delCanal, canal).map((e) => ({ ...e, archivos: e.archivos.slice(0, visibles) }));
        for (const e of entradas) {
            e.archivos = await porTandas(e.archivos, 8, async (a) => {
                const abs = path.join(raizMemoria, a.ruta.slice(PREFIJO.length + 1));
                return { ...a, ...((await cabecera(abs)) ?? { titulo: path.basename(abs), resumen: "" }) };
            });
        }
        return {
            canal,
            entradas,
            archivos: entradas.flatMap((e) => e.archivos),
            totalArchivos: delCanal.length,
            tamanoTotal: delCanal.reduce((s, a) => s + a.tamano, 0),
        };
    };
}
