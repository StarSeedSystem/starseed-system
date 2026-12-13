import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { guardarCorreccion, leerColaDeLineas, leerCorrecciones, leerMemoriasCanal, leerMensajesDeCola, rutaPrioridades } from "../memorias-canal-servidor";

let raiz = "";
let fuera = "";
const AHORA = Date.parse("2026-12-13T00:00:00Z");
const escribir = (rel: string, txt: string) => {
    mkdirSync(path.dirname(path.join(raiz, rel)), { recursive: true });
    writeFileSync(path.join(raiz, rel), txt);
};

beforeAll(() => {
    raiz = mkdtempSync(path.join(tmpdir(), "mem-canal-"));
    fuera = mkdtempSync(path.join(tmpdir(), "mem-fuera-"));
    escribir("metagenesis.md", "# T\n## Nombre · regla permanente (x)\ntexto regla permanente\n### Otra · REGLA PERMANENTE\n");
    escribir("scripts/puente/directores.json", JSON.stringify([
        { nombre: "Director de diseño", guion: "scripts/puente/director-diseno.py", servicio: "com.starseed.diseno" },
        { nombre: "Vigilante", guion: "v.py" },
    ]));
    escribir(".claude/agents/guionista.md", "---\nname: guionista\ndescription: Escribe guiones\n---\nCuerpo del guionista");
    escribir("memory/diseno/identidad.md", "---\nprioridad: 2\n---\n# Identidad\nLa identidad de StarSeed. api_key: sk12345678901234567890");
    escribir("memory/produccion/notas.md", "# Notas de producción\nalgo");
    escribir("memory/produccion/.env.local", "SECRETO=1");
    escribir("memory/produccion/clave.pem", "x");
    escribir("architecture/diseno-referencias/ref.md", "# Referencia\nx");
    escribir("architecture/otro-canal.md", "# No es de audiovisual");
    writeFileSync(path.join(fuera, "secreto.md"), "# secreto fuera");
    symlinkSync(path.join(fuera, "secreto.md"), path.join(raiz, "memory/diseno/enlace.md"));
    const hilo = Array.from({ length: 3 }, (_, i) => JSON.stringify({ id: `m${i}`, t: AHORA - i * 1000, de: "Director de diseño", tipo: "informe", texto: `Informe ${i}` })).join("\n");
    escribir("starseed_memory_root/mando/director/audiovisual.jsonl", `${hilo}\n{roto\n`);
});
afterAll(() => {
    rmSync(raiz, { recursive: true, force: true });
    rmSync(fuera, { recursive: true, force: true });
});

describe("leerColaDeLineas", () => {
    it("no lee el archivo entero: solo la cola", () => {
        const dir = mkdtempSync(path.join(tmpdir(), "cola-"));
        const f = path.join(dir, "grande.jsonl");
        const linea = (i: number) => JSON.stringify({ id: `m${i}`, tipo: "informe", texto: "x".repeat(200) });
        writeFileSync(f, Array.from({ length: 30000 }, (_, i) => linea(i)).join("\n") + "\n");
        expect(statSync(f).size).toBeGreaterThan(6_000_000);
        const t0 = Date.now();
        const l = leerColaDeLineas(f, 64 * 1024);
        expect(Date.now() - t0).toBeLessThan(500);
        expect(l.length).toBeLessThan(400);
        expect(JSON.parse(l[l.length - 1]).id).toBe("m29999");
        expect(l.every((x) => x.startsWith("{"))).toBe(true);
        expect(leerMensajesDeCola(f, 64 * 1024).some((m) => m.id === "m0")).toBe(false);
        rmSync(dir, { recursive: true, force: true });
    });
    it("archivo ausente → vacío", () => expect(leerColaDeLineas(path.join(raiz, "no.jsonl"))).toEqual([]));
});

