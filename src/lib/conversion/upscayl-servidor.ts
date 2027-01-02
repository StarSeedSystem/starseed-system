// StarSeed OS — Mejorar la resolución de una imagen con Upscayl (SOLO SERVIDOR)
// Llama al motor `upscayl-bin` de la app Upscayl que la persona tenga instalada (AGPL-3.0: programa aparte, aquí no
// hay código suyo). Nunca por una shell, en una carpeta temporal propia que se borra siempre y de una en una (usa toda
// la GPU). Nada se descarga solo: si falta, se dice dónde está y cuánto ocupa. Un 503 significa «esta neurona no
// puede»: el cliente prueba entonces con la malla. Contrato: `architecture/conversion-archivos.md`.
import { execFile } from "node:child_process";
import { promises as fs, constants as fsc } from "node:fs";
import os from "node:os";
import path from "node:path";

import { detectarFormato, medidasImagen } from "@/lib/desktop/cursores/formatos";
import { elegirModeloAmpliar } from "@/lib/imagenes/modelos";
import type { ResultadoConversion } from "./filee-servidor";
import { esMejora, esMejorable, formatoDe, MEJORAS_IMAGEN, nombreDeSalida } from "./formatos";

/** A 4× por lado salen 16 veces más píxeles: con más de 20 MP de entrada se agota la memoria de una neurona de 8 GB. */
const MAX_MEGAPIXELES = 20;
const TIEMPO_MEJORA_MS = 15 * 60 * 1000;

export const MOTIVO_SIN_UPSCAYL =
    "Para mejorar la resolución hace falta Upscayl, y no está en este aparato. Es gratis y se instala desde https://upscayl.org en un Mac (unos 385 MB), Windows (unos 270 MB) o Linux (unos 250 MB) con tarjeta gráfica compatible con Vulkan.";
export const MOTIVO_SIN_GPU = "Upscayl está instalado, pero este aparato no tiene una tarjeta gráfica compatible con Vulkan.";

