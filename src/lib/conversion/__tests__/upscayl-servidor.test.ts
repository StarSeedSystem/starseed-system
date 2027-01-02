// @vitest-environment node
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { GET, POST } from "@/app/api/conversion/route";
import { elegirModeloAmpliar } from "@/lib/imagenes/modelos";
import { _limpiarCacheConversion, consultarDestinos, convertirBlob } from "../cliente";
import { conMejoras, destinosParaMenu, esMejora, nombreDeSalida } from "../formatos";
import { mejorarConUpscayl, MOTIVO_SIN_GPU, MOTIVO_SIN_UPSCAYL } from "../upscayl-servidor";

const png = new Uint8Array([1, 2, 3]);
const FILEE = { nombre: "JPG", ids: ["jpg"], destinos: ["pdf", "png"], conMotor: [] };
let dir = "";

/** Upscayl de mentira: un guion real que copia la entrada en la salida, con sus carpetas de verdad. */
beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "upscayl-falso-"));
    await fs.mkdir(path.join(dir, "bin"));
    await fs.mkdir(path.join(dir, "models"));
    await fs.writeFile(path.join(dir, "bin", "upscayl-bin"), '#!/bin/sh\ncp "$2" "$4"\n', { mode: 0o755 });
    for (const m of ["ultrasharp-4x", "upscayl-standard-4x", "digital-art-4x"]) await fs.writeFile(path.join(dir, "models", `${m}.param`), "");
    process.env.STARSEED_UPSCAYL_DIR = dir;
});
afterAll(() => { delete process.env.STARSEED_UPSCAYL_DIR; });

describe("«Más resolución» entre los destinos", () => {
    it("sale primero para una imagen y nunca para otra cosa", () => {
        expect(destinosParaMenu(conMejoras(FILEE, "foto.JPEG", false), "foto.JPEG").principales[0]).toBe("mejorar-4x");
        expect(conMejoras(FILEE, "nota.md", true)).toBe(FILEE);
        expect(conMejoras(null, "a.png", false)).toBeNull();
        expect(conMejoras(null, "a.png", true)?.destinos).toEqual(["mejorar-4x", "mejorar-arte-4x"]);
        expect(nombreDeSalida("Mi foto.jpg", "mejorar-4x")).toBe("Mi foto (4x).png");
        expect(esMejora("constructor")).toBe(false);
    });
    it("elige modelo según la imagen y nunca uno no comercial", () => {
        expect(elegirModeloAmpliar(["ultrasharp-4x", "upscayl-standard-4x"], "dibujo")).toBe("upscayl-standard-4x");
        expect(elegirModeloAmpliar(["ultrasharp-4x"], "foto")).toBeNull();
    });
});

describe("Upscayl en la neurona", () => {
    it("amplía con el programa instalado y borra su carpeta", async () => {
        let args: string[] = [];
        const r = await mejorarConUpscayl({ bytes: png, nombre: "../x/Foto.png", a: "mejorar-arte-4x" }, async (_b, a) => {
            args = a;
            await fs.writeFile(a[3], "grande");
            return { salida: "", fallo: false, tiempo: false };
        });
        expect(r).toMatchObject({ ok: true, nombre: "Foto (4x).png", tipo: "image/png" });
        expect(args).toEqual(expect.arrayContaining(["-n", "digital-art-4x", "-m", path.join(dir, "models")]));
        await expect(fs.access(path.dirname(args[1]))).rejects.toBeTruthy();
    });
    it("sin Upscayl o sin GPU es 503 (pasa a la malla); otro fallo, 422", async () => {
        const con = (salida: string) => mejorarConUpscayl({ bytes: png, nombre: "a.png", a: "mejorar-4x" }, async () => ({ salida, fallo: true, tiempo: false }));
        expect(await con("invalid gpu device")).toMatchObject({ status: 503, motivo: MOTIVO_SIN_GPU });
        expect(await con("decode image failed")).toMatchObject({ status: 422 });
        process.env.STARSEED_UPSCAYL_DIR = path.join(dir, "no-existe");
        expect(await con("")).toMatchObject({ status: 503, motivo: MOTIVO_SIN_UPSCAYL });
    });
    it("no acepta lo que no es una imagen", async () => {
        expect(await mejorarConUpscayl({ bytes: png, nombre: "a.pdf", a: "mejorar-4x" })).toMatchObject({ status: 400 });
    });
});

describe("de punta a punta", () => {
    const local = (async (u: string, init?: RequestInit) => {
        const req = new Request(new URL(u, "http://localhost:9002"), { ...init, headers: { host: "localhost:9002" } });
        return init?.method === "POST" ? POST(req) : GET(req);
    }) as typeof fetch;

    it("el cliente pide y la ruta amplía con el guion instalado", async () => {
        const c = await convertirBlob(new Blob([png]), "a.png", "mejorar-4x", { fetchImpl: local });
        expect(c).toMatchObject({ nombre: "a (4x).png", motor: "upscayl" });
        expect(c.blob.size).toBe(3);
    });
    it("una neurona sin ningún conversor la ofrece si otra de la red puede, y si no lo dice", async () => {
        const malla = { servidores: [{ url: "https://otra.ejemplo" }] };
        const nada = { filee: { instalado: false, version: null }, destinos: null };
        const f = (otra: unknown) => ((u: string) => Promise.resolve(Response.json(u.startsWith("https://otra") ? otra : nada))) as typeof fetch;
        _limpiarCacheConversion();
        const si = await consultarDestinos("a.png", f({ ...nada, destinos: conMejoras(null, "a.png", true) }), malla);
        expect(si).toMatchObject({ disponible: true, viaMalla: "https://otra.ejemplo" });
        expect(destinosParaMenu(si.destinos, "a.png").principales[0]).toBe("mejorar-4x");
        _limpiarCacheConversion();
        expect(await consultarDestinos("a.png", f(nada), malla)).toMatchObject({ disponible: false, motivo: "Filee no está instalado en esta neurona." });
        _limpiarCacheConversion();
    });
    it("si falta aquí lo hace otra neurona y, si no hay, se explica", async () => {
        process.env.STARSEED_UPSCAYL_DIR = path.join(dir, "no-existe");
        const malla = { servidores: [{ url: "https://otra.ejemplo" }] };
        const f = (ok: boolean) => ((u: string, i?: RequestInit) => u.startsWith("https://otra")
            ? Promise.resolve(new Response(ok ? "g" : "", { status: ok ? 200 : 503, headers: { "X-Conversion-Motor": "upscayl" } }))
            : local(u, i)) as typeof fetch;
        expect((await convertirBlob(new Blob([png]), "a.png", "mejorar-4x", { fetchImpl: f(true), malla })).motor).toBe("upscayl");
        await expect(convertirBlob(new Blob([png]), "a.png", "mejorar-4x", { fetchImpl: f(false), malla })).rejects.toThrow(/upscayl\.org.*Ninguna otra neurona/);
    });
});
