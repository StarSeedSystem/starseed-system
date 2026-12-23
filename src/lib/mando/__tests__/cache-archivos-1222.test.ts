// @vitest-environment node
/** VEL1222A: no releer lo que no cambió y no leer el memory root entero para enseñar unas decenas. */
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearCacheArchivos, leerCabecera, porTandas } from "../cache-archivos";
import { crearLectorMemoriasCanal } from "../memorias-canal-indice";

let raiz = "";
beforeEach(async () => { raiz = await mkdtemp(path.join(os.tmpdir(), "vel1222-")); });
afterEach(async () => { await rm(raiz, { recursive: true, force: true }); });

describe("crearCacheArchivos", () => {
    it("extrae una vez y solo repite si cambia la fecha o el tamaño", async () => {
        const f = path.join(raiz, "a.md");
        await writeFile(f, "uno");
        const extraer = vi.fn(async (r: string) => leerCabecera(r, 100));
        const leer = crearCacheArchivos(extraer);
        expect(await Promise.all([leer(f), leer(f)])).toEqual(["uno", "uno"]);
        expect(await leer(f)).toBe("uno");
        expect(extraer).toHaveBeenCalledTimes(1);
        await writeFile(f, "otro");
        expect(await leer(f)).toBe("otro");
        await utimes(f, new Date(0), new Date(0));
        await leer(f);
        expect(extraer).toHaveBeenCalledTimes(3);
    });

    it("sin archivo o con un fallo da null y reintenta la próxima vez", async () => {
        const f = path.join(raiz, "b.md");
        let falla = true;
        const leer = crearCacheArchivos(async () => { if (falla) throw new Error("x"); return "bien"; });
        expect(await leer(f)).toBeNull();
        await writeFile(f, "x");
        expect(await leer(f)).toBeNull();
        falla = false;
        expect(await leer(f)).toBe("bien");
    });

    it("no guarda más de lo pedido", async () => {
        const extraer = vi.fn(async (r: string) => r);
        const leer = crearCacheArchivos(extraer, 2);
        for (const n of ["1", "2", "3"]) await writeFile(path.join(raiz, n), n);
        for (const n of ["1", "2", "3", "1"]) await leer(path.join(raiz, n));
        expect(extraer).toHaveBeenCalledTimes(4);
    });

    it("la cabecera no deja un carácter partido y las tandas respetan el tope y el orden", async () => {
        const f = path.join(raiz, "c.md");
        await writeFile(f, "aññ");
        expect(await leerCabecera(f, 4)).toBe("añ");
        let vivas = 0;
        let pico = 0;
        const r = await porTandas([3, 1, 2, 0], 2, async (n) => {
            pico = Math.max(pico, ++vivas);
            await new Promise((ok) => setTimeout(ok, n));
            vivas--;
            return n * 10;
        });
        expect(r).toEqual([30, 10, 20, 0]);
        expect(pico).toBe(2);
    });
});

describe("crearLectorMemoriasCanal", () => {
    it("enseña las más recientes de cada nivel con los totales reales", async () => {
        const mem = path.join(raiz, "starseed_memory_root");
        await mkdir(path.join(mem, "soul"), { recursive: true });
        await mkdir(path.join(mem, "memory", "audiovisual"), { recursive: true });
        await mkdir(path.join(mem, "canales", "audiovisual"), { recursive: true });
        await writeFile(path.join(mem, "soul", "alma.md"), `---\n# Principios\nTexto\n${"x".repeat(50_000)}`);
        await writeFile(path.join(mem, "canales", "audiovisual", "guion.md"), "# Guion");
        await writeFile(path.join(mem, "memory", "foto.png"), "no");
        for (let i = 0; i < 5; i++) {
            const f = path.join(mem, "memory", `m${i}.md`);
            await writeFile(f, `# Memoria ${i}`);
            await utimes(f, new Date(i * 1000), new Date(i * 1000));
        }
        const leer = crearLectorMemoriasCanal(mem, 2);
        const p = await leer("principal");
        expect(p.totalArchivos).toBe(7);
        expect(p.tamanoTotal).toBeGreaterThan(50_000);
        const alma = p.entradas.find((e) => e.nivel === "alma")!;
        expect(alma.archivos[0]).toMatchObject({ ruta: "starseed_memory_root/soul/alma.md", titulo: "Principios" });
        expect(alma.archivos[0].resumen.startsWith("# Principios Texto")).toBe(true);
        const memoria = p.entradas.find((e) => e.nivel === "memoria")!;
        expect(memoria.total).toBe(6);
        expect(memoria.archivos.map((a) => a.titulo)).toEqual(["Guion", "Memoria 4"]);
        expect(p.archivos).toHaveLength(3);
        const a = await leer("audiovisual");
        expect(a.archivos.map((x) => x.titulo)).toEqual(["Guion"]);
        expect(a.totalArchivos).toBe(1);
    });
});
