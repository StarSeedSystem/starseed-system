import { describe, expect, it } from "vitest";

import { generarChecksum, adjuntarChecksum, verificarChecksum, type ResultadoVerificacion } from "@/lib/seguridad/checksums";

describe("verificación de checksums criptográficos SHA-256", () => {
    const mensajeOriginal = {
        id: "msg-001",
        tipo: "chat",
        contenido: "Hola, mundo",
        timestamp: 1_700_000_000_000,
    };

    it("generarChecksum produce un hash SHA-256 hex de 64 caracteres", async () => {
        const checksum = await generarChecksum(mensajeOriginal);
        expect(checksum).toBeTypeOf("string");
        expect(checksum.length).toBe(64);
        expect(checksum).toMatch(/^[0-9a-f]{64}$/);
    });

    it("adjuntarChecksum añade el campo integridad_checksums al mensaje", async () => {
        const mensajeConChecksum = await adjuntarChecksum(mensajeOriginal);
        expect(mensajeConChecksum).toHaveProperty("integridad_checksums");
        expect(mensajeConChecksum.integridad_checksums).toBeTypeOf("string");
        expect(mensajeConChecksum.integridad_checksums.length).toBe(64);
    });

    it("verificarChecksum devuelve alterado: false cuando el mensaje no cambia", async () => {
        const mensajeConChecksum = await adjuntarChecksum(mensajeOriginal);
        const resultado = await verificarChecksum(mensajeConChecksum);

        expect(resultado).toHaveProperty("mensaje_id");
        expect(resultado).toHaveProperty("checksum_generado");
        expect(resultado).toHaveProperty("checksum_verificado");
        expect(resultado).toHaveProperty("alterado");
        expect(resultado).toHaveProperty("diferencia_bytes");
        expect(resultado).toHaveProperty("tiempo_verificacion_ms");

        expect(resultado.mensaje_id).toBe("msg-001");
        expect(resultado.checksum_generado).toBe(resultado.checksum_verificado);
        expect(resultado.alterado).toBe(false);
        expect(resultado.diferencia_bytes).toBe(0);
        expect(resultado.tiempo_verificacion_ms).toBeTypeOf("number");
        expect(resultado.tiempo_verificacion_ms).toBeGreaterThanOrEqual(0);
    });

    it("verificarChecksum devuelve alterado: true cuando el mensaje fue alterado", async () => {
        const mensajeConChecksum = await adjuntarChecksum(mensajeOriginal);
        // Alterar el contenido sin tocar el checksum
        const mensajeAlterado = {
            ...mensajeConChecksum,
            contenido: "Hola, mundo alterado",
        };
        const resultado = await verificarChecksum(mensajeAlterado);

        expect(resultado.alterado).toBe(true);
        expect(resultado.checksum_generado).not.toBe(resultado.checksum_verificado);
        expect(resultado.diferencia_bytes).toBeGreaterThan(0);
    });

    it("verificarChecksum falla si falta el campo integridad_checksums", async () => {
        const resultado = await verificarChecksum(mensajeOriginal);
        expect(resultado.alterado).toBe(true);
        expect(resultado.checksum_verificado).toBe("");
        expect(resultado.diferencia_bytes).toBe(0);
    });

    it("el checksum es determinista para el mismo mensaje", async () => {
        const checksum1 = await generarChecksum(mensajeOriginal);
        const checksum2 = await generarChecksum(mensajeOriginal);
        expect(checksum1).toBe(checksum2);
    });

    it("mensajes diferentes producen checksums diferentes", async () => {
        const mensajeA = { ...mensajeOriginal, id: "msg-A" };
        const mensajeB = { ...mensajeOriginal, id: "msg-B" };
        expect(await generarChecksum(mensajeA)).not.toBe(await generarChecksum(mensajeB));
    });
});