/** Millones de píxeles de un PNG, WebP o JPG, leídos de su cabecera. Null si no se entiende (decidirá Upscayl). */
export function megapixeles(b: Uint8Array): number | null {
    const f = detectarFormato(b);
    if (f === "png" || f === "webp") {
        const m = medidasImagen(b, f);
        return m && (m.ancho * m.alto) / 1e6;
    }
    if (b[0] !== 0xff || b[1] !== 0xd8) return null;
    // JPG: de bloque en bloque hasta el que lleva las medidas (SOF: C0–CF menos C4, C8 y CC).
    for (let i = 2; i + 8 < b.length && b[i] === 0xff; ) {
        const t = b[i + 1];
        if (t === 0xff) { i++; continue; }
        if (t >= 0xc0 && t <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(t)) return (((b[i + 5] << 8) | b[i + 6]) * ((b[i + 7] << 8) | b[i + 8])) / 1e6;
        i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
    return null;
}

export const argumentosUpscayl = (origen: string, destino: string, modelos: string, modelo: string): string[] =>
    ["-i", origen, "-o", destino, "-m", modelos, "-n", modelo, "-f", "png"];

/** Qué decir cuando el motor no dejó imagen: sin GPU puede otra neurona (503); lo demás es de esta imagen (422). */
export function falloUpscayl(salida: string): { status: number; motivo: string } {
    return /invalid gpu device|no vulkan|vkCreateInstance|vkEnumeratePhysicalDevices|vkCreateDevice/i.test(salida)
        ? { status: 503, motivo: MOTIVO_SIN_GPU }
        : { status: 422, motivo: "Upscayl no pudo mejorar esta imagen." };
}

/** Carpetas `resources` donde cada instalador deja el motor (`bin/`) y los modelos (`models/`). */
function carpetas(): string[] {
    const propia = process.env.STARSEED_UPSCAYL_DIR?.trim(); // p. ej. un AppImage extraído
    if (propia) return [propia];
    if (process.platform === "darwin") return ["/Applications", path.join(os.homedir(), "Applications")].map((d) => path.join(d, "Upscayl.app/Contents/Resources"));
    if (process.platform !== "win32") return ["/opt/Upscayl/resources", "/usr/lib/upscayl/resources"];
    return [process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")]
        .filter((d): d is string => Boolean(d)).map((d) => path.join(d, "Upscayl", "resources"));
}

/** ¿Hay Upscayl en esta neurona? */
export async function estadoUpscayl(): Promise<{ bin: string; modelos: string; instalados: string[] } | null> {
    for (const dir of carpetas()) {
        const bin = path.join(dir, "bin", process.platform === "win32" ? "upscayl-bin.exe" : "upscayl-bin");
        const modelos = path.join(dir, "models");
        try {
            await fs.access(bin, fsc.X_OK);
            const instalados = (await fs.readdir(modelos)).filter((f) => f.endsWith(".param")).map((f) => f.slice(0, -6));
            return { bin, modelos, instalados };
        } catch { /* siguiente */ }
    }
    return null;
}

const ejecutar = (bin: string, args: string[]): Promise<{ salida: string; fallo: boolean; tiempo: boolean }> =>
    new Promise((resolve) => {
        execFile(bin, args, { timeout: TIEMPO_MEJORA_MS, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) =>
            resolve({ salida: `${stdout}\n${stderr}`, fallo: Boolean(err), tiempo: Boolean(err?.killed) }));
    });

let ocupado = false;

/** Amplía una imagen 4× y la devuelve en PNG. Nunca lanza: devuelve un resultado honesto. */
export async function mejorarConUpscayl(entrada: { bytes: Uint8Array; nombre: string; a: string }): Promise<ResultadoConversion> {
    if (!esMejora(entrada.a) || !esMejorable(entrada.nombre)) return { ok: false, status: 400, motivo: "Solo se puede mejorar la resolución de imágenes PNG, JPG o WebP." };
    if (!entrada.bytes.byteLength) return { ok: false, status: 400, motivo: "El archivo está vacío." };
    if ((megapixeles(entrada.bytes) ?? 0) > MAX_MEGAPIXELES) return { ok: false, status: 413, motivo: `La imagen ya tiene más de ${MAX_MEGAPIXELES} megapíxeles: es demasiado grande para ampliarla 4×.` };
    const u = await estadoUpscayl();
    if (!u) return { ok: false, status: 503, motivo: MOTIVO_SIN_UPSCAYL };
    const modelo = elegirModeloAmpliar(u.instalados, MEJORAS_IMAGEN[entrada.a]);
    if (!modelo) return { ok: false, status: 503, motivo: "Upscayl está instalado, pero sin sus modelos de uso libre: reinstálalo desde https://upscayl.org." };
    if (ocupado) return { ok: false, status: 429, motivo: "Ya se está mejorando otra imagen; prueba cuando termine." };
    ocupado = true;
    const t0 = Date.now();
    let dir = "";
    try {
        dir = await fs.mkdtemp(path.join(os.tmpdir(), "starseed-upscayl-"));
        const origen = path.join(dir, `entrada.${formatoDe(entrada.nombre)}`);
        const destino = path.join(dir, "salida.png");
        await fs.writeFile(origen, entrada.bytes);
        const r = await ejecutar(u.bin, argumentosUpscayl(origen, destino, u.modelos, modelo));
        const ms = Date.now() - t0;
        if (r.tiempo) return { ok: false, status: 504, motivo: "Mejorar la imagen tardó demasiado.", ms };
        // El motor puede salir con código 0 sin haber escrito nada: manda el archivo.
        const bytes = r.fallo ? null : await fs.readFile(destino).catch(() => null);
        if (!bytes?.byteLength) return { ok: false, ...falloUpscayl(r.salida), ms };
        return { ok: true, nombre: nombreDeSalida(entrada.nombre, entrada.a), bytes: new Uint8Array(bytes), tipo: "image/png", salidas: 1, ms };
    } catch (e) {
        return { ok: false, status: 500, motivo: e instanceof Error ? e.message.slice(0, 200) : "Error al mejorar la imagen.", ms: Date.now() - t0 };
    } finally {
        ocupado = false;
        if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
}
