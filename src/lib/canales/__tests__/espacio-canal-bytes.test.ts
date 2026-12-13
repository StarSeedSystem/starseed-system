import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { TOPE_BYTES_IMAGEN, leerBytesEspacio } from "../espacio-canal-servidor";

let raiz = "";
let fuera = "";
const PNG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

beforeAll(() => {
    raiz = mkdtempSync(path.join(tmpdir(), "canal-bytes-"));
    fuera = mkdtempSync(path.join(tmpdir(), "canal-bytes-fuera-"));
    mkdirSync(path.join(raiz, "memory"), { recursive: true });
    writeFileSync(path.join(raiz, "memory/foto.png"), PNG);
    writeFileSync(path.join(raiz, "memory/nota.md"), "hola");
    writeFileSync(path.join(raiz, "memory/enorme.png"), Buffer.alloc(TOPE_BYTES_IMAGEN + 1));
    writeFileSync(path.join(fuera, "robada.png"), PNG);
    symlinkSync(path.join(fuera, "robada.png"), path.join(raiz, "memory/enlace.png"));
});

afterAll(() => {
    rmSync(raiz, { recursive: true, force: true });
    rmSync(fuera, { recursive: true, force: true });
});

describe("leerBytesEspacio", () => {
    it("sirve una imagen válida con su tipo", async () => {
        const r = await leerBytesEspacio("principal", "memory/foto.png", { raizRepo: raiz });
        expect(r.status).toBe(200);
        if (r.status === 200 && "bytes" in r) {
            expect(r.tipo).toBe("image/png");
            expect(Buffer.compare(r.bytes, PNG)).toBe(0);
        } else throw new Error("se esperaban bytes");
    });
    it("rechaza una extensión que no es imagen servible", async () => {
        const r = await leerBytesEspacio("principal", "memory/nota.md", { raizRepo: raiz });
        expect(r.status).toBe(415);
    });
    it("rechaza rutas fuera de la raíz y enlaces que escapan", async () => {
        expect((await leerBytesEspacio("principal", "../x.png", { raizRepo: raiz })).status).toBe(403);
        expect((await leerBytesEspacio("principal", "etc/foto.png", { raizRepo: raiz })).status).toBe(403);
        expect((await leerBytesEspacio("principal", "memory/enlace.png", { raizRepo: raiz })).status).toBe(404);
    });
    it("rechaza imágenes de más de 8 MB", async () => {
        const r = await leerBytesEspacio("principal", "memory/enorme.png", { raizRepo: raiz });
        expect(r.status).toBe(413);
    });
    it("dice que no existe si falta", async () => {
        expect((await leerBytesEspacio("principal", "memory/nada.png", { raizRepo: raiz })).status).toBe(404);
    });
});
