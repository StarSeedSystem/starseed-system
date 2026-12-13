import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
    PROFUNDIDAD_ARBOL,
    TOPE_HIJOS_ARBOL,
    TOPE_NODOS_ARBOL,
    arbolEspacio,
    type CapaLectura,
    type RaizArbolServidor,
} from "../espacio-canal-servidor";

let raiz = "";
let fuera = "";

beforeAll(() => {
    raiz = mkdtempSync(path.join(tmpdir(), "canal-arbol-"));
    fuera = mkdtempSync(path.join(tmpdir(), "canal-arbol-fuera-"));
    mkdirSync(path.join(raiz, "memory/a/b/c/d"), { recursive: true });
    mkdirSync(path.join(raiz, "memory/.git"), { recursive: true });
    mkdirSync(path.join(raiz, "memory/claves"), { recursive: true });
    mkdirSync(path.join(raiz, "memory/muchos"), { recursive: true });
    mkdirSync(path.join(raiz, "architecture"), { recursive: true });
    writeFileSync(path.join(raiz, "memory/state.md"), "x");
    writeFileSync(path.join(raiz, "memory/a/uno.md"), "x");
    writeFileSync(path.join(raiz, "memory/a/b/dos.ts"), "x");
    writeFileSync(path.join(raiz, "memory/a/b/c/tres.png"), "x");
    writeFileSync(path.join(raiz, "memory/a/b/c/d/cuatro.md"), "x");
    writeFileSync(path.join(raiz, "memory/.env.local"), "SECRETO=1");
    writeFileSync(path.join(raiz, "memory/clave.pem"), "x");
    writeFileSync(path.join(raiz, "memory/.git/config"), "x");
    writeFileSync(path.join(raiz, "memory/claves/oculto.md"), "x");
    writeFileSync(path.join(fuera, "secreto.md"), "no");
    mkdirSync(path.join(fuera, "dentro"));
    writeFileSync(path.join(fuera, "dentro/otro.md"), "no");
    symlinkSync(path.join(fuera, "secreto.md"), path.join(raiz, "memory/enlace.md"));
    symlinkSync(fuera, path.join(raiz, "memory/carpeta-fuera"));
    for (let i = 0; i < TOPE_HIJOS_ARBOL + 15; i++) writeFileSync(path.join(raiz, "memory/muchos", `f${String(i).padStart(3, "0")}.txt`), "");
    for (let g = 0; g < 9; g++) {
        mkdirSync(path.join(raiz, "architecture", `g${g}`));
        for (let i = 0; i < 50; i++) writeFileSync(path.join(raiz, "architecture", `g${g}`, `f${i}.md`), "");
    }
});

afterAll(() => {
    rmSync(raiz, { recursive: true, force: true });
    rmSync(fuera, { recursive: true, force: true });
});

const deps = () => ({ raizRepo: raiz, git: vi.fn(async () => "") });
const raicesDe = (c: Record<string, unknown>) => c.raices as RaizArbolServidor[];
const memoria = (c: Record<string, unknown>) => raicesDe(c).find((r) => r.id === "memorias")!;

