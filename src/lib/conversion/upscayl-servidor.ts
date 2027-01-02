// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Más resolución para una imagen con Upscayl (SOLO SERVIDOR)
// ----------------------------------------------------------------------------
// Llama al motor `upscayl-bin` de la app Upscayl que la persona tenga instalada
// (AGPL-3.0: programa aparte, aquí no hay código suyo). Nunca por una shell, en
// una carpeta temporal propia que se borra siempre y de una en una (usa toda la
// GPU). Nada se descarga solo: si falta, se dice dónde está y cuánto ocupa. Un
// 503 significa «esta neurona no puede»: el cliente prueba entonces con la malla.
// ════════════════════════════════════════════════════════════════════════════

import { execFile } from "node:child_process";
import { promises as fs, constants as fsc } from "node:fs";
import os from "node:os";
import path from "node:path";

import { elegirModeloAmpliar } from "@/lib/imagenes/modelos";
import type { ResultadoConversion } from "./filee-servidor";
import { esMejorable, formatoDe, MEJORAS_IMAGEN, nombreDeSalida } from "./formatos";

/** A 4× cada lado salen 16 veces más píxeles: una entrada mayor no cabría en la memoria de una neurona normal. */
export const MAX_BYTES_MEJORA = 50 * 1024 * 1024;
const TIEMPO_MEJORA_MS = 15 * 60 * 1000;

export const MOTIVO_SIN_UPSCAYL =
    "Para dar más resolución hace falta Upscayl, y no está en este aparato. Es gratis y se instala desde https://upscayl.org en un Mac (unos 385 MB), Windows (unos 270 MB) o Linux (unos 250 MB) con tarjeta gráfica compatible con Vulkan.";
export const MOTIVO_SIN_GPU = "Upscayl está instalado, pero este aparato no tiene una tarjeta gráfica compatible con Vulkan.";

export interface Upscayl { bin: string; modelos: string; instalados: string[] }
type Ejecutar = (bin: string, args: string[]) => Promise<{ salida: string; fallo: boolean; tiempo: boolean }>;

const ejecutarReal: Ejecutar = (bin, args) =>
    new Promise((resolve) => {
        execFile(bin, args, { timeout: TIEMPO_MEJORA_MS, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (err, stdout, stderr) =>
            resolve({ salida: `${stdout}\n${stderr}`, fallo: Boolean(err), tiempo: Boolean(err?.killed) }));
    });

/** Carpetas `resources` donde cada instalador deja el motor (`bin/`) y los modelos (`models/`). */
function carpetas(): string[] {
    const home = os.homedir();
    if (process.platform === "darwin") return ["/Applications", path.join(home, "Applications")].map((d) => path.join(d, "Upscayl.app/Contents/Resources"));
    if (process.platform === "win32") {
        return [process.env.ProgramFiles, process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Programs")]
            .filter((d): d is string => Boolean(d)).map((d) => path.join(d, "Upscayl", "resources"));
    }
    return ["/opt/Upscayl/resources", "/usr/lib/upscayl/resources"];
}

/** ¿Hay Upscayl en esta neurona? `STARSEED_UPSCAYL_DIR` apunta a otra carpeta `resources` (p. ej. un AppImage extraído). */
export async function estadoUpscayl(): Promise<Upscayl | null> {
    const propia = process.env.STARSEED_UPSCAYL_DIR?.trim();
    for (const dir of propia ? [propia] : carpetas()) {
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

const SIN_GPU = /invalid gpu device|no vulkan|vkCreateInstance|vkEnumeratePhysicalDevices|vkCreateDevice/i;
let ocupado = false;

/** Amplía una imagen 4× y la devuelve en PNG. Nunca lanza: devuelve un resultado honesto. */
export async function mejorarConUpscayl(
    entrada: { bytes: Uint8Array; nombre: string; a: string },
    ejecutar: Ejecutar = ejecutarReal,
): Promise<ResultadoConversion> {
    const tipo = Object.hasOwn(MEJORAS_IMAGEN, entrada.a) ? MEJORAS_IMAGEN[entrada.a] : null;
    if (!tipo || !esMejorable(entrada.nombre)) return { ok: false, status: 400, motivo: "Solo se puede dar más resolución a imágenes PNG, JPG o WebP." };
    if (!entrada.bytes.byteLength) return { ok: false, status: 400, motivo: "El archivo está vacío." };
    if (entrada.bytes.byteLength > MAX_BYTES_MEJORA) return { ok: false, status: 413, motivo: "La imagen pasa de 50 MB: es demasiado grande para ampliarla 4×." };
    const u = await estadoUpscayl();
    if (!u) return { ok: false, status: 503, motivo: MOTIVO_SIN_UPSCAYL };
    const modelo = elegirModeloAmpliar(u.instalados, tipo);
    if (!modelo) return { ok: false, status: 503, motivo: "Upscayl está instalado, pero sin sus modelos de uso libre: reinstálalo desde https://upscayl.org." };
    if (ocupado) return { ok: false, status: 429, motivo: "Ya se está ampliando otra imagen; prueba cuando termine." };
    ocupado = true;
    const t0 = Date.now();
    let dir = "";
    try {
        dir = await fs.mkdtemp(path.join(os.tmpdir(), "starseed-upscayl-"));
        const origen = path.join(dir, `entrada.${formatoDe(entrada.nombre)}`);
        const destino = path.join(dir, "salida.png");
        await fs.writeFile(origen, entrada.bytes);
        const r = await ejecutar(u.bin, ["-i", origen, "-o", destino, "-m", u.modelos, "-n", modelo, "-f", "png"]);
        const ms = Date.now() - t0;
        if (r.tiempo) return { ok: false, status: 504, motivo: "Ampliar la imagen tardó demasiado.", ms };
        // El motor puede salir con código 0 sin haber escrito nada: manda el archivo.
        const bytes = r.fallo ? null : await fs.readFile(destino).catch(() => null);
        if (!bytes?.byteLength) {
            const sinGpu = SIN_GPU.test(r.salida);
            return { ok: false, status: sinGpu ? 503 : 422, motivo: sinGpu ? MOTIVO_SIN_GPU : "Upscayl no pudo ampliar esta imagen.", ms };
        }
        return { ok: true, nombre: nombreDeSalida(entrada.nombre, entrada.a), bytes: new Uint8Array(bytes), tipo: "image/png", salidas: 1, ms };
    } catch (e) {
        return { ok: false, status: 500, motivo: e instanceof Error ? e.message.slice(0, 200) : "Error al ampliar la imagen.", ms: Date.now() - t0 };
    } finally {
        ocupado = false;
        if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
}
