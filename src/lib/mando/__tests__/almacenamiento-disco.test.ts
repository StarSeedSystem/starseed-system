import { describe, it, expect, vi, afterEach } from "vitest";
import { medirDisco, interpretarDf, esMismoVolumen } from "../almacenamiento";

const ctx = vi.hoisted(() => ({
    dfStdout: "",
    execute: [] as string[],
}));

vi.mock("node:child_process", () => ({
    execFile: (bin: string, args: string[], _o: unknown, cb: (e: Error | null, r: { stdout: string }) => void) => {
        ctx.execute.push(`${bin} ${args.join(" ")}`);
        cb(null, { stdout: ctx.dfStdout });
    },
}));

vi.mock("node:fs/promises", () => ({
    stat: async () => ({ isDirectory: () => true, size: 0 }),
    lstat: async () => ({ isSymbolicLink: () => false, isDirectory: () => false }),
    readdir: async () => [],
    mkdir: async () => {},
    open: async () => ({ fd: 0, close: async () => {} }),
    writeFile: async () => {},
    readFile: async () => "{}",
}));

vi.mock("../raiz", () => ({
    raizDelProyecto: () => "/tmp/test-repo",
}));

afterEach(() => {
    ctx.dfStdout = "";
    ctx.execute.length = 0;
});

describe("interpretarDf", () => {
    it("extrae total, libre y usado del segundo renglón POSIX", () => {
        ctx.dfStdout = "Filesystem     1024-blocks      Used Available Capacity Mounted on\n/dev/disk2s1      938699056  234567890  704131166     25% /\n";
        const r = interpretarDf(ctx.dfStdout);
        expect(r?.totalMb).toBe(916698);
        expect(r?.libreMb).toBe(687628);
        expect(r?.usadoPct).toBe(25);
    });

    it("devuelve null con entrada insuficiente", () => {
        expect(interpretarDf("")).toBeNull();
        expect(interpretarDf("solo-una-linea")).toBeNull();
    });

    it("devuelve null con valores no finitos", () => {
        ctx.dfStdout = "Filesystem     1024-blocks      Used Available Capacity Mounted on\n/dev/disk2s1          abc         def         ghi     50% /\n";
        expect(interpretarDf(ctx.dfStdout)).toBeNull();
    });
});

describe("esMismoVolumen", () => {
    it("devuelve true si el filesystem coincide", () => {
        const df1 = "Filesystem      1024-blocks   Used Available Capacity Mounted on\n/dev/disk2s1      938699056  234567890  704131166     25% /";
        const df2 = "Filesystem      1024-blocks   Used Available Capacity Mounted on\n/dev/disk2s1      938699056  234567890  704131166     25% /mnt/data";
        expect(esMismoVolumen(df1, df2)).toBe(true);
    });

    it("devuelve true si los puntos de montaje coinciden", () => {
        const df1 = "Filesystem      1024-blocks   Used Available Capacity Mounted on\n/dev/disk1      938699056  234567890  704131166     25% /mnt/data";
        const df2 = "Filesystem      1024-blocks   Used Available Capacity Mounted on\n/dev/disk2      938699056  234567890  704131166     25% /mnt/data";
        expect(esMismoVolumen(df1, df2)).toBe(true);
    });

    it("devuelve false con líneas insuficientes", () => {
        expect(esMismoVolumen("", "valido")).toBe(false);
        expect(esMismoVolumen("valido", "")).toBe(false);
    });
});

describe("medirDisco", () => {
    it("llama a df con la raíz del proyecto", async () => {
        ctx.dfStdout = "Filesystem     1024-blocks      Used Available Capacity Mounted on\n/dev/disk2s1      938699056  234567890  704131166     25% /\n";
        const r = await medirDisco();
        expect(r?.totalMb).toBe(916698);
        expect(r?.libreMb).toBe(687628);
        expect(r?.usadoPct).toBe(25);
        expect(ctx.execute.some(c => c.startsWith("df -kP"))).toBe(true);
    });
});