describe("arbolEspacio", () => {
    it("baja hasta la profundidad pedida (3 por defecto) y marca las carpetas sin leer", async () => {
        const r = await arbolEspacio("principal", { raizId: "memorias" }, deps());
        expect(r.status).toBe(200);
        expect(r.cuerpo.profundidad).toBe(PROFUNDIDAD_ARBOL);
        const rutas = memoria(r.cuerpo).nodos.map((n) => n.ruta);
        expect(rutas).toContain("memory/a/b");
        expect(rutas).toContain("memory/a/b/dos.ts");
        expect(rutas).not.toContain("memory/a/b/c/tres.png");
        const c = memoria(r.cuerpo).nodos.find((n) => n.ruta === "memory/a/b/c")!;
        expect(c).toMatchObject({ esCarpeta: true, tipo: "carpeta", cargada: false });
        const b = memoria(r.cuerpo).nodos.find((n) => n.ruta === "memory/a/b")!;
        expect(b.cargada).toBe(true);
    });

    it("respeta profundidad 1 y 4, y recorta lo que se pase de 4", async () => {
        const uno = await arbolEspacio("principal", { raizId: "memorias", profundidad: 1 }, deps());
        expect(memoria(uno.cuerpo).nodos.every((n) => n.ruta.split("/").length === 2)).toBe(true);
        const cuatro = await arbolEspacio("principal", { raizId: "memorias", profundidad: 4 }, deps());
        expect(memoria(cuatro.cuerpo).nodos.map((n) => n.ruta)).toContain("memory/a/b/c/tres.png");
        const enorme = await arbolEspacio("principal", { raizId: "memorias", profundidad: 99 }, deps());
        expect(enorme.cuerpo.profundidad).toBe(4);
        expect(memoria(enorme.cuerpo).nodos.map((n) => n.ruta)).not.toContain("memory/a/b/c/d/cuatro.md");
    });

    it("da a cada archivo su tipo y a cada carpeta «carpeta»", async () => {
        const r = await arbolEspacio("principal", { raizId: "memorias", profundidad: 4 }, deps());
        const n = memoria(r.cuerpo).nodos;
        expect(n.find((x) => x.ruta === "memory/a/b/dos.ts")?.tipo).toBe("codigo");
        expect(n.find((x) => x.ruta === "memory/a/b/c/tres.png")?.tipo).toBe("imagen");
        expect(n.find((x) => x.ruta === "memory/a/b")?.tipo).toBe("carpeta");
        expect(n.find((x) => x.ruta === "memory/state.md")).toMatchObject({ raizId: "memorias", nombre: "state.md", esCarpeta: false });
    });

    it("nunca muestra nombres prohibidos ni enlaces que salen del repo", async () => {
        const r = await arbolEspacio("principal", { raizId: "memorias", profundidad: 4 }, deps());
        const rutas = memoria(r.cuerpo).nodos.map((n) => n.ruta).join("\n");
        for (const malo of [".env", ".pem", ".git", "claves", "oculto", "enlace.md", "carpeta-fuera", "secreto", "otro.md"]) {
            expect(rutas).not.toContain(malo);
        }
    });

    it("recorta a 60 hijos por carpeta y dice cuántos faltan", async () => {
        const r = await arbolEspacio("principal", { raizId: "memorias", profundidad: 2 }, deps());
        const hijos = memoria(r.cuerpo).nodos.filter((n) => n.ruta.startsWith("memory/muchos/"));
        expect(hijos).toHaveLength(TOPE_HIJOS_ARBOL);
        expect(r.cuerpo.recortado).toBe(true);
        expect((r.cuerpo.faltan as Record<string, number>)["memory/muchos"]).toBe(15);
    });

    it("no pasa de 400 nodos en total y lo avisa", async () => {
        const r = await arbolEspacio("principal", {}, deps());
        const total = raicesDe(r.cuerpo).reduce((s, x) => s + x.nodos.length, 0);
        expect(total).toBeLessThanOrEqual(TOPE_NODOS_ARBOL);
        expect(r.cuerpo.total).toBe(total);
        expect(r.cuerpo.recortado).toBe(true);
        expect(Object.keys(r.cuerpo.faltan as object).length).toBeGreaterThan(0);
    });

    it("una raíz que no existe en esta copia da su motivo y no rompe las demás", async () => {
        const r = await arbolEspacio("principal", {}, deps());
        const agentes = raicesDe(r.cuerpo).find((x) => x.id === "agentes")!;
        expect(agentes.error).toBeTruthy();
        expect(memoria(r.cuerpo).nodos.length).toBeGreaterThan(0);
    });

    it("rechaza canal y raíz desconocidos", async () => {
        expect((await arbolEspacio("nada", {}, deps())).status).toBe(400);
        expect((await arbolEspacio("principal", { raizId: "no-existe" }, deps())).status).toBe(400);
    });

    it("la capa de producción baja como mucho dos niveles y pasa por la misma lectura que la lista", async () => {
        const listar = vi.fn(async (ruta: string) => ({
            items: ruta === ""
                ? [{ nombre: "01-guion", tipo: "folder" as const, ruta: "01-guion" }, { nombre: ".env", tipo: "file" as const, ruta: ".env" }]
                : ruta === "01-guion"
                ? [{ nombre: "v1", tipo: "folder" as const, ruta: "01-guion/v1" }, { nombre: "g.md", tipo: "file" as const, ruta: "01-guion/g.md" }]
                : [{ nombre: "x.mp4", tipo: "file" as const, ruta: "01-guion/v1/x.mp4" }],
        }));
        const capa: CapaLectura = { listar, leer: vi.fn() };
        const r = await arbolEspacio("audiovisual", { raizId: "entregas", profundidad: 4 }, { ...deps(), capa });
        const rutas = raicesDe(r.cuerpo)[0].nodos.map((n) => n.ruta);
        expect(rutas).toEqual(expect.arrayContaining(["produccion-starseed/01-guion", "produccion-starseed/01-guion/g.md", "produccion-starseed/01-guion/v1"]));
        expect(rutas.join()).not.toContain(".env");
        expect(rutas.join()).not.toContain("x.mp4");
        expect(listar).toHaveBeenCalledTimes(2);
    });
});
