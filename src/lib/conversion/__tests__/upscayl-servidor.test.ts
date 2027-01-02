// @vitest-environment node
import { describe, expect, it } from "vitest";

import { elegirModeloAmpliar } from "@/lib/imagenes/modelos";
import { argumentosUpscayl, falloUpscayl, megapixeles, MOTIVO_SIN_GPU } from "../upscayl-servidor";

/** Cabecera mínima de un PNG con esas medidas. */
function png(ancho: number, alto: number): Uint8Array {
    const b = new Uint8Array(33);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, ancho);
    new DataView(b.buffer).setUint32(20, alto);
    return b;
}

/** JPG con un bloque APP0 y otro DHT (0xC4, que no es la cabecera de medidas) antes de las medidas. */
function jpg(ancho: number, alto: number): Uint8Array {
    const medidas = [0xff, 0xc2, 0, 17, 8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3];
    return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc4, 0, 5, 9, 9, 9, ...medidas, 0, 0]);
}

describe("elegirModeloAmpliar", () => {
    it("elige según la imagen; un dibujo sin su modelo usa el de fotos", () => {
        const todos = ["digital-art-4x", "ultrasharp-4x", "upscayl-standard-4x"];
        expect(elegirModeloAmpliar(todos, "foto")).toBe("upscayl-standard-4x");
        expect(elegirModeloAmpliar(todos, "dibujo")).toBe("digital-art-4x");
        expect(elegirModeloAmpliar(["upscayl-standard-4x"], "dibujo")).toBe("upscayl-standard-4x");
    });
    it("nunca elige solo uno de uso no comercial", () => {
        expect(elegirModeloAmpliar(["ultrasharp-4x", "remacri-4x"], "foto")).toBeNull();
    });
});

describe("Upscayl en la neurona (piezas puras)", () => {
    it("mide la imagen por su contenido, no por su nombre", () => {
        expect(megapixeles(png(4000, 3000))).toBe(12);
        expect(megapixeles(jpg(8000, 6000))).toBe(48);
        expect(megapixeles(new Uint8Array([1, 2, 3]))).toBeNull();
        expect(megapixeles(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBeNull();
    });
    it("pasa los argumentos en lista, con el modelo y su carpeta", () => {
        expect(argumentosUpscayl("/t/entrada.jpg", "/t/salida.png", "/u/models", "digital-art-4x"))
            .toEqual(["-i", "/t/entrada.jpg", "-o", "/t/salida.png", "-m", "/u/models", "-n", "digital-art-4x", "-f", "png"]);
    });
    it("sin GPU es 503 (pasa a otra neurona); otro fallo es 422 y no se reenvía", () => {
        expect(falloUpscayl("invalid gpu device")).toEqual({ status: 503, motivo: MOTIVO_SIN_GPU });
        expect(falloUpscayl("decode image failed").status).toBe(422);
    });
});
