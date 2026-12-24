// @vitest-environment node
/** USB StarSeed Viva (USV1223B): qué se sirve, desde dónde y qué no sale nunca. */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { anotarApertura, buscar, rangoDe, servirArchivo, verCarpeta, verEstado, type Entorno } from "../servidor";
import { SECRETOS, esSecreto, rutaLimpia } from "../tipos";

let raiz = "";
let conectada = true;
let e: Entorno;
const poner = (ruta: string, texto: string) => {
    mkdirSync(path.dirname(path.join(raiz, ruta)), { recursive: true });
    writeFileSync(path.join(raiz, ruta), texto);
};

beforeEach(() => {
    raiz = mkdtempSync(path.join(os.tmpdir(), "usb-"));
    conectada = true;
    e = {
        casa: path.join(raiz, "casa"), local: path.join(raiz, "local"), config: path.join(raiz, "repo/config/usb-viva.json"),
        montaje: async (v) => (conectada ? path.join(raiz, v) : null),
    };
    poner("viva/4-Otros/notas.md", "hola mundo");
    poner("viva/4-Otros/.env", "x");
    poner("viva/4-Otros/.oculto", "x");
    poner("viva/6-Boveda-cifrada/claves.gpg", "x");
    poner("viva/.starseed/almacen.json", "{}");
    poner("kit/LEEME.txt", "kit");
    poner("casa/Documents/notas/notas.md", "desde la mac");
    poner("repo/config/usb-viva.json", JSON.stringify({
        cerebro: { carpetas: [{ ruta: "4-Otros", que: "Otros", tambien_en: ["GitHub"] }] },
        carpetas: [{ origen: "~/Documents/notas", destino: "4-Otros" }, { origen: "otro-equipo:x", destino: "8-Archivo" }], modelos: [{ archivo: "a.gguf" }],
    }));
    poner("local/indice.json", JSON.stringify({ t: 100, carpetas: {
        viva: { d: ["4-Otros", "8-Archivo"], f: [] }, "viva/4-Otros": { d: [], f: [["notas.md", 10, 90]] }, "viva/8-Archivo": { d: [], f: [["Música.mp3", 5, 90]] },
    } }));
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("USB StarSeed Viva · leer", () => {
    it("los patrones de claves son los mismos que en la copia", () => {
        const py = readFileSync(path.join(process.cwd(), "scripts/puente/usb_viva.py"), "utf8").match(/^SECRETOS = \(([\s\S]*?)\)$/m)?.[1] ?? "";
        expect([...py.matchAll(/"([^"]+)"/g)].map((m) => m[1])).toEqual([...SECRETOS]);
        expect([esSecreto(".env.local"), esSecreto(".env.example"), esSecreto("ID_RSA.pub"), esSecreto("clave.key"), esSecreto("keynote.md")]).toEqual([true, false, true, true, false]);
    });

    it("no se sale de la USB ni enseña lo interno", async () => {
        expect(["viva/../x", "otro/x", "viva/.starseed/estado.json", "viva\0"].map(rutaLimpia)).toEqual([null, null, null, null]);
        symlinkSync(path.join(raiz, "casa"), path.join(raiz, "viva/4-Otros/enlace"));
        expect(await verCarpeta("viva/4-Otros/enlace", e)).toBeNull();
        expect((await servirArchivo("viva/4-Otros/enlace/Documents/notas/notas.md", null, e)).status).toBe(404);
    });

    it("enseña la carpeta con lo que guarda; las claves salen cerradas y lo oculto no sale", async () => {
        const c = await verCarpeta("viva/4-Otros", e);
        expect(c).toMatchObject({ origen: "usb", que: "Otros", tambienEn: ["GitHub"] });
        expect(c?.entradas.map((x) => [x.nombre, x.cerrado ?? false])).toEqual([[".env", true], ["notas.md", false]]);
    });

    it("las claves y la bóveda no se sirven, tampoco por un enlace con otro nombre", async () => {
        symlinkSync(path.join(raiz, "viva/4-Otros/.env"), path.join(raiz, "viva/4-Otros/inocente.txt"));
        symlinkSync(path.join(raiz, "viva/6-Boveda-cifrada"), path.join(raiz, "viva/4-Otros/fotos"));
        for (const r of ["viva/4-Otros/.env", "viva/6-Boveda-cifrada/claves.gpg", "viva/4-Otros/inocente.txt", "viva/4-Otros/fotos/claves.gpg"]) {
            expect((await servirArchivo(r, null, e)).status, r).toBe(403);
        }
    });

    it("sirve entero y por trozos, siempre como descarga", async () => {
        const todo = await servirArchivo("viva/4-Otros/notas.md", null, e);
        expect([todo.status, await todo.text(), todo.headers.get("Content-Disposition")?.startsWith("attachment")]).toEqual([200, "hola mundo", true]);
        const trozo = await servirArchivo("viva/4-Otros/notas.md", "bytes=5-", e);
        expect([trozo.status, await trozo.text(), trozo.headers.get("Content-Range")]).toEqual([206, "mundo", "bytes 5-9/10"]);
        expect((await servirArchivo("viva/4-Otros/notas.md", "bytes=50-", e)).status).toBe(416);
        expect(rangoDe("bytes=-3", 10)).toEqual([7, 9]);
    });

    it("sin la USB abre la copia de la Mac y, si no hay, enseña la lista", async () => {
        conectada = false;
        expect(await verCarpeta("viva/4-Otros", e)).toMatchObject({ origen: "mac" });
        expect(await (await servirArchivo("viva/4-Otros/notas.md", null, e)).text()).toBe("desde la mac");
        expect(await verCarpeta("viva/8-Archivo", e)).toMatchObject({ origen: "lista", listaDe: 100_000, entradas: [{ nombre: "Música.mp3" }] });
        expect(await verCarpeta("viva/8-Archivo/Música.mp3", e)).toMatchObject({ origen: "lista", archivo: { bytes: 5 } });
        expect((await servirArchivo("viva/8-Archivo/Música.mp3", null, e)).status).toBe(404);
    });

    it("busca sin acentos", async () => {
        expect((await buscar("musica", e)).entradas.map((x) => x.ruta)).toEqual(["viva/8-Archivo/Música.mp3"]);
        expect((await buscar("  ", e)).entradas).toEqual([]);
    });

    it("el estado dice lo medido; un servidor que no es la Mac no la conoce", async () => {
        poner("local/estado.json", JSON.stringify({ ultima_conexion: 5, haciendo: "drive", volumenes: { viva: { libre_gb: 1, total_gb: 2, cifrado: true } }, uso: { "viva/4-Otros": { bytes: 10, archivos: 1 } }, trabajos: { drive: { resultado: "sigue", t: 4 } } }));
        await anotarApertura("viva/4-Otros/a", e, 1);
        await anotarApertura("viva/4-Otros/b", e, 2);
        await anotarApertura("viva/4-Otros/a", e, 3);
        expect(await verEstado(e)).toMatchObject({
            conocida: true, conectada: true, cifrada: true, haciendo: "Google Drive", carpetas: [{ ruta: "viva/4-Otros", bytes: 10 }], modelos: ["a.gguf"],
            aperturas: [{ ruta: "viva/4-Otros/a", t: 3 }, { ruta: "viva/4-Otros/b", t: 2 }],
        });
        conectada = false;
        rmSync(path.join(raiz, "local"), { recursive: true });
        expect(await verEstado(e)).toMatchObject({ conocida: false, conectada: false });
    });
});
