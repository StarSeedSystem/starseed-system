// @vitest-environment node
<<<<<<< HEAD
/**
 * SUP0511Cb (05-11): `leerColasCompletas` leía e interpretaba TODAS las `cola-*.json` en cada
 * llamada (~23 MB por llamada en el montón de Genesis). Ahora guarda cada cola interpretada con
 * su `mtimeMs` y `size` y solo relee lo que cambió. Las colas de la prueba van en el `olas/` del
 * STARSEED_ROOT temporal de vitest.config.ts y solo se miran las suyas (`prueba-1105-*`).
 */
import { mkdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", async (orig) => {
    const real = await orig<typeof import("node:fs/promises")>();
    return { ...real, readFile: vi.fn(real.readFile) };
});
vi.mock("@/lib/mando/bus-remoto", async (orig) => ({
    ...(await orig<typeof import("@/lib/mando/bus-remoto")>()),
    filasRecientes: vi.fn(async () => []),
}));

import { readFile } from "node:fs/promises";
import { leerColasCompletas, type ColaCompleta } from "@/lib/mando/colas";
import { raizDelProyecto } from "@/lib/mando/raiz";

const olas = () => path.join(raizDelProyecto(), "starseed_memory_root", "olas");
const creadas = new Set<string>();

function escribirCola(n: number, contenido: unknown, mtime?: Date): string {
    const ruta = path.join(olas(), `cola-prueba-1105-${n}.json`);
    writeFileSync(ruta, typeof contenido === "string" ? contenido : JSON.stringify({ tareas: contenido }));
    if (mtime) utimesSync(ruta, mtime, mtime);
    creadas.add(ruta);
    return ruta;
}
const tarea = (id: string) => ({ id, titulo: `t ${id}`, prompt: "p", archivos: ["src/a.ts"], depende: [] as string[] });
const mias = (colas: ColaCompleta[]) => colas.filter((c) => c.nombre.startsWith("prueba-1105-"));
const una = async (n: number) => mias(await leerColasCompletas()).find((c) => c.nombre === `prueba-1105-${n}`);
const lecturasDe = (ruta: string) => vi.mocked(readFile).mock.calls.filter((c) => String(c[0]) === ruta).length;

beforeEach(() => {
    mkdirSync(olas(), { recursive: true });
    vi.mocked(readFile).mockClear();
});
afterEach(() => {
    for (const r of creadas) rmSync(r, { force: true });
    creadas.clear();
});

