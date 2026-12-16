import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
    TOPE_BYTES_ARCHIVO,
    TOPE_ENTRADAS,
    buscarEspacio,
    compararEspacio,
    historialEspacio,
    leerArchivoEspacio,
    listarEspacio,
    parsearHistorial,
    versionEspacio,
} from "../espacio-canal-servidor";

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
    it("llama a git grep una vez con -I -i -F --max-count=3 -e y devuelve coincidencias agrupadas", async () => {
        const git = vi.fn(async () => "memory/state.md:2:línea 2\nmemory/state.md:10:otra\narchitecture/contrato.md:3:línea\n");
        const r = await buscarEspacio("principal", "línea", { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        expect(r.cuerpo.ok).toBe(true);
        expect(r.cuerpo.ver).toBe("buscar");
        expect(r.cuerpo.consulta).toBe("línea");
        expect(git).toHaveBeenCalledTimes(1);
        const [args, cwd] = git.mock.calls[0] as unknown as [string[], string];
        expect(args[0]).toBe("grep");
        expect(args).toContain("-n");
        expect(args).toContain("-I");
        expect(args).toContain("-i");
        expect(args).toContain("-F");
        expect(args).toContain("--max-count=3");
        const iE = args.indexOf("-e");
        expect(iE).toBeGreaterThanOrEqual(0);
        expect(args[iE + 1]).toBe("línea");
        expect(args).toContain("--");
        // solo raíces repo del canal principal: memory, architecture, .claude/agents
        expect(args).toContain("memory");
        expect(args).toContain("architecture");
        expect(args).toContain(".claude/agents");
        expect(cwd).toBe(raiz);
        const coinc = r.cuerpo.coincidencias as Array<{ ruta: string; linea: number }>;
        expect(coinc).toHaveLength(3);
        const arch = r.cuerpo.archivos as Array<{ ruta: string; coincidencias: unknown[] }>;
        expect(arch.map((a) => a.ruta)).toEqual(["memory/state.md", "architecture/contrato.md"]);
    });

    it("la consulta con metacaracteres de shell va literal como un solo elemento tras -e", async () => {
        const git = vi.fn(async () => "memory/state.md:1:x\n");
        const consulta = "; rm -rf /";
        await buscarEspacio("principal", consulta, { raizRepo: raiz, git });
        const [args] = git.mock.calls[0] as unknown as [string[], string];
        const iE = args.indexOf("-e");
        expect(args[iE + 1]).toBe(consulta);
        // ningún argumento separada la consulta ni la parte
        expect(args.filter((a) => a.includes("rm -rf"))).toEqual([consulta]);
    });

    it("un solo carácter o consulta inválida da 400 sin llamar a git", async () => {
        const d = deps();
        const r = await buscarEspacio("principal", "a", d);
        expect(r.status).toBe(400);
        expect(r.cuerpo.error).toBe("Escribe al menos 2 letras.");
        expect(d.git).not.toHaveBeenCalled();
        expect((await buscarEspacio("principal", "", deps())).status).toBe(400);
        expect((await buscarEspacio("principal", null, deps())).status).toBe(400);
    });

    it("canal desconocido da 400 sin llamar a git", async () => {
        const d = deps();
        expect((await buscarEspacio("inexistente", "hola", d)).status).toBe(400);
        expect(d.git).not.toHaveBeenCalled();
    });

    it("sin coincidencias devuelve 200 vacío", async () => {
        const r = await buscarEspacio("principal", "zzznada", deps());
        expect(r.status).toBe(200);
        expect(r.cuerpo.coincidencias).toEqual([]);
        expect(r.cuerpo.archivos).toEqual([]);
        expect(r.cuerpo.recortado).toBe(false);
    });

    it("si git falla devuelve 200 vacío sin mostrar el error", async () => {
        const git = async () => { throw new Error("fatal: /Users/alex secreto"); };
        const r = await buscarEspacio("principal", "hola", { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        expect(r.cuerpo.coincidencias).toEqual([]);
        expect(JSON.stringify(r.cuerpo)).not.toContain("secreto");
        expect(JSON.stringify(r.cuerpo)).not.toContain("/Users");
    });

    it("descarta líneas de .env y de otra raíz no permitida", async () => {
        const git = vi.fn(async () => [
            "memory/state.md:2:ok línea",
            "memory/.env.local:1:SECRETO=1 línea",
            "scripts/puente/x.py:5:línea fuera del canal",
            "memory/nota.md:3:otra línea",
        ].join("\n"));
        const r = await buscarEspacio("principal", "línea", { raizRepo: raiz, git });
        const coinc = r.cuerpo.coincidencias as Array<{ ruta: string }>;
        expect(coinc.map((c) => c.ruta)).toEqual(["memory/state.md", "memory/nota.md"]);
        expect(JSON.stringify(r.cuerpo)).not.toContain("SECRETO");
    });

    it("recortado es true cuando hay el tope de coincidencias", async () => {
        const salida = Array.from({ length: 60 }, () => "memory/state.md:1:línea").join("\n");
        const git = vi.fn(async () => salida);
        const r = await buscarEspacio("principal", "línea", { raizRepo: raiz, git });
        expect(r.cuerpo.recortado).toBe(true);
        expect((r.cuerpo.coincidencias as unknown[]).length).toBe(50);
    });

    it("la capa de producción no se busca: solo raíces repo y nota", async () => {
        const git = vi.fn(async () => "memory/diseno/reglas.md:1:reglas\n");
        const r = await buscarEspacio("audiovisual", "reglas", { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        const [args] = git.mock.calls[0] as unknown as [string[], string];
        expect(args).not.toContain("produccion-starseed");
        expect(r.cuerpo.nota).toBe("La capa de producción se busca desde la Biblioteca");
    });
});

describe("versionEspacio y compararEspacio", () => {
    const shaValido = "a".repeat(40);
    const contenidoOriginal = "línea 1\nlínea 2\nlínea 3\n";
    const contenidoModificado = "línea 1\nlínea 2 modificada\nlínea 3\n";

    it("versionEspacio valida sha y rechaza formato inválido sin llamar a git", async () => {
        const git = vi.fn();
        const deps = { raizRepo: raiz, git };
        for (const sha of ["abc;def", "abc def", "abc..def", "abc/def", ""]) {
            const r = await versionEspacio("principal", "memory/state.md", sha, deps);
            expect(r.status, `sha=${sha}`).toBe(400);
            expect(r.cuerpo.error).toBe("Versión no válida.");
        }
        expect(git).not.toHaveBeenCalled();
    });

    it("versionEspacio niega rutas prohibidas sin llamar a git", async () => {
        const git = vi.fn();
        const deps = { raizRepo: raiz, git };
        const r = await versionEspacio("principal", "memory/.env.local", shaValido, deps);
        expect(r.status).toBe(403);
        expect(git).not.toHaveBeenCalled();
    });

    it("versionEspacio en capa devuelve nota sin llamar a git", async () => {
        const git = vi.fn();
        const r = await versionEspacio("audiovisual", "produccion-starseed/algo.md", shaValido, { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        expect(r.cuerpo.ok).toBe(true);
        expect(r.cuerpo.ver).toBe("version");
        expect(r.cuerpo.nota).toBe("Esta capa no usa GitHub");
        expect(git).not.toHaveBeenCalled();
    });

    it("versionEspacio ejecuta git show <sha>:<ruta> y devuelve contenido", async () => {
        const git = vi.fn(async (args) => {
            expect(args).toEqual(["show", `${shaValido}:memory/state.md`]);
            return contenidoOriginal;
        });
        const r = await versionEspacio("principal", "memory/state.md", shaValido, { raizRepo: raiz, git });
        expect(r.status).toBe(200);
        expect(r.cuerpo.ok).toBe(true);
        expect(r.cuerpo.ver).toBe("version");
        expect(r.cuerpo.sha).toBe(shaValido);
        expect(r.cuerpo.texto).toBe(contenidoOriginal);
        expect(r.cuerpo.recortado).toBe(false);
    });

    it("versionEspacio recorta contenido largo y avisa", async () => {
        const largo = "x".repeat(TOPE_BYTES_ARCHIVO + 500);
        const git = vi.fn(async () => largo);
        const r = await versionEspacio("principal", "memory/state.md", shaValido, { raizRepo: raiz, git });
        expect(r.cuerpo.recortado).toBe(true);
        expect((r.cuerpo.texto as string).length).toBe(TOPE_BYTES_ARCHIVO);
    });

    it("versionEspacio devuelve 404 si git show falla (archivo no existe en ese commit)", async () => {
        const git = vi.fn(async () => { throw new Error("fatal: path not found"); });
        const r = await versionEspacio("principal", "memory/state.md", shaValido, { raizRepo: raiz, git });
        expect(r.status).toBe(404);
        expect(r.cuerpo.error).toBe("Esa versión no tiene este archivo.");
    });

    it("compararEspacio devuelve diff y conteo de cambios entre versión y actual", async () => {
        const git = vi.fn(async (args) => {
            if (args[0] === "show") return contenidoOriginal;
            throw new Error("inesperado");
        });
        const deps = { raizRepo: raiz, git };
        const r = await compararEspacio("principal", "memory/state.md", shaValido, deps);
        expect(r.status).toBe(200);
        expect(r.cuerpo.ok).toBe(true);
        expect(r.cuerpo.ver).toBe("comparar");
        expect(r.cuerpo.sha).toBe(shaValido);
        expect(r.cuerpo.lineas).toBeDefined();
        // El archivo real es "# Estado\nlínea 2\n", la versión mock es "línea 1\nlínea 2\nlínea 3\n"
        // Diff: quita "línea 1", "línea 3"; añade "# Estado"; igual "línea 2"
        expect(r.cuerpo.cambios).toMatchObject({ anadidas: 1, quitadas: 2, total: 3 });
        expect((r.cuerpo.lineas as Array<{ tipo: string }>).some((l) => l.tipo === "quita")).toBe(true);
        expect((r.cuerpo.lineas as Array<{ tipo: string }>).some((l) => l.tipo === "anade")).toBe(true);
    });

    it("compararEspacio propaga error si versionEspacio falla", async () => {
        const git = vi.fn(async () => { throw new Error("fatal"); });
        const deps = { raizRepo: raiz, git };
        const r = await compararEspacio("principal", "memory/state.md", shaValido, deps);
        expect(r.status).toBe(404);
        expect(r.cuerpo.error).toBe("Esa versión no tiene este archivo.");
    });

    it("compararEspacio propaga error si leerArchivoEspacio falla", async () => {
        const git = vi.fn(async (args) => {
            if (args[0] === "show") return contenidoOriginal;
            throw new Error("inesperado");
        });
        const deps = { raizRepo: raiz, git };
        const r = await compararEspacio("principal", "memory/no-existe.md", shaValido, deps);
        expect(r.status).toBe(404);
        expect(r.cuerpo.error).toBe("Ese archivo no existe.");
    });

    it("compararEspacio limita lineas a 2000", async () => {
        const muchasLineas = Array.from({ length: 2500 }, (_, i) => `línea ${i}`).join("\n");
        const git = vi.fn(async () => muchasLineas);
        const deps = { raizRepo: raiz, git };
        const r = await compararEspacio("principal", "memory/state.md", shaValido, deps);
        expect((r.cuerpo.lineas as unknown[]).length).toBe(2000);
    });
});
