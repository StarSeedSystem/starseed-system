/**
 * (2026-11-13, MED1113A) La medida de los procesos de la dirección (solo servidor).
 *
 * No se mide aquí por segunda vez: se pide al MISMO script que usan la dirección y la comprobación
 * (`scripts/puente/procesos_direccion.py estado --json`), así pastilla, ventana y «Comprobar ahora»
 * salen de una sola regla. Nunca lanza: si el script no contesta, `null` y la vista dice «no se pudo medir».
 *
 * (POT1223E) También lee `~/.starseed/direccion/chats-claude-github.json` y suma esos chats como
 * procesos con el nombre «Chat de Claude: <título>», sin duplicar una rama que ya tenga ficha propia
 * en `~/.starseed/direccion/procesos/`. Un dato de más de 20 min se enseña con su edad y no cuenta
 * como activo.
 */
import { execFile } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import os from "node:os";

import { leerEstadoDireccion, type LecturaDireccion, type ProcesoDireccion } from "./procesos-direccion";
import { ChatClaudeGitHub, procesarChats } from "./chats-claude-github";

const correr = promisify(execFile);
const HOME = os.homedir();
const CHATS_RUTA = path.join(HOME, ".starseed", "direccion", "chats-claude-github.json");
const PROCESOS_DIR = path.join(HOME, ".starseed", "direccion", "procesos");

async function leerChats(): Promise<ChatClaudeGitHub | null> {
    try {
        const contenido = await readFile(CHATS_RUTA, "utf-8");
        return JSON.parse(contenido) as ChatClaudeGitHub;
    } catch {
        return null;
    }
}

async function ramasConFicha(): Promise<Set<string>> {
    try {
        const archivos = await readdir(PROCESOS_DIR);
        const ramas = new Set<string>();
        for (const archivo of archivos) {
            if (!archivo.endsWith(".json")) continue;
            const fichaPath = path.join(PROCESOS_DIR, archivo);
            const contenido = await readFile(fichaPath, "utf-8");
            const ficha = JSON.parse(contenido) as { rama?: string };
            if (ficha.rama) {
                ramas.add(ficha.rama.replace(/^claude\//, ""));
            }
        }
        return ramas;
    } catch {
        return new Set();
    }
}

export async function leerProcesosDireccion(raiz: string, python = "python3"): Promise<LecturaDireccion | null> {
    let base: LecturaDireccion | null = null;
    try {
        const { stdout } = await correr(python, [path.join(raiz, "scripts", "puente", "procesos_direccion.py"), "estado", "--json"], {
            cwd: raiz,
            timeout: 8_000,
            maxBuffer: 2_000_000,
        });
        const linea = stdout.trim().split("\n").pop() ?? "";
        base = leerEstadoDireccion(JSON.parse(linea));
    } catch {
        return null;
    }

    const ahora = Date.now();
    const [chats, ramasFicha] = await Promise.all([leerChats(), ramasConFicha()]);

    const procesosChat = procesarChats(chats, ahora, ramasFicha);

    if (!base || procesosChat.length === 0) {
        return base;
    }

    return {
        generadoMs: Math.max(base.generadoMs, chats?.leidoMs ?? 0, ahora),
        procesos: [...base.procesos, ...procesosChat],
    };
}
