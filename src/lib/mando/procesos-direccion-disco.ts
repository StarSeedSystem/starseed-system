/**
 * (2026-11-13, MED1113A) La medida de los procesos de la dirección (solo servidor).
 *
 * No se mide aquí por segunda vez: se pide al MISMO script que usan la dirección y la comprobación
 * (`scripts/puente/procesos_direccion.py estado --json`), así pastilla, ventana y «Comprobar ahora»
 * salen de una sola regla. Nunca lanza: si el script no contesta, `null` y la vista dice «no se pudo medir».
 */
import { execFile } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { promisify } from "node:util";

import { leerEstadoDireccion, type LecturaDireccion, type ProcesoDireccion } from "./procesos-direccion";

const correr = promisify(execFile);

function limpiarTexto(v: unknown, tope: number): string | null {
    const t = typeof v === "string" ? v : "";
    return t.length > tope ? t.slice(0, tope) : t;
}

function idValido(pid: string): boolean {
    return /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/.test(pid);
}

async function leerChatsClaudeGitHub(python: string): Promise<{ chats: any[]; leidoMs: number | null }> {
    try {
        const { stdout } = await correr(python, [path.join(__dirname, "../scripts", "puente", "chats_claude_github.py"), "--json"], {
            cwd: __dirname,
            timeout: 15_000,
            maxBuffer: 2_000_000,
        });
        const datos = JSON.parse(stdout.trim());
        return { chats: datos.chats || [], leidoMs: datos.leidoMs ?? null };
    } catch {
        return { chats: [], leidoMs: null };
    }
}

function yaTieneFicha(rama: string, fichasIds: Set<string>): boolean {
    if (!rama) return false;
    const id = rama.replace("claude/", "").replace("OPUS1106-", "");
    return idValido(id) && fichasIds.has(id);
}

function leerFichasDireccion(): Set<string> {
    const resultado = new Set<string>();
    try {
        const carpeta = os.homedir ? os.homedir() : "";
        const dir = path.join(carpeta, ".starseed", "direccion", "procesos");
        if (fs.existsSync(dir)) {
            const archivos = fs.readdirSync(dir);
            for (const n of archivos) {
                if (n.endsWith(".json") && !n.startsWith(".")) {
                    try {
                        const contenido = fs.readFileSync(path.join(dir, n), "utf8");
                        const f = JSON.parse(contenido);
                        if (f && idValido(String(f.id || ""))) {
                            resultado.add(String(f.id));
                        }
                    } catch {}
                }
            }
        }
    } catch {}
    return resultado;
}

export async function leerProcesosDireccion(raiz: string, python = "python3"): Promise<LecturaDireccion | null> {
    try {
        const { stdout } = await correr(python, [path.join(raiz, "scripts", "puente", "procesos_direccion.py"), "estado", "--json"], {
            cwd: raiz,
            timeout: 8_000,
            maxBuffer: 2_000_000,
        });
        const linea = stdout.trim().split("\n").pop() ?? "";
        const lectura = leerEstadoDireccion(JSON.parse(linea)) || { generadoMs: 0, procesos: [] };

        const python3 = python || "python3";
        const { chats: chatsGitHub, leidoMs } = await leerChatsClaudeGitHub(python3);

        const ahora = Date.now();
        const fichasIds = leerFichasDireccion();

        const procesos: ProcesoDireccion[] = [...lectura.procesos];

        for (const chat of chatsGitHub) {
            const rama = chat.rama || "";
            if (yaTieneFicha(rama, fichasIds)) continue;

            const titulo = limpiarTexto(chat.titulo, 120) || "Chat de Claude";
            const t = chat.ultimaActividadMs ? Number(chat.ultimaActividadMs) : 0;
            const edadMin = t && ahora - t > 20 * 60_000 ? Math.round((ahora - t) / 60_000 * 10) / 10 : undefined;
            const esActivo = !edadMin || (Number(chat.activo) && (ahora - t) <= 30 * 60_000);

            const id = `claude-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;

            procesos.push({
                id,
                titulo: `Chat de Claude: ${titulo}`,
                modelo: "claude",
                tipo: "agente",
                donde: `~/Documents/starseed-opus/OPUS1106-${id}` || "sin árbol declarado",
                rama: rama || null,
                fase: null,
                desdeMs: t ? t : null,
                estado: esActivo ? "activo" : "en-silencio",
                senal: edadMin !== undefined ? `sin actividad hace ${edadMin} min` : null,
                ultimaSenalMs: t || null,
                cerradoMs: null,
                porque: edadMin !== undefined ? `dato de más de 20 minutos` : "",
                relevable: false,
            });
        }

        return { generadoMs: lectura.generadoMs, procesos };
    } catch {
        return null;
    }
}
