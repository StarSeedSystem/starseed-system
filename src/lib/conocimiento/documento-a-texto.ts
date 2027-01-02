/**
 * Conocimiento · Documento a Markdown (REP0102), SOLO SERVIDOR: ningún componente de cliente lo importa.
 * Llama al programa local `markitdown` (microsoft/markitdown, MIT) de ESTA neurona con `execFile`, nunca con una
 * shell. No descarga ni instala nada: si falta, dice cuánto ocupa y cómo ponerlo (el tamaño es una estimación).
 * Quien llama fija la `carpeta` permitida: nada de fuera de ella se lee, tampoco por un enlace simbólico.
 */

import { execFile } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";

export const MAX_BYTES_DOCUMENTO = 50 * 1024 * 1024;
export const TIEMPO_DOCUMENTO_MS = 60 * 1000;
const MAX_BYTES_SALIDA = 20 * 1024 * 1024;
const EXTENSIONES = [".pdf", ".docx", ".pptx", ".xlsx", ".xls"];
const INSTALAR = "pipx install 'markitdown[pdf,docx,pptx,xlsx,xls]'";

export type ResultadoDocumento =
    | { ok: true; markdown: string }
    | { ok: false; codigo: "entrada" | "tamano" | "sin-programa" | "tiempo" | "fallo"; motivo: string };

/** Lo que toca disco y procesos; se inyecta para probar sin ninguno de los dos. */
export interface SistemaDocumento {
    resolver(ruta: string): Promise<string>;
    medir(ruta: string): Promise<{ esArchivo: boolean; bytes: number }>;
    ejecutar(programa: string, args: string[], opciones: { timeout: number; maxBuffer: number }): Promise<string>;
}

const SISTEMA_REAL: SistemaDocumento = {
    resolver: (ruta) => fs.realpath(ruta),
    medir: async (ruta) => {
        const s = await fs.stat(ruta);
        return { esArchivo: s.isFile(), bytes: s.size };
    },
    ejecutar: (programa, args, opciones) =>
        new Promise((resolve, reject) => {
            const env = { ...process.env, PYTHONIOENCODING: "utf-8" };
            execFile(programa, args, { ...opciones, env, killSignal: "SIGKILL", windowsHide: true }, (error, stdout, stderr) => {
                if (error) reject(Object.assign(error, { stderr: String(stderr) }));
                else resolve(String(stdout));
            });
        }),
};

type Codigo = Extract<ResultadoDocumento, { ok: false }>["codigo"];
const no = (codigo: Codigo, motivo: string): ResultadoDocumento => ({ ok: false, codigo, motivo });

/** Traduce el error del proceso a un motivo legible, sin rutas del disco. */
function motivoDeError(error: unknown): ResultadoDocumento {
    const e = error as { code?: unknown; killed?: boolean; stderr?: string };
    if (e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return no("fallo", "El documento produce demasiado texto (más de 20 MB).");
    if (e.killed) return no("tiempo", "La conversión pasó de 60 s y se detuvo.");
    if (e.stderr?.includes("MissingDependencyException")) {
        return no("sin-programa", `A markitdown le falta el lector de este formato. Reinstala con: ${INSTALAR}`);
    }
    return no("fallo", "markitdown no pudo leer este documento (puede estar dañado o protegido con contraseña).");
}

/** El programa puede estar fuera del PATH de un servicio (pipx lo deja en ~/.local/bin). */
function programas(): string[] {
    const propio = process.env.MARKITDOWN_BIN?.trim();
    return propio ? [propio] : ["markitdown", path.join(os.homedir(), ".local", "bin", "markitdown")];
}

/** Convierte un PDF o un documento de Office en Markdown. Nunca lanza: devuelve el motivo. */
export async function convertirDocumentoAMarkdown(
    entrada: { ruta: string; carpeta: string },
    sistema: SistemaDocumento = SISTEMA_REAL,
): Promise<ResultadoDocumento> {
    const { ruta, carpeta } = entrada;
    if (!path.isAbsolute(ruta) || !path.isAbsolute(carpeta)) return no("entrada", "La ruta del documento debe ser absoluta.");
    let real: string;
    let dato: { esArchivo: boolean; bytes: number };
    try {
        real = await sistema.resolver(ruta);
        const dentro = path.relative(await sistema.resolver(carpeta), real);
        if (dentro === ".." || dentro.startsWith(`..${path.sep}`) || path.isAbsolute(dentro)) {
            return no("entrada", "El documento está fuera de la carpeta permitida.");
        }
        dato = await sistema.medir(real);
    } catch {
        return no("entrada", "No se encuentra el documento o no se puede leer.");
    }
    if (!dato.esArchivo || !EXTENSIONES.includes(path.extname(real).toLowerCase())) {
        return no("entrada", "Solo se leen archivos PDF, Word (.docx), Excel (.xlsx, .xls) y PowerPoint (.pptx).");
    }
    if (dato.bytes > MAX_BYTES_DOCUMENTO) return no("tamano", "El documento pasa de 50 MB.");
    for (const programa of programas()) {
        try {
            const markdown = await sistema.ejecutar(programa, [real], { timeout: TIEMPO_DOCUMENTO_MS, maxBuffer: MAX_BYTES_SALIDA });
            if (!markdown.trim()) return no("fallo", "El documento no tiene texto legible (quizá es un escaneo).");
            return { ok: true, markdown };
        } catch (error) {
            if ((error as { code?: unknown }).code !== "ENOENT") return motivoDeError(error);
        }
    }
    return no(
        "sin-programa",
        `Falta markitdown en este aparato. Ocupa unos 300 MB. Para instalarlo: ${INSTALAR}. ` +
            "Si no cabe aquí, usa otro aparato o servidor propio de tu red que lo tenga; sin ninguno, no se pueden leer estos documentos.",
    );
}
