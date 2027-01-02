import { describe, it, expect } from "vitest";
import { comprimirLote, describirLote, type AvanceLote } from "@/lib/files/comprimir-lote";
import type { ComprimirImagenOpts } from "@/lib/files/comprimir-imagen";

const MB = 1024 * 1024;
const imagen = (nombre: string, bytes: number) =>
    new File([new Uint8Array(bytes)], nombre, { type: "image/png" });

describe("comprimirLote", () => {
    it("va de dos en dos, avisa del avance y conserva el orden", async () => {
        let enCurso = 0;
        let maximo = 0;
        const avances: number[] = [];
        const res = await comprimirLote(
            [imagen("a.png", 100), imagen("b.png", 100), imagen("c.png", 100)],
            { onAvance: (a: AvanceLote) => avances.push(a.hechas) },
            async (f) => {
                maximo = Math.max(maximo, ++enCurso);
                await new Promise((r) => setTimeout(r, f.name === "a.png" ? 20 : 1));
                enCurso--;
                return f;
            },
        );
        expect(maximo).toBe(2);
        expect(avances).toEqual([1, 2, 3]);
        expect(res.map((r) => r.original.name)).toEqual(["a.png", "b.png", "c.png"]);
    });

    it("pasa formato y calidad, y mide el ahorro de cada una", async () => {
        const opciones: ComprimirImagenOpts[] = [];
        const [res] = await comprimirLote([imagen("a.png", 100)], { formato: "jpeg", calidad: 0.5 }, async (_f, o) => {
            opciones.push(o ?? {});
            return imagen("a.jpg", 25);
        });
        expect(opciones[0]).toMatchObject({ formato: "jpeg", calidad: 0.5, maxBytes: 0 });
        expect(res).toMatchObject({ ahorroBytes: 75, ahorroPct: 75 });
        expect(res.resultado.name).toBe("a.jpg");
    });

    it("se queda con el original si el resultado pesa más o si falla", async () => {
        const res = await comprimirLote([imagen("a.png", 100), imagen("b.png", 100)], {}, async (f) => {
            if (f.name === "b.png") throw new Error("decodificado");
            return imagen("a.webp", 200);
        });
        expect(res.map((r) => r.resultado.name)).toEqual(["a.png", "b.png"]);
        expect(res.map((r) => r.ahorroBytes)).toEqual([0, 0]);
    });
});

describe("describirLote", () => {
    it("dice antes cuánto ocupa y que no se sube ni se descarga nada", () => {
        const aviso = describirLote([imagen("a.png", MB), imagen("b.png", MB)], 8);
        expect(aviso.cabe).toBe(true);
        expect(aviso.texto).toContain("2 imágenes, 2.0 MB");
        expect(aviso.texto).toContain("No se sube ni se descarga nada");
    });

    it("explica qué hacer si una imagen no cabe en este aparato", () => {
        const aviso = describirLote([imagen("enorme.png", 11 * MB)], 1);
        expect(aviso.cabe).toBe(false);
        expect(aviso.texto).toContain("«enorme.png»");
        expect(aviso.texto).toContain("otro aparato");
    });
});