describe("leerMemoriasCanal", () => {
    it("audiovisual: integrantes reales, niveles y orígenes", async () => {
        const r = await leerMemoriasCanal("audiovisual", { raizRepo: raiz, ahora: () => AHORA, catalogo: async () => [] });
        expect(r.integrantes.map((i) => i.nombre).sort()).toEqual(["Director de diseño", "guionista"]);
        expect(r.niveles.map((n) => n.nivel)).toEqual([1, 2, 3, 4, 5]);
        const todos = r.niveles.flatMap((n) => n.elementos);
        const reglas = r.niveles[0].elementos.filter((e) => e.origen === "regla");
        expect(reglas.map((e) => e.linea).sort()).toEqual([2, 4]);
        expect(reglas[0].ruta).toBe("metagenesis.md");
        // marca prioridad: 2 en la cabecera
        expect(r.niveles[1].elementos.map((e) => e.ruta)).toContain("memory/diseno/identidad.md");
        expect(r.niveles[1].elementos.map((e) => e.ruta)).toContain("architecture/diseno-referencias/ref.md");
        expect(r.niveles[2].elementos.map((e) => e.ruta)).toContain("memory/produccion/notas.md");
        const agente = todos.find((e) => e.ruta === ".claude/agents/guionista.md");
        expect(agente?.de?.nombre).toBe("guionista");
        expect(r.niveles[3].elementos).toHaveLength(3);
        expect(r.niveles[3].elementos[0].de?.nombre).toBe("Director de diseño");
        expect(r.niveles[3].elementos.every((e) => e.origen === "recuerdo" && e.porque.length > 0)).toBe(true);
    });
    it("rutas prohibidas, enlaces fuera y secretos no salen", async () => {
        const r = await leerMemoriasCanal("audiovisual", { raizRepo: raiz, ahora: () => AHORA, catalogo: async () => [] });
        const texto = JSON.stringify(r);
        expect(texto).not.toContain(".env.local");
        expect(texto).not.toContain("clave.pem");
        expect(texto).not.toContain("enlace.md");
        expect(texto).not.toContain("secreto fuera");
        expect(texto).not.toContain("otro-canal");
        expect(texto).not.toContain("sk12345678901234567890");
    });
    it("tope de 60 por nivel y catálogo reutilizado sin repetir rutas", async () => {
        for (let i = 0; i < 70; i++) escribir(`memory/produccion/n${i}.md`, `# Nota ${i}`);
        const r = await leerMemoriasCanal("audiovisual", {
            raizRepo: raiz, ahora: () => AHORA,
            catalogo: async () => [
                { ruta: "memory/produccion/notas.md", titulo: "dup", tamano: 1, actualizado: new Date(AHORA).toISOString(), resumen: "", vinculos: [], etiquetas: [], capa: "proyecto" },
                { ruta: "starseed_memory_root/relevo/diseno.md", titulo: "Relevo de diseño", tamano: 1, actualizado: new Date(AHORA).toISOString(), resumen: "r", vinculos: [], etiquetas: [], capa: "relevo" },
                { ruta: "starseed_memory_root/relevo/otra-cosa.md", titulo: "Otra", tamano: 1, actualizado: new Date(AHORA).toISOString(), resumen: "r", vinculos: [], etiquetas: [], capa: "relevo" },
            ],
        });
        expect(r.niveles.every((n) => n.elementos.length <= 60)).toBe(true);
        expect(r.niveles[2].elementos).toHaveLength(60);
        const cat = r.niveles.flatMap((n) => n.elementos).filter((e) => e.origen === "catalogo");
        expect(cat.map((e) => e.titulo)).toEqual(["Relevo de diseño"]);
        expect(cat[0].enRepo).toBe(false);
    });
    it("un catálogo que falla no tumba lo demás", async () => {
        const r = await leerMemoriasCanal("principal", { raizRepo: raiz, ahora: () => AHORA, catalogo: async () => { throw new Error("x"); } });
        expect(r.niveles[0].elementos.length).toBeGreaterThan(0);
    });
});

describe("correcciones del dueño", () => {
    it("guarda atómico, manda sobre el cálculo y se quita con null", async () => {
        const mem = path.join(raiz, "starseed_memory_root");
        const id = "contrato:architecture/diseno-referencias/ref.md";
        expect(await guardarCorreccion(mem, "audiovisual", id, 5)).toMatchObject({ ok: true, correcciones: 1 });
        expect(JSON.parse(readFileSync(rutaPrioridades(mem), "utf8")).audiovisual[id]).toBe(5);
        expect(readdirSync(path.dirname(rutaPrioridades(mem))).filter((f) => f.endsWith(".tmp"))).toEqual([]);
        const r = await leerMemoriasCanal("audiovisual", { raizRepo: raiz, ahora: () => AHORA, catalogo: async () => [] });
        expect(r.niveles[4].elementos.find((e) => e.id === id)).toMatchObject({ fijada: true });
        // otro canal no se ve afectado
        expect((await leerCorrecciones(mem)).contactos).toBeUndefined();
        await guardarCorreccion(mem, "audiovisual", id, null);
        expect((await leerCorrecciones(mem)).audiovisual).toEqual({});
        const r2 = await leerMemoriasCanal("audiovisual", { raizRepo: raiz, ahora: () => AHORA, catalogo: async () => [] });
        expect(r2.niveles[1].elementos.find((e) => e.id === id)?.fijada).toBeUndefined();
    });
    it("escrituras simultáneas no se pisan", async () => {
        const mem = path.join(raiz, "starseed_memory_root");
        await Promise.all(Array.from({ length: 10 }, (_, i) => guardarCorreccion(mem, "general", `trabajo:memory/p${i}.md`, 3)));
        expect(Object.keys((await leerCorrecciones(mem)).general ?? {})).toHaveLength(10);
    });
});
