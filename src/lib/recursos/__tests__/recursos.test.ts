/**
 * Tests para el módulo de recursos del sistema (capacidad-1002).
 * Solo funciones puras: entrada → salida, sin red, sin disco, sin procesos lanzados.
 */
import { describe, it, expect } from "vitest";
import {
    memoriaDeMeminfo,
    memoriaDeVmStat,
    memoriaBasica,
    discoDeDf,
    procesosDePs,
    procesosIA,
    hardwareBasico,
    estadoCapacidadMemoria,
    estadoCapacidadDisco,
} from "../index";

describe("memoriaDeMeminfo", () => {
    it("extrae memoria disponible de /proc/meminfo válido", () => {
        const meminfo = `
MemTotal:       16384000 kB
MemFree:          4096000 kB
MemAvailable:    8192000 kB
SwapTotal:       8192000 kB
SwapFree:        6144000 kB
        `.trim();
        const result = memoriaDeMeminfo(meminfo);
        expect(result).not.toBeNull();
        expect(result!.totalGb).toBeCloseTo(15.6, 0);
        expect(result!.disponibleGb).toBeCloseTo(7.8, 0);
        expect(result!.swapUsadoMb).toBeCloseTo(2000, 0);
    });

    it("retorna MemTotal y disponible 0 si solo MemTotal está", () => {
        expect(memoriaDeMeminfo("MemTotal: 16384000")).not.toBeNull();
        expect(memoriaDeMeminfo("MemTotal: 16384000")!.totalGb).toBeCloseTo(15.6, 0);
    });

    it("usa MemFree cuando MemAvailable falta", () => {
        const meminfo = `
MemTotal:       16384000 kB
MemFree:          4096000 kB
        `.trim();
        const result = memoriaDeMeminfo(meminfo);
        expect(result).not.toBeNull();
        expect(result!.disponibleGb).toBeCloseTo(4, 0);
    });
});

describe("memoriaDeVmStat", () => {
    it("extrae memoria usable de vm_stat", () => {
        const vmStat = `
Mach Virtual Memory Statistics: (page size of 4096 bytes)
Pages free:                         12345.
Pages active:                       54321.
Pages inactive:                     67890.
        `.trim();
        const totalBytes = 8 * 1024 * 1024 * 1024;
        const libreBytes = 2 * 1024 * 1024 * 1024;
        const result = memoriaDeVmStat(vmStat, totalBytes, libreBytes);
        expect(result.totalGb).toBeCloseTo(8, 0);
        expect(result.paginaBytes).toBe(4096);
    });

    it("maneja vm_stat sin Pages inactive", () => {
        const vmStat = `
Mach Virtual Memory Statistics: (page size of 4096 bytes)
Pages free:                         12345.
        `.trim();
        const result = memoriaDeVmStat(vmStat, 8 * 1024 * 1024 * 1024, 2 * 1024 * 1024 * 1024);
        expect(result.disponibleGb).toBeGreaterThan(0);
    });
});

describe("memoriaBasica", () => {
    it("retorna memoria básica usando os.freemem()", () => {
        const result = memoriaBasica();
        expect(result.totalGb).toBeGreaterThan(0);
        expect(result.disponibleGb).toBeGreaterThan(0);
        expect(result.totalGb).toBeGreaterThanOrEqual(result.disponibleGb);
        expect(result.usoPct).toBeGreaterThanOrEqual(0);
        expect(result.usoPct).toBeLessThanOrEqual(100);
    });
});

describe("discoDeDf", () => {
    it("interpreta correctamente la salida de df -kP", () => {
        const df = `
Filesystem    1024-blocks      Used Available Capacity Mounted on
/dev/disk2    471859200  228345600  243513600      48% /
        `.trim();
        const result = discoDeDf(df);
        expect(result).not.toBeNull();
        expect(result!.totalGb).toBeCloseTo(450, 0);
        expect(result!.usoPct).toBe(48);
    });

    it("devuelve null para salida inválida", () => {
        expect(discoDeDf("")).toBeNull();
        expect(discoDeDf("single line")).toBeNull();
    });
});

