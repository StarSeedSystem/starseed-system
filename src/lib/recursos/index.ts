/**
 * Recursos del sistema: métricas de memoria, disco, hardware y procesos.
 * Módulo puro (sin acceso a red) para generar reportes estructurados.
 * (capacidad-1002)
 */

import os from "node:os";
import { execFile } from "node:child_process";
import { statfs } from "node:fs/promises";
import { promisify } from "node:util";
import type { CapacidadInfo, DiscoInfo, EstadoCapacidad, HardwareInfo, MemoriaInfo, ProcesoInfo, ReporteCapacidad } from "./types";

const execFileAsync = promisify(execFile);

/** Umbrales para determinar el estado de capacidad. */
const UMBRAL_MEMORIA = { bajo: 0.2, crítico: 0.1 };
const UMBRAL_DISCO_LIBRE_CRITICO = 5;
const UMBRAL_DISCO_LIBRE_BAJO = 15;

function kbToGb(kb: number): number {
    return Math.round((kb / 1024 / 1024) * 10) / 10;
}

function bytesToMb(bytes: number): number {
    return Math.round(bytes / 1024 / 1024);
}

/**
 * Memoria según `/proc/meminfo` (Linux) o `os.freemem()`/`os.totalmem()`.
 * Función pura que recibe el texto de `/proc/meminfo` y devuelve la información.
 * Solo se usan campos disponibles; valores faltantes son null.
 */
export function memoriaDeMeminfo(texto: string): MemoriaInfo | null {
    const kb = (campo: string): number | null => {
        const m = new RegExp(`^${campo}:\\s*(\\d+)`, "m").exec(texto);
        return m ? Number(m[1]) : null;
    };
    const totalKb = kb("MemTotal");
    if (totalKb === null) return null;
    const disponibleKb = kb("MemAvailable");
    const memFreeKb = kb("MemFree");
    const libreKb = disponibleKb !== null ? disponibleKb : (memFreeKb ?? 0);
    const swapTotal = kb("SwapTotal");
    const swapFree = kb("SwapFree");
    const usoPct = Math.round(((totalKb - libreKb) / totalKb) * 100);
    return {
        totalGb: kbToGb(totalKb),
        disponibleGb: kbToGb(libreKb),
        usadoGb: kbToGb(totalKb - libreKb),
        usoPct,
        swapUsadoMb: swapTotal !== null && swapFree !== null ? Math.round((swapTotal - swapFree) / 1024) : null,
        paginaBytes: null,
    };
}

/**
 * Memoria en macOS usando `os.totalmem()`, `os.freemem()` y `vm_stat`.
 * Función pura que recibe el texto de `vm_stat` y devuelve MemoriaInfo.
 */
export function memoriaDeVmStat(textoVmStat: string, totalBytes: number, libreBytes: number): MemoriaInfo {
    const paginaMatch = /page size of\s+(\d+)/i.exec(textoVmStat);
    const paginasMatch = /^Pages inactive:\s+(\d+)/m.exec(textoVmStat);
    const paginaBytes = paginaMatch ? Number(paginaMatch[1]) : 4096;
    const paginasInactive = paginasMatch ? Number(paginasMatch[1]) : 0;
    const libreIncluyendoInactive = libreBytes + paginasInactive * paginaBytes;
    const libreMb = bytesToMb(libreIncluyendoInactive);
    const totalMb = bytesToMb(totalBytes);
    const usadoMb = totalMb - libreMb;
    return {
        totalGb: kbToGb(totalMb * 1024),
        disponibleGb: kbToGb(libreMb * 1024),
        usadoGb: kbToGb(usadoMb * 1024),
        usoPct: Math.round((usadoMb / totalMb) * 100),
        swapUsadoMb: null,
        paginaBytes,
    };
}

/**
 * Extrae memoria disponible usando solo `os.freemem()` y `os.totalmem()`.
 * Función pura para sistemas que no tienen vm_stat ni /proc/meminfo.
 */
