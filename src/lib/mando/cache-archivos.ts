/**
 * Lo que se saca de un archivo, recordado mientras el archivo no cambie (2026-12-22, VEL1222A).
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ: `crearCacheArchivos(extraer)` da una función `(ruta) => dato`. Se mira fecha y tamaño del
 * archivo; si son los de la última vez se devuelve lo recordado sin volver a leerlo.
 *
 * POR QUÉ (medido el 22-12 en la Mac de 8 GB): cada cálculo releía miles de archivos que no habían
 * cambiado y el servidor llegó a 1,4 GB, casi todo comprimido o en swap: Genesis se congelaba.
 *
 * TRAMPA que evita `suelto()`: en V8 un `texto.slice(…)` o una línea de `split` no copia, apunta al
 * texto entero y lo mantiene vivo. Guardar un título de 40 letras retenía un archivo de 2 MB.
 *
 * Solo de servidor.
 */
import { open, readFile, stat } from "node:fs/promises";

/** Una copia propia del texto, que no mantiene vivo el texto grande del que salió. */
export function suelto(texto: string): string {
    return texto.length === 0 ? "" : Buffer.from(texto, "utf8").toString("utf8");
}

/** Los primeros `bytes` de un archivo como texto (sin leer el resto). */
export async function leerCabecera(ruta: string, bytes: number): Promise<string> {
    const archivo = await open(ruta, "r");
    try {
        const bufer = Buffer.alloc(bytes);
        const { bytesRead } = await archivo.read(bufer, 0, bytes, 0);
        const texto = bufer.toString("utf8", 0, bytesRead);
        // Un carácter partido por el corte sale como «�» al final: sobra.
        return bytesRead === bytes ? texto.replace(/\uFFFD+$/, "") : texto;
    } finally {
        await archivo.close();
    }
}

/** Recorre `lista` con como mucho `aLaVez` tareas en marcha y conserva el orden. */
export async function porTandas<A, B>(lista: readonly A[], aLaVez: number, hacer: (a: A) => Promise<B>): Promise<B[]> {
    const salida = new Array<B>(lista.length);
    let siguiente = 0;
    const obrero = async (): Promise<void> => {
        while (siguiente < lista.length) {
            const i = siguiente++;
            salida[i] = await hacer(lista[i]);
        }
    };
    await Promise.all(Array.from({ length: Math.min(Math.max(1, aLaVez), lista.length) }, obrero));
    return salida;
}

export interface InfoArchivo {
    mtimeMs: number;
    size: number;
}

/**
 * `extraer` recibe la ruta y su fecha/tamaño. Si el archivo no existe o `extraer` falla, `null`
 * (y no se recuerda: la próxima vez se reintenta). Como mucho `maximo` archivos recordados; el que
 * lleva más sin usarse sobra.
 */
export function crearCacheArchivos<T>(
    extraer: (ruta: string, info: InfoArchivo) => Promise<T>,
    maximo = 2_000,
): (ruta: string) => Promise<T | null> {
    const recordados = new Map<string, InfoArchivo & { dato: Promise<T> }>();
    return async (ruta) => {
        let info: InfoArchivo;
        try {
            const s = await stat(ruta);
            info = { mtimeMs: s.mtimeMs, size: s.size };
        } catch {
            recordados.delete(ruta);
            return null;
        }
        let r = recordados.get(ruta);
        if (!r || r.mtimeMs !== info.mtimeMs || r.size !== info.size) r = { ...info, dato: extraer(ruta, info) };
        // Reinsertar lo deja como el más reciente.
        recordados.delete(ruta);
        recordados.set(ruta, r);
        if (recordados.size > maximo) recordados.delete(recordados.keys().next().value as string);
        try {
            return await r.dato;
        } catch {
            if (recordados.get(ruta) === r) recordados.delete(ruta);
            return null;
        }
    };
}

/** El texto de un archivo grande que casi no cambia (revisiones.md, 4 MB): una sola copia en memoria. */
export const leerTextoRecordado = crearCacheArchivos((ruta) => readFile(ruta, "utf-8"), 4);
