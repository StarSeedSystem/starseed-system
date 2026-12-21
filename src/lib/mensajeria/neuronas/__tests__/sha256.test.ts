import { describe, it, expect } from "vitest";
import { calcularSha256 } from "../sha256";

const textoPrueba = "Hello, World! ";
const blobDePrueba = new Blob([textoPrueba], { type: "text/plain" });

describe("calcularSha256", () => {
    it("calcula el hash SHA-256 de un blob de texto", async () => {
        const hash = await calcularSha256(blobDePrueba);
        expect(hash).toHaveLength(64);
        expect(/^[0-9a-f]{64}$/.test(hash)).toBe(true);
    });

    it("produce hash consistente para el mismo contenido", async () => {
        const hash1 = await calcularSha256(blobDePrueba);
        const hash2 = await calcularSha256(blobDePrueba);
        expect(hash1).toBe(hash2);
    });

    it("produce hash diferente para contenido diferente", async () => {
        const blobOtro = new Blob(["Different content"], { type: "text/plain" });
        const hashOtro = await calcularSha256(blobOtro);
        expect(hashOtro).not.toBe(await calcularSha256(blobDePrueba));
    });
});