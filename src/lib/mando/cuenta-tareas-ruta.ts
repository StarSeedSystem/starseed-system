/**
 * Lo auxiliar de `GET /api/mando/cuenta-tareas` (POT1223C · 2026-12-23) — SOLO servidor.
 * ─────────────────────────────────────────────────────────────────────────────
 * Lee lo que dejó `scripts/puente/cuenta_tareas.py` y, si está viejo, lo repite en segundo plano.
 * Lo que decide (qué se enseña, cuándo se repite, qué se dice si falla) es puro; el disco y el proceso van al final.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import { raizDelProyecto } from "@/lib/mando/raiz";

/** Con más de 15 minutos el recuento se repite solo. */
export const RECUENTO_VIEJO_MS = 15 * 60_000;
/** Tras un intento, lo que se espera antes del siguiente: un fallo fijo no se relanza en cada pregunta. */
export const ESPERA_TRAS_INTENTO_MS = 5 * 60_000;
/** El guion hace dos lecturas de git de 120 s como mucho; pasado esto se corta y no queda suelto. */
const TOPE_RECUENTO_MS = 5 * 60_000;

const FECHA = /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:?\d{2})$/;

function esObjeto(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** PURA. Lista blanca: cifras, fecha y ramas conocidas. De las colas ilegibles sale cuántas son, no su nombre. */
export function recuentoPublico(dato: unknown): Record<string, unknown> | null {
    if (!esObjeto(dato)) return null;
    const { total, clases, generado, colas_ilegibles: colas, ramas_sin_leer: ramas } = dato;
    const cifras = esObjeto(clases)
        ? Object.fromEntries(Object.entries(clases).filter(([k, v]) => /^[a-z_]+$/.test(k) && typeof v === "number"))
        : undefined;
    return {
        total: typeof total === "number" ? total : undefined,
        clases: cifras,
        generado: typeof generado === "string" && FECHA.test(generado) ? generado : undefined,
        colas_ilegibles: Array.isArray(colas) ? colas.map(() => "cola") : undefined,
        ramas_sin_leer: Array.isArray(ramas) ? ramas.filter((r) => r === "origin/main" || r === "main") : undefined,
    };
}

/** PURA. Qué decir cuando un intento falla: separa el fallo de la máquina del fallo del recuento. */
export function motivoDeFallo(error: unknown): string {
    const datos: Record<string, unknown> = esObjeto(error) ? error : {};
    if (datos.killed === true) return "El último recuento tardó demasiado y se cortó. Se repetirá solo.";
    // 126 y 127 son «no pude ejecutar Python»: el guion no llegó a empezar.
    if (typeof datos.code === "number" && datos.code < 126) return "El último recuento no pudo leer las tareas. Se repetirá solo.";
    return "No se pudo poner en marcha el recuento en esta máquina. Se repetirá solo.";
}

/** Un recuento a la vez. `lanzar` acaba cuando acaba el proceso; el turno se suelta siempre, también si falla. */
export function crearRecontador(lanzar: () => Promise<unknown>) {
    let enMarcha = false;
    let ultimoIntento = -Infinity;
    let fallo: string | null = null;

    async function correr(): Promise<void> {
        try {
            await lanzar();
            fallo = null;
        } catch (e) {
            fallo = motivoDeFallo(e);
        } finally {
            enMarcha = false;
        }
    }

    return {
        /** `edadMs` null = no hay dato legible. Responde al momento si hay un recuento en marcha. */
        pedir(edadMs: number | null, ahoraMs: number): boolean {
            const reciente = edadMs !== null && edadMs >= 0 && edadMs <= RECUENTO_VIEJO_MS;
            if (!enMarcha && !reciente && ahoraMs - ultimoIntento >= ESPERA_TRAS_INTENTO_MS) {
                enMarcha = true;
                ultimoIntento = ahoraMs;
                void correr();
            }
            return enMarcha;
        },
        aviso: (): string | null => fallo,
    };
}

/** El recuento guardado y su edad según el archivo; sin archivo o ilegible, los dos a null. */
async function leerGuardado(ahoraMs: number): Promise<{ dato: Record<string, unknown> | null; edadMs: number | null }> {
    try {
        const archivo = path.join(os.homedir(), ".starseed", "cuenta-tareas.json");
        const { mtimeMs } = await stat(archivo);
        const dato = recuentoPublico(JSON.parse(await readFile(archivo, "utf-8")));
        return { dato, edadMs: dato ? ahoraMs - mtimeMs : null };
    } catch {
        return { dato: null, edadMs: null };
    }
}

const recontador = crearRecontador(() => {
    const python = existsSync("/opt/homebrew/bin/python3") ? "/opt/homebrew/bin/python3" : "python3";
    // Hijo del servidor, con tope: nunca suelto (`detached`). El guion escribe el archivo de una vez.
    return promisify(execFile)(python, ["scripts/puente/cuenta_tareas.py"], { cwd: raizDelProyecto(), timeout: TOPE_RECUENTO_MS });
});

/** Lo que responde la ruta: el recuento que hay (nadie espera al nuevo), si se está repitiendo y el último fallo. */
export async function estadoCuentaTareas(): Promise<{ dato: Record<string, unknown> | null; recontando: boolean; aviso: string | null }> {
    const ahoraMs = Date.now();
    const { dato, edadMs } = await leerGuardado(ahoraMs);
    const recontando = recontador.pedir(edadMs, ahoraMs);
    return { dato, recontando, aviso: recontando ? null : recontador.aviso() };
}
