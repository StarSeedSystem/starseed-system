import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
    TOPE_BYTES_ARCHIVO,
    TOPE_ENTRADAS,
    historialEspacio,
    leerArchivoEspacio,
    listarEspacio,
    parsearHistorial,
    buscarEspacio,
} from "../espacio-canal-servidor";
import { Coincidencia } from "../buscar-canal";

let raiz = "";
let fuera = "";

beforeAll(() => {
    raiz = mkdtempSync(path.join(tmpdir(), "canal-esp-"));
    fuera = mkdtempSync(path.join(tmpdir(), "canal-fuera-"));
    mkdirSync(path.join(raiz, "memory/diseno"), { recursive: true });
    mkdirSync(path.join(raiz, "memory/.git"), { recursive: true });
    mkdirSync(path.join(raiz, "memory/muchos"), { recursive: true });
    writeFileSync(path.join(raiz, "memory/state.md"), "# Estado\nlínea 2\n");
    writeFileSync(path.join(raiz, "memory/zeta.md"), "z");
    writeFileSync(path.join(raiz, "memory/.env.local"), "SECRETO=1");
    writeFileSync(path.join(raiz, "memory/clave.pem"), "x");
    writeFileSync(path.join(raiz, "memory/.git/config"), "x");
    writeFileSync(path.join(raiz, "memory/grande.md"), "a".repeat(TOPE_BYTES_ARCHIVO + 500));
    writeFileSync(path.join(raiz, "memory/foto.png"), Buffer.from([137, 80, 78, 71]));
    writeFileSync(path.join(raiz, "memory/raro.xyz"), Buffer.from([1, 2, 0, 3]));
    writeFileSync(path.join(raiz, "memory/diseno/reglas.md"), "reglas");
    writeFileSync(path.join(fuera, "secreto.md"), "no debe verse");
    symlinkSync(path.join(fuera, "secreto.md"), path.join(raiz, "memory/enlace.md"));
    symlinkSync(fuera, path.join(raiz, "memory/carpeta-fuera"));
    for (let i = 0; i < TOPE_ENTRADAS + 20; i++) writeFileSync(path.join(raiz, "memory/muchos", `f${String(i).padStart(4, "0")}.txt`), "");
});

afterAll(() => {
    rmSync(raiz, { recursive: true, force: true });
    rmSync(fuera, { recursive: true, force: true });
});

const deps = () => ({ raizRepo: raiz, git: vi.fn(async () => "") });

describe("listarEspacio", () => {
    it("lista con carpetas primero y sin lo prohibido ni los enlaces que salen", async () => {
        const r = await listarEspacio("principal", "memory", deps());
        expect(r.status).toBe(200);
        const nombres = (r.cuerpo.entradas as Array<{ nombre: string; tipo: string }>).map((e) => e.nombre);
        expect(nombres.slice(0, 2)).toEqual(["diseno", "muchos"]);
        expect(nombres).toContain("state.md");
        for (const prohibido of [".env.local", "clave.pem", ".git", "enlace.md", "carpeta-fuera"]) expect(nombres).not.toContain(prohibido);
    });

    it("recorta a 500 entradas y lo avisa", async () => {
        const r = await listarEspacio("principal", "memory/muchos", deps());
        expect((r.cuerpo.entradas as unknown[]).length).toBe(TOPE_ENTRADAS);
        expect(r.cuerpo.truncado).toBe(true);
        expect(r.cuerpo.total).toBe(TOPE_ENTRADAS + 20);
    });

    it("niega rutas fuera del canal y carpetas inexistentes", async () => {
        expect((await listarEspacio("principal", "../", deps())).status).toBe(403);
        expect((await listarEspacio("principal", "memory/.git", deps())).status).toBe(403);
        expect((await listarEspacio("principal", "memory/no-existe", deps())).status).toBe(404);
        expect((await listarEspacio("principal", "memory/carpeta-fuera", deps())).status).toBe(404);
    });

    it("lee la capa de producción con la lectura inyectada", async () => {
        const capa = {
            listar: vi.fn(async () => ({ items: [
                { nombre: "caso-1", tipo: "folder" as const, ruta: "caso-1" },
                { nombre: "ficha.md", tipo: "file" as const, ruta: "ficha.md", driveLink: "https://drive.google.com/x" },
            ] })),
            leer: vi.fn(),
        };
        const r = await listarEspacio("audiovisual", "produccion-starseed", { raizRepo: raiz, capa });
        expect(capa.listar).toHaveBeenCalledWith("");
        const e = r.cuerpo.entradas as Array<{ ruta: string; enlaceDrive?: string }>;
        expect(e.map((x) => x.ruta)).toEqual(["produccion-starseed/caso-1", "produccion-starseed/ficha.md"]);
        expect(e[1].enlaceDrive).toBe("https://drive.google.com/x");
    });
});