export function memoriaBasica(): MemoriaInfo {
    const totalBytes = os.totalmem();
    const libreBytes = os.freemem();
    const totalMb = bytesToMb(totalBytes);
    const libreMb = bytesToMb(libreBytes);
    const usadoMb = totalMb - libreMb;
    return {
        totalGb: kbToGb(totalMb * 1024),
        disponibleGb: kbToGb(libreMb * 1024),
        usadoGb: kbToGb(usadoMb * 1024),
        usoPct: Math.round((usadoMb / totalMb) * 100),
        swapUsadoMb: null,
        paginaBytes: null,
    };
}

/**
 * Interpreta la salida de `df` para obtener información de disco.
 * Función pura: recibe stdout de `df -kP <ruta>`.
 */
export function discoDeDf(stdout: string): DiscoInfo | null {
    const lineas = stdout.trim().split("\n").filter((l) => l.trim().length > 0);
    if (lineas.length < 2) return null;
    const partes = lineas[1].trim().split(/\s+/);
    const totalKb = Number(partes[1]);
    const usadoKb = Number(partes[2]);
    const libreKb = Number(partes[3]);
    if (!Number.isFinite(totalKb) || totalKb <= 0) return null;
    const totalMb = totalKb / 1024;
    const libreMb = libreKb / 1024;
    const usadoMb = usadoKb / 1024;
    return {
        totalGb: kbToGb(totalMb * 1024),
        libreGb: kbToGb(libreMb * 1024),
        usadoGb: kbToGb(usadoMb * 1024),
        usoPct: Math.round((usadoKb / totalKb) * 100),
    };
}

/**
 * Parsea la salida de `ps -axo pid=,pcpu=,rss=,args=` para identificar procesos.
 * Función pura: recibe el stdout crudo y devuelve array de ProcesoInfo.
 */
export function procesosDePs(stdout: string): ProcesoInfo[] {
    const lineas = stdout.trim().split("\n").filter((l) => l.trim().length > 0);
    const procesos: ProcesoInfo[] = [];
    for (const linea of lineas) {
        const partes = linea.trim().split(/\s+/);
        if (partes.length < 4) continue;
        const pid = Number(partes[0]);
        if (!Number.isFinite(pid) || pid <= 0) continue;
        const cpuStr = partes[1];
        const rssStr = partes[2];
        const cpuNum = Number(cpuStr);
        const cpuPct = (cpuStr === "-" || !Number.isFinite(cpuNum)) ? null : cpuNum;
        const rssKb = Number(rssStr);
        const memMb = Number.isFinite(rssKb) && rssKb > 0 ? Math.round(rssKb / 1024) : 0;
        const comando = partes.slice(3).join(" ").slice(0, 120);
        procesos.push({ pid, cpuPct, memMb, comando });
    }
    return procesos;
}

/**
 * Detecta procesos que típicamente corren modelos de IA.
 * Filtra por nombre de proceso o argumentos comunes de LLMs.
 */
export function procesosIA(procesos: ProcesoInfo[]): ProcesoInfo[] {
    const patrones = [
        /llama-server/i, /llama\.cpp/i, /ggml/i, /ollama/i,
        /llm\.server/i, /server\.py/i, /nemotron/i, /minimax/i,
        /bitnet/i, /gguf/i, /transformers/i, /pytorch/i,
        /llama-cpp/i, /text-generation/i, /inference/i,
    ];
    return procesos.filter((p) => patrones.some((pat) => pat.test(p.comando)));
}

/**
 * Hardware básico: núcleos, arquitectura y modelo.
 */
export function hardwareBasico(): HardwareInfo {
    const cpus = os.cpus();
    return {
        nucleosLogicos: cpus.length,
        nucleosFisicos: null,
        arquitectura: os.arch(),
        modelo: cpus[0]?.model ?? null,
    };
}

/**
 * Estado de capacidad basado en memoria disponible.
 */
export function estadoCapacidadMemoria(mem: MemoriaInfo): EstadoCapacidad {
    if (mem.disponibleGb / mem.totalGb < UMBRAL_MEMORIA.crítico) return "crítico";
    if (mem.disponibleGb / mem.totalGb < UMBRAL_MEMORIA.bajo) return "bajo";
    if (mem.disponibleGb / mem.totalGb < 0.5) return "medio";
    return "alto";
}

/**
 * Estado de capacidad basado en espacio en disco.
 */