describe("leerColasCompletas · caché por mtime y size", () => {
    it("(a) dos llamadas seguidas sin cambios: la segunda no vuelve a leer esas colas", async () => {
        const r1 = escribirCola(1, [tarea("A1")]);
        const r2 = escribirCola(2, [tarea("B1"), tarea("B2")]);
        const primera = mias(await leerColasCompletas());
        expect(primera.map((c) => c.nombre).sort()).toEqual(["prueba-1105-1", "prueba-1105-2"]);
        expect(lecturasDe(r1)).toBe(1);
        expect(lecturasDe(r2)).toBe(1);
        vi.mocked(readFile).mockClear();
        const segunda = mias(await leerColasCompletas());
        expect(lecturasDe(r1)).toBe(0);
        expect(lecturasDe(r2)).toBe(0);
        expect(segunda).toEqual(primera);
    });

    it("(b) una cola reescrita (otra hora) se relee y devuelve lo nuevo, también con el mismo tamaño", async () => {
        const ruta = escribirCola(3, [tarea("C1")], new Date("2026-11-05T10:00:00Z"));
        expect((await una(3))?.tareas.map((t) => t.id)).toEqual(["C1"]);
        escribirCola(3, [tarea("C9")], new Date("2026-11-05T11:00:00Z"));
        vi.mocked(readFile).mockClear();
        const c = await una(3);
        expect(lecturasDe(ruta)).toBe(1);
        expect(c?.tareas.map((t) => t.id)).toEqual(["C9"]);
        expect(c?.modificada).toBe("2026-11-05T11:00:00.000Z");
        escribirCola(3, [tarea("C9"), tarea("C10")], new Date("2026-11-05T12:00:00Z"));
        expect((await una(3))?.tareas.map((t) => t.id)).toEqual(["C9", "C10"]);
    });

    it("(c) mutar lo devuelto no cambia lo que devuelve la siguiente llamada", async () => {
        escribirCola(4, [tarea("D1")]);
        const primera = await una(4);
        expect(primera).toBeDefined();
        primera!.tareas.push({ ...primera!.tareas[0], id: "INTRUSA" });
        primera!.tareas[0].archivos.push("src/intrusa.ts");
        primera!.tareas[0].depende.push("OTRA");
        primera!.nombre = "cambiada";
        const otra = await una(4);
        expect(otra?.tareas.map((t) => t.id)).toEqual(["D1"]);
        expect(otra?.tareas[0].archivos).toEqual(["src/a.ts"]);
        expect(otra?.tareas[0].depende).toEqual([]);
    });

    it("(d) una cola quitada del directorio desaparece del resultado", async () => {
        const ruta = escribirCola(5, [tarea("E1")]);
        expect(await una(5)).toBeDefined();
        rmSync(ruta);
        expect(await una(5)).toBeUndefined();
    });

    it("(e) una cola ilegible se salta y no se guarda: al arreglarla aparece", async () => {
        const ruta = escribirCola(6, "{ esto no es json", new Date("2026-11-05T10:00:00Z"));
        expect(await una(6)).toBeUndefined();
        vi.mocked(readFile).mockClear();
        expect(await una(6)).toBeUndefined();
        expect(lecturasDe(ruta)).toBe(1);
        escribirCola(6, [tarea("F1")], new Date("2026-11-05T10:05:00Z"));
        expect((await una(6))?.tareas.map((t) => t.id)).toEqual(["F1"]);
    });
});
=======
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, readdir, unlink, utimes, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import { leerColasCompletas } from "@/lib/mando/colas";
import { raizDelProyecto } from "@/lib/mando/raiz";

const RAIZ = raizDelProyecto();
const OLAS = path.join(RAIZ, "starseed_memory_root", "olas");

function colaValida(n: number) {
    return [
        { id: `T${n}A`, ola: "Ola 1105", titulo: `Tarea ${n}A`, prompt: "prompt suficientemente largo para validar", archivos: ["a.ts"], depende: [] },
        { id: `T${n}B`, ola: "Ola 1105", titulo: `Tarea ${n}B`, prompt: "prompt suficientemente largo para validar", archivos: ["b.ts"], depende: [`T${n}A`] },
    ];
}

async function escribirCola(nombre: string, tareas: unknown[]) {
    await mkdir(OLAS, { recursive: true });
    await writeFile(path.join(OLAS, `cola-${nombre}.json`), JSON.stringify(tareas, null, 2) + "\n", "utf-8");
}

async function limpiarColasPrueba() {
    try {
        const entradas = await readdir(OLAS);
        for (const e of entradas) {
            if (e.startsWith("cola-prueba-1105-") && e.endsWith(".json")) {
                await unlink(path.join(OLAS, e));
            }
        }
    } catch {}
}

async function borrarCola(nombre: string) {
    await unlink(path.join(OLAS, `cola-${nombre}.json`)).catch(() => {});
}

async function cambiarMtime(nombre: string) {
    const ahora = Date.now();
    await utimes(path.join(OLAS, `cola-${nombre}.json`), ahora / 1000, (ahora + 1000) / 1000);
}