describe("leerArchivoEspacio", () => {
    it("abre un archivo de texto", async () => {
        const r = await leerArchivoEspacio("principal", "memory/state.md", deps());
        expect(r.status).toBe(200);
        expect(r.cuerpo.texto).toBe("# Estado\nlínea 2\n");
        expect(r.cuerpo.recortado).toBe(false);
        expect(r.cuerpo.binario).toBe(false);
    });

    it("recorta lo que pasa de 200 KB y lo avisa", async () => {
        const r = await leerArchivoEspacio("principal", "memory/grande.md", deps());
        expect(r.cuerpo.recortado).toBe(true);
        expect((r.cuerpo.texto as string).length).toBe(TOPE_BYTES_ARCHIVO);
    });

    it("de un binario solo da sus datos", async () => {
        for (const ruta of ["memory/foto.png", "memory/raro.xyz"]) {
            const r = await leerArchivoEspacio("principal", ruta, deps());
            expect(r.cuerpo.binario).toBe(true);
            expect(r.cuerpo.texto).toBeUndefined();
        }
    });

    it("niega lo prohibido, lo de otros canales y los enlaces que salen", async () => {
        for (const ruta of ["memory/.env.local", "memory/clave.pem", "memory/.git/config", "memory/../x", "scripts/puente/x.py"]) {
            const r = await leerArchivoEspacio("principal", ruta, deps());
            expect(r.status, ruta).toBe(403);
            expect(JSON.stringify(r.cuerpo)).not.toContain("SECRETO");
        }
        const e = await leerArchivoEspacio("principal", "memory/enlace.md", deps());
        expect(e.status).toBe(404);
        expect(JSON.stringify(e.cuerpo)).not.toContain("no debe verse");
    });

    it("lee un archivo de la capa con la lectura inyectada", async () => {
        const capa = { listar: vi.fn(), leer: vi.fn(async () => ({ contenido: "ficha", tipo: "markdown", nombre: "ficha.md", driveLink: "https://drive.google.com/d" })) };
        const r = await leerArchivoEspacio("audiovisual", "produccion-starseed/caso-1/ficha.md", { raizRepo: raiz, capa });
        expect(capa.leer).toHaveBeenCalledWith("caso-1/ficha.md");
        expect(r.cuerpo.texto).toBe("ficha");
        expect(r.cuerpo.enlaceDrive).toBe("https://drive.google.com/d");
    });
});

describe("historialEspacio", () => {
    it("pide git con argumentos en lista y convierte la salida", async () => {
        const sha = "a".repeat(40);
        const git = vi.fn(async () => `${sha}\x1fMaggasukha\x1f2026-12-12T10:00:00+01:00\x1fArregla el panel\nbasura\n`);
        const r = await historialEspacio("principal", "memory/state.md", { raizRepo: raiz, git });
        expect(git).toHaveBeenCalledTimes(1);
        const [args, cwd] = git.mock.calls[0] as unknown as [string[], string];
        expect(args).toEqual(["log", "--follow", "-n", "20", "--format=%H%x1f%an%x1f%aI%x1f%s", "--", "memory/state.md"]);
        expect(cwd).toBe(raiz);
        const v = r.cuerpo.versiones as Array<Record<string, string>>;
        expect(v).toHaveLength(1);
        expect(v[0]).toMatchObject({ corto: "aaaaaaa", autor: "Maggasukha", asunto: "Arregla el panel" });
        expect(v[0].enlace).toBe(`https://github.com/StarSeedSystem/starseed-system/commit/${sha}`);
    });

    it("si git falla o el archivo no está versionado, lista vacía", async () => {
        const mal = await historialEspacio("principal", "memory/state.md", { raizRepo: raiz, git: async () => { throw new Error("x"); } });
        expect(mal.cuerpo.versiones).toEqual([]);
        const vacio = await historialEspacio("principal", "memory/state.md", deps());
        expect(vacio.cuerpo.versiones).toEqual([]);
    });

    it("niega rutas no permitidas sin llamar a git", async () => {
        const d = deps();
        expect((await historialEspacio("principal", "memory/.env.local", d)).status).toBe(403);
        expect(d.git).not.toHaveBeenCalled();
    });

    it("parsearHistorial descarta líneas sin sha y topa en 20", () => {
        const l = Array.from({ length: 30 }, (_, i) => `${String(i).padStart(40, "a")}\x1fA\x1f2026-01-01\x1fm${i}`).join("\n");
        expect(parsearHistorial(l)).toHaveLength(20);
        expect(parsearHistorial("no es sha\x1fA\x1fx\x1fy")).toEqual([]);
    });
});

