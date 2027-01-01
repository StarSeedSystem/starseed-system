import { mkdtemp, mkdir, readFile, readdir, rm, stat, truncate, utimes, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
// Es una herramienta de Node sin tipos propios.
import { abrirCapa, cifrarCapa, comprobarCapa } from "../../../../scripts/cifrar-capa.mjs";

const FRASE = "una frase larga de prueba";
const RAPIDO = { vueltas: 100_000 };
let raiz = "";
const en = (...p: string[]) => path.join(raiz, ...p);

beforeEach(async () => {
  raiz = await mkdtemp(path.join(os.tmpdir(), "capa-"));
  await mkdir(en("capa", "sub"), { recursive: true });
  await writeFile(en("capa", "a.txt"), "hola capa");
  await writeFile(en("capa", "vacio"), "");
  await writeFile(en("capa", "sub", "grande.bin"), Buffer.alloc(2 * 1024 * 1024 + 7, 3));
  await writeFile(en("capa", "sub", "justo.bin"), Buffer.alloc(1024 * 1024, 4));
});
afterEach(() => rm(raiz, { recursive: true, force: true }));

describe("cifrar una capa en disco", () => {
  it("cifra, comprueba y abre igual byte a byte, sin tocar los originales", async () => {
    const r = await cifrarCapa(en("capa"), en("cifrada"), FRASE, RAPIDO);
    expect(r).toMatchObject({ hechos: 4, fallos: [], saltados: [] });
    expect((await readFile(en("cifrada", "a.txt.cifrado"))).includes("hola capa")).toBe(false);
    expect(await comprobarCapa(en("cifrada"), r.codigo!)).toEqual({ hechos: 4, fallos: [] });
    expect((await abrirCapa(en("cifrada"), en("abierta"), FRASE)).fallos).toEqual([]);
    for (const f of ["a.txt", "vacio", "sub/grande.bin", "sub/justo.bin"]) {
      expect((await readFile(en("abierta", f))).equals(await readFile(en("capa", f)))).toBe(true);
    }
    expect((await readdir(en("capa"))).sort()).toEqual(["a.txt", "sub", "vacio"]);
  });

  it("la segunda vez solo cifra lo que cambió, y dice lo que ya no está", async () => {
    await cifrarCapa(en("capa"), en("cifrada"), FRASE, RAPIDO);
    await writeFile(en("capa", "a.txt"), "otra cosa distinta");
    await rm(en("capa", "vacio"));
    const r = await cifrarCapa(en("capa"), en("cifrada"), FRASE);
    expect(r).toMatchObject({ hechos: 1, iguales: 2, codigo: null, sobran: ["vacio.cifrado"] });
    await expect(cifrarCapa(en("capa"), en("cifrada"), "otra frase bien larga")).rejects.toThrow(/contraseña/);
  });

  it("un archivo guardado justo antes de cambiar de segundo tampoco se cifra otra vez", async () => {
    for (const f of ["a.txt", "vacio", "sub/grande.bin", "sub/justo.bin"]) await utimes(en("capa", f), 1_800_000_000.9997, 1_800_000_000.9997);
    await cifrarCapa(en("capa"), en("cifrada"), FRASE, RAPIDO);
    expect(await cifrarCapa(en("capa"), en("cifrada"), FRASE)).toMatchObject({ hechos: 0, iguales: 4 });
    await abrirCapa(en("cifrada"), en("abierta"), FRASE);
    expect(Math.trunc((await stat(en("abierta", "a.txt"))).mtimeMs / 1000)).toBe(1_800_000_000);
  });

  it("nota archivos cortados y se niega a mezclar carpetas", async () => {
    await cifrarCapa(en("capa"), en("cifrada"), FRASE, RAPIDO);
    const g = en("cifrada", "sub", "grande.bin.cifrado");
    await truncate(g, (await stat(g)).size - 23);
    expect((await comprobarCapa(en("cifrada"), FRASE)).fallos).toHaveLength(1);
    await expect(cifrarCapa(en("capa"), en("capa", "sub", "x"), FRASE, RAPIDO)).rejects.toThrow(/dentro/);
    await expect(cifrarCapa(en("capa"), en("abierta"), "corta", RAPIDO)).rejects.toThrow();
  });

  it("la primera vez sin terminal se niega: el código se perdería", () => {
    let salida = "";
    try {
      execFileSync(process.execPath, ["scripts/cifrar-capa.mjs", "cifrar", en("capa"), en("c2"), "--variable", "FRASE_CAPA"], { env: { ...process.env, FRASE_CAPA: FRASE }, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      salida = String((e as { stderr: Buffer }).stderr);
    }
    expect(salida).toMatch(/código de recuperación/);
  });
});