export function estadoCapacidadDisco(disco: DiscoInfo): EstadoCapacidad {
    const librePct = 100 - disco.usoPct;
    if (librePct <= UMBRAL_DISCO_LIBRE_CRITICO) return "crítico";
    if (librePct <= UMBRAL_DISCO_LIBRE_BAJO) return "bajo";
    if (librePct <= 85) return "medio";
    return "alto";
}

/**
 * Genera un reporte de capacidad del sistema.
 * Módulo principal: coordina todas las métricas y produce el reporte final.
 */
export async function generarReporteCapacidad(raiz: string = process.cwd()): Promise<ReporteCapacidad> {
    const ahora = Date.now();

    let disco: DiscoInfo | null = null;
    try {
        const { stdout } = await execFileAsync("df", ["-kP", raiz], { timeout: 4000 });
        disco = discoDeDf(stdout);
    } catch {
        try {
            const stats = await statfs(raiz);
            const libreBytes = stats.bfree * stats.bsize;
            const totalBytes = stats.blocks * stats.bsize;
            disco = {
                totalGb: kbToGb(totalBytes / 1024),
                libreGb: kbToGb(libreBytes / 1024),
                usadoGb: kbToGb((totalBytes - libreBytes) / 1024),
                usoPct: Math.round(((totalBytes - libreBytes) / totalBytes) * 100),
            };
        } catch {
            disco = null;
        }
    }

    let memoria: MemoriaInfo;
    if (process.platform === "darwin") {
        try {
            const totalBytes = os.totalmem();
            const libreBytes = os.freemem();
            const vmStat = await execFileAsync("vm_stat", [], { timeout: 3000 });
            memoria = memoriaDeVmStat(String(vmStat.stdout), totalBytes, libreBytes);
        } catch {
            memoria = memoriaBasica();
        }
    } else if (process.platform === "linux") {
        try {
            const contenido = await (await import("node:fs")).readFile("/proc/meminfo", "utf8");
            const m = memoriaDeMeminfo(contenido);
            memoria = m ?? memoriaBasica();
        } catch {
            memoria = memoriaBasica();
        }
    } else {
        memoria = memoriaBasica();
    }

    let stdoutPs = "";
    try {
        const { stdout } = await execFileAsync("ps", ["-axo", "pid=,pcpu=,rss=,args="], { timeout: 5000 });
        stdoutPs = stdout;
    } catch {
        stdoutPs = "";
    }
    const todosLosProcesos = procesosDePs(stdoutPs);
    const procesosIAEncontrados = procesosIA(todosLosProcesos);

    const capacidadMem = estadoCapacidadMemoria(memoria);
    const capacidadDisco = disco ? estadoCapacidadDisco(disco) : "medio";

    const hardware = hardwareBasico();
    const capacidadHardware = (memoria.disponibleGb / memoria.totalGb >= 0.5 && (disco?.libreGb ?? 50) / (disco?.totalGb ?? 100) >= 0.5)
        ? "suficiente"
        : "limitado";

    const procesosActivos = procesosIAEncontrados.filter((p) => p.cpuPct !== null && p.cpuPct > 1);

    let sugerencia = "";
    if (capacidadMem === "crítico" || capacidadDisco === "crítico") {
        sugerencia = "URGENTE: Capacidad crítica. Considerar limpiar cachés o liberar recursos.";
    } else if (capacidadMem === "bajo" || capacidadDisco === "bajo") {
        sugerencia = "Capacidad reducida. Verificar cachés de Next.js y archivos temporales.";
    } else if (procesosActivos.length > 3) {
        sugerencia = `Se detectaron ${procesosActivos.length} procesos de IA activos. Monitorear uso de recursos.`;
    } else if (hardware.nucleosLogicos <= 4) {
        sugerencia = "Hardware limitado: considerar modelos más pequeños o ejecución remota.";
    } else {
        sugerencia = "Capacidad disponible para ejecución de modelos de IA.";
    }

    return {
        capacidadMemoria: capacidadMem,
        capacidadDisco: capacidadDisco,
        capacidadHardware,
        procesosIA: procesosActivos,
        sugerencia,
        medidoEn: ahora,
        memoriaGb: memoria.disponibleGb,
        usoPct: memoria.usoPct,
        discoGb: disco?.libreGb ?? 0,
        swapUsadoMb: memoria.swapUsadoMb,
        hardwareGb: hardware,
    };
}