describe("procesosDePs", () => {
    it("parsea correctamente la salida de ps", () => {
        const ps = `
  1234  15.0   512000 Python agent script.py
  5678   0.0    12000 vim file.txt
        `.trim();
        const result = procesosDePs(ps);
        expect(result).toHaveLength(2);
        expect(result[0].pid).toBe(1234);
        expect(result[0].cpuPct).toBe(15);
        expect(result[0].memMb).toBe(500);
        expect(result[0].comando).toContain("Python");
        expect(result[1].cpuPct).toBe(0);
    });

    it("maneja salidas de ps vacías", () => {
        expect(procesosDePs("")).toEqual([]);
    });

    it("maneja líneas incompletas", () => {
        const ps = `
invalid line
1234 1.0 100
        `.trim();
        const result = procesosDePs(ps);
        expect(result).toHaveLength(0);
    });
});

describe("procesosIA", () => {
    const todos: ReturnType<typeof procesosDePs> = [
        { pid: 1, cpuPct: 50, memMb: 1000, comando: "python llama-server --model test" },
        { pid: 2, cpuPct: 10, memMb: 500, comando: "/usr/bin/node server.js" },
        { pid: 3, cpuPct: 30, memMb: 800, comando: "/opt/ollama/ollama run model" },
        { pid: 4, cpuPct: 5, memMb: 200, comando: "bash script.sh" },
    ];

    it("filtra solo procesos relacionados con IA", () => {
        const result = procesosIA(todos);
        expect(result).toHaveLength(2);
        expect(result.map((p) => p.pid)).toEqual([1, 3]);
    });
});

describe("hardwareBasico", () => {
    it("retorna información de hardware básico", () => {
        const result = hardwareBasico();
        expect(result.nucleosLogicos).toBeGreaterThan(0);
        expect(result.arquitectura).toMatch(/^(x64|arm64|ia32)$/);
    });
});

describe("estadoCapacidadMemoria", () => {
    const crearMemoria = (disponible: number, total: number): any => ({
        totalGb: total,
        disponibleGb: disponible,
        usadoGb: total - disponible,
        usoPct: Math.round((1 - disponible / total) * 100),
        swapUsadoMb: 0,
        paginaBytes: null,
    });

    it("retorna crítico cuando disponible < 10%", () => {
        expect(estadoCapacidadMemoria(crearMemoria(5, 100))).toBe("crítico");
    });

    it("retorna bajo cuando disponible < 20%", () => {
        expect(estadoCapacidadMemoria(crearMemoria(15, 100))).toBe("bajo");
    });

    it("retorna medio cuando disponible < 50%", () => {
        expect(estadoCapacidadMemoria(crearMemoria(40, 100))).toBe("medio");
    });

    it("retorna alto cuando disponible >= 50%", () => {
        expect(estadoCapacidadMemoria(crearMemoria(60, 100))).toBe("alto");
    });
});

describe("estadoCapacidadDisco", () => {
    const crearDisco = (libre: number, total: number): any => ({
        totalGb: total,
        libreGb: libre,
        usadoGb: total - libre,
        usoPct: Math.round((1 - libre / total) * 100),
    });

    it("retorna crítico cuando usado > 95%", () => {
        expect(estadoCapacidadDisco(crearDisco(4, 100))).toBe("crítico");
    });

    it("retorna bajo cuando usado > 85%", () => {
        expect(estadoCapacidadDisco(crearDisco(12, 100))).toBe("bajo");
    });

    it("retorna medio cuando usado <= 85% y > 15%", () => {
        expect(estadoCapacidadDisco(crearDisco(80, 100))).toBe("medio");
    });

    it("retorna alto cuando usado <= 15%", () => {
        expect(estadoCapacidadDisco(crearDisco(95, 100))).toBe("alto");
    });
});