import { mkdtempSync, mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { crearLatidoLigero, cuerpoLatido } from "../latido-ligero";
import { leerLineasFinalesSync } from "../cola-archivo-servidor";

describe("crearLatidoLigero", () => {
    it("responde al instante sin esperar al cálculo y luego trae la foto", async () => {
        let t = 1000;
        let soltar!: (v: string) => void;
        const calcular = vi.fn(() => new Promise<string>((r) => { soltar = r; }));
        const leer = crearLatidoLigero(calcular, 10_000, () => t);
        const a = leer();
        expect(a.valor).toBeNull();
        expect(a.calculando).toBe(true);
        leer();
        expect(calcular).toHaveBeenCalledTimes(1);
        soltar("foto");
        await Promise.resolve();
        await Promise.resolve();
        expect(leer().valor).toBe("foto");
        t += 11_000;
        const c = leer();
        expect(c.valor).toBe("foto"); // sigue sirviendo la anterior mientras refresca
        expect(calcular).toHaveBeenCalledTimes(2);
    });

    it("un fallo no tumba y no reintenta antes de la vigencia", async () => {
        const calcular = vi.fn(() => Promise.reject(new Error("x")));
        const leer = crearLatidoLigero(calcular, 10_000, () => 5);
        leer();
        await Promise.resolve();
        await Promise.resolve();
        expect(leer().valor).toBeNull();
        expect(calcular).toHaveBeenCalledTimes(1);
    });
});

describe("cuerpoLatido", () => {
    it("pesa menos de 2 KB aunque haya cientos de colas y deja fuera las terminadas", () => {
        const saludes = Array.from({ length: 300 }, (_, i) => ({
            cola: `c${i}`, estado: i % 2 ? "terminada" : "huerfana", pendientes: 3, motivo: "m".repeat(500),
        }));
        const c = cuerpoLatido({ valor: { saludes, resumen: { frase: "x" }, autocuracion: { activa: false } }, generadoMs: 1, calculando: false }, "b1", 0);
        expect(JSON.stringify(c).length).toBeLessThan(2048);
        expect(c.ok).toBe(true);
        expect(c.saludes.every((s) => s.estado !== "terminada")).toBe(true);
        expect(c.build).toBe("b1");
    });
    it("sin foto devuelve un cuerpo válido", () => {
        const c = cuerpoLatido({ valor: null, generadoMs: null, calculando: true }, undefined, 0);
        expect(c).toMatchObject({ ok: true, saludes: [], calentando: true, build: null });
    });
});

describe("leerLineasFinalesSync", () => {
    it("lee solo la cola de un archivo grande y descarta la línea cortada", () => {
        const d = mkdtempSync(path.join(tmpdir(), "cola-1212-"));
        const f = path.join(d, "chat.jsonl");
        const lineas = Array.from({ length: 5000 }, (_, i) => JSON.stringify({ i, relleno: "z".repeat(200) }));
        writeFileSync(f, lineas.join("\n") + "\n");
        const r = leerLineasFinalesSync(f, 4096);
        expect(r.length).toBeLessThan(30);
        expect(JSON.parse(r[r.length - 1]).i).toBe(4999);
        for (const l of r) expect(() => JSON.parse(l)).not.toThrow();
        expect(leerLineasFinalesSync(path.join(d, "no-existe"))).toEqual([]);
    });
});

describe("leerProgreso recuerda el archivo que no cambió", () => {
    it("no vuelve a parsear con el mismo mtime y ve el cambio", async () => {
        const raiz = mkdtempSync(path.join(tmpdir(), "prog-1212-"));
        const olas = path.join(raiz, "starseed_memory_root", "olas");
        mkdirSync(olas, { recursive: true });
        const f = path.join(olas, "progreso.json");
        writeFileSync(f, JSON.stringify({ A1: { estado: "commit" } }));
        vi.resetModules();
        process.env.STARSEED_ROOT = raiz;
        const parse = vi.spyOn(JSON, "parse");
        const { leerProgreso } = await import("../lector-local");
        const a = await leerProgreso();
        const llamadas = parse.mock.calls.length;
        const b = await leerProgreso();
        expect(parse.mock.calls.length).toBe(llamadas);
        expect(b).toEqual(a);
        writeFileSync(f, JSON.stringify({ A1: { estado: "commit" }, A2: { estado: "pendiente" } }));
        const futuro = new Date(Date.now() + 5000);
        utimesSync(f, futuro, futuro);
        expect(Object.keys(await leerProgreso())).toEqual(["A1", "A2"]);
        parse.mockRestore();
        delete process.env.STARSEED_ROOT;
    });
});