describe("buscarEspacio", () => {
    it("busca en las raíces repo del canal y agrupa por archivo", async () => {
        const git = vi.fn(async (args: string[]) => {
            expect(args).toContain("-F");
            expect(args).toContain("-e");
            const idx = args.indexOf("-e");
            expect(args[idx + 1]).toBe("estado");
            return "memory/state.md:1:# Estado\nmemory/state.md:2:línea 2\nmemory/diseno/reglas.md:5:estado del diseño";
        });
        const r = await buscarEspacio("principal", "estado", { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        expect(r.cuerpo.ok).toBe(true);
        expect(r.cuerpo.ver).toBe("buscar");
        expect(r.cuerpo.consulta).toBe("estado");
        const coincidencias = r.cuerpo.coincidencias as Coincidencia[];
        expect(coincidencias.length).toBe(3);
        const archivos = r.cuerpo.archivos as { ruta: string; coincidencias: Coincidencia[] }[];
        expect(archivos.map((a) => a.ruta)).toEqual(["memory/state.md", "memory/diseno/reglas.md"]);
    });

    it("consulta de 1 letra devuelve 400", async () => {
        const git = vi.fn();
        const r = await buscarEspacio("principal", "a", { raizRepo: raiz, git });
        expect(r.status).toBe(400);
        expect(r.cuerpo.error).toBe("Escribe al menos 2 letras.");
        expect(git).not.toHaveBeenCalled();
    });

    it("consulta con caracteres de control devuelve 400", async () => {
        const git = vi.fn();
        const r = await buscarEspacio("principal", "a\x00b", { raizRepo: raiz, git });
        expect(r.status).toBe(400);
        expect(git).not.toHaveBeenCalled();
    });

    it("consulta muy larga devuelve 400", async () => {
        const git = vi.fn();
        const r = await buscarEspacio("principal", "a".repeat(81), { raizRepo: raiz, git });
        expect(r.status).toBe(400);
        expect(git).not.toHaveBeenCalled();
    });

    it("canal no de espacio devuelve 400", async () => {
        const git = vi.fn();
        const r = await buscarEspacio("desconocido", "texto", { raizRepo: raiz, git });
        expect(r.status).toBe(400);
        expect(r.cuerpo.error).toBe("Canal desconocido.");
        expect(git).not.toHaveBeenCalled();
    });

    it("sin coincidencias devuelve 200 con listas vacías", async () => {
        const git = vi.fn(async () => { throw new Error("no matches"); });
        const r = await buscarEspacio("principal", "xyz123", { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        expect(r.cuerpo.coincidencias).toEqual([]);
        expect(r.cuerpo.archivos).toEqual([]);
        expect(r.cuerpo.recortado).toBe(false);
    });

    it("no busca en la capa de producción (solo raíces repo)", async () => {
        const git = vi.fn(async (args: string[]) => {
            const rutas = args.slice(args.indexOf("--") + 1);
            expect(rutas.every((r) => r.startsWith("memory/") || r.startsWith("architecture/") || r.startsWith(".claude/"))).toBe(true);
            expect(rutas.some((r) => r.startsWith("produccion-starseed"))).toBe(false);
            return "";
        });
        const r = await buscarEspacio("audiovisual", "texto", { raizRepo: raiz, git });
        expect(r.status).toBe(200);
    });

    it("la consulta con caracteres especiales va literal (inyección)", async () => {
        const git = vi.fn(async (args: string[]) => {
            const idx = args.indexOf("-e");
            expect(args[idx + 1]).toBe("; rm -rf /");
            return "";
        });
        await buscarEspacio("principal", "; rm -rf /", { raizRepo: raiz, git });
        expect(git).toHaveBeenCalled();
    });

    it("archivos .env y prohibidos no aparecen en resultados", async () => {
        const git = vi.fn(async () => "memory/.env.local:1:SECRETO=1\nmemory/state.md:1:estado");
        const r = await buscarEspacio("principal", "estado", { raizRepo: raiz, git });
        const coincidencias = r.cuerpo.coincidencias as Coincidencia[];
        expect(coincidencias.some((c) => c.ruta.includes(".env"))).toBe(false);
        expect(coincidencias.some((c) => c.ruta === "memory/state.md")).toBe(true);
    });
});