describe("leerColasCompletas · caché por mtime+size (SUP0511C)", () => {
    beforeEach(async () => {
        await limpiarColasPrueba();
    });

    afterEach(async () => {
        await limpiarColasPrueba();
    });

    it("(a) dos llamadas seguidas sin cambios: en la segunda no se vuelve a leer el archivo (mtime inalterado)", async () => {
        const nombre = `prueba-1105-a-${Date.now()}`;
        await escribirCola(nombre, colaValida(1));

        // Primera llamada
        const r1 = await leerColasCompletas();
        const c1 = r1.find((c) => c.nombre === nombre);
        expect(c1).toBeDefined();
        expect(c1?.tareas).toHaveLength(2);

        // Capturar mtime antes de la segunda llamada
        const ruta = path.join(OLAS, `cola-${nombre}.json`);
        const infoAntes = await stat(ruta);

        // Segunda llamada
        const r2 = await leerColasCompletas();
        const c2 = r2.find((c) => c.nombre === nombre);
        expect(c2).toBeDefined();
        expect(c2?.tareas).toHaveLength(2);

        // Verificar que el mtime no cambió (archivo no se releyó)
        const infoDespues = await stat(ruta);
        expect(infoDespues.mtimeMs).toBe(infoAntes.mtimeMs);
    });

    it("(b) tras reescribir una cola con otro contenido (y utimes a otra hora), la siguiente llamada la relee y devuelve lo nuevo", async () => {
        const nombre = `prueba-1105-b-${Date.now()}`;
        await escribirCola(nombre, colaValida(1));

        // Primera lectura
        const r1 = await leerColasCompletas();
        const c1 = r1.find((c) => c.nombre === nombre);
        expect(c1?.tareas[0].id).toBe("T1A");

        // Reescribir con contenido diferente y cambiar mtime
        const nuevasTareas = [
            { id: "NUEVA1", ola: "Ola 1105", titulo: "Nueva tarea", prompt: "prompt suficientemente largo para validar", archivos: ["x.ts"], depende: [] },
        ];
        await writeFile(path.join(OLAS, `cola-${nombre}.json`), JSON.stringify(nuevasTareas, null, 2) + "\n", "utf-8");
        await cambiarMtime(nombre);

        // Segunda lectura debe traer lo nuevo
        const r2 = await leerColasCompletas();
        const c2 = r2.find((c) => c.nombre === nombre);
        expect(c2).toBeDefined();
        expect(c2?.tareas[0].id).toBe("NUEVA1");
    });

    it("(c) mutar lo devuelto (colas[i].tareas.push, tareas[0].archivos.push) no cambia lo que devuelve la siguiente llamada", async () => {
        const nombre = `prueba-1105-c-${Date.now()}`;
        await escribirCola(nombre, colaValida(1));

        // Primera lectura
        const r1 = await leerColasCompletas();
        const c1 = r1.find((c) => c.nombre === nombre);
        expect(c1).toBeDefined();

        // Mutar lo devuelto
        c1!.tareas.push({ id: "INYECTADA", ola: "Ola 1105", titulo: "Inyectada", prompt: "prompt largo", archivos: [], depende: [] });
        c1!.tareas[0].archivos.push("inyectado.ts");

        // Segunda lectura debe devolver lo original (sin mutaciones)
        const r2 = await leerColasCompletas();
        const c2 = r2.find((c) => c.nombre === nombre);
        expect(c2).toBeDefined();
        expect(c2?.tareas).toHaveLength(2); // original era 2, no 3
        expect(c2?.tareas[0].archivos).toEqual(["a.ts"]); // original, sin "inyectado.ts"
        expect(c2?.tareas.map((t) => t.id)).toEqual(["T1A", "T1B"]);
    });

    it("(d) una cola quitada del directorio desaparece del resultado", async () => {
        const nombre = `prueba-1105-d-${Date.now()}`;
        await escribirCola(nombre, colaValida(1));

        // Primera lectura: la cola existe
        const r1 = await leerColasCompletas();
        const c1 = r1.find((c) => c.nombre === nombre);
        expect(c1).toBeDefined();

        // Borrar el archivo
        await borrarCola(nombre);

        // Segunda lectura: la cola ya no debe aparecer
        const r2 = await leerColasCompletas();
        const c2 = r2.find((c) => c.nombre === nombre);
        expect(c2).toBeUndefined();
    });
});
>>>>>>> 86a8f5c71 (salvavidas · SUP0511C: trabajo del agente antes de las puertas (tsc / vitest))
