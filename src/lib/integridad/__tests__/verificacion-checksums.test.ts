import { describe, expect, it } from "vitest";
import { generarChecksum, verificarChecksum } from "@/lib/integridad/checksums";

describe("verificacionChecksum · estructura", () => {
    it("genera checksum para mensaje válido y devuelve resultado con campos esperados", () => {
        const mensaje = { id: "msg-001", texto: "Hola, mundo", tipo: "saludo" };
        const { resultado } = generarChecksum(mensaje);
        expect(resultado).toMatchObject({
            mensaje_id: "msg-001",
            checksum_generado: expect.any(String),
            checksum_verificado: expect.any(String),
            alterado: false,
            diferencia_bytes: 0,
            tiempo_verificacion_ms: expect.any(Number),
        });
    });

    it("adjunta integridad_checksums al mensaje", () => {
        const mensaje = { id: "msg-002", contenido: "test" };
        const { mensajeConChecksum } = generarChecksum(mensaje);
        expect(mensajeConChecksum).toHaveProperty("integridad_checksums");
    });

    it("detecta alteración en el mensaje", () => {
        const mensajeOriginal = { id: "msg-003", datos: { valor: 42 } };
        const { mensajeConChecksum } = generarChecksum(mensajeOriginal);

        const mensajeAlterado = { ...mensajeConChecksum, datos: { valor: 99 } };
        const resultado = verificarChecksum(mensajeAlterado);
        expect(resultado.alterado).toBe(true);
    });

    it("no detecta alteración cuando el mensaje no cambia", () => {
        const mensaje = { id: "msg-004", contenido: "sin cambios" };
        const { mensajeConChecksum } = generarChecksum(mensaje);
        const resultado = verificarChecksum(mensajeConChecksum);
        expect(resultado.alterado).toBe(false);
    });

    it("devuelve diferencia_bytes mayor a 0 cuando hay alteración", () => {
        const mensajeOriginal = { id: "msg-005", texto: "original" };
        const { mensajeConChecksum } = generarChecksum(mensajeOriginal);

        const mensajeAlterado = { ...mensajeConChecksum, texto: "alterado" };
        const resultado = verificarChecksum(mensajeAlterado);
        expect(resultado.diferencia_bytes).toBeGreaterThan(0);
    });

    it("devuelve resultado con todos los campos esperados", () => {
        const mensaje = { id: "msg-006", payload: { x: 1, y: 2 } };
        const { resultado } = generarChecksum(mensaje);
        expect(Object.keys(resultado)).toEqual([
            "mensaje_id",
            "checksum_generado",
            "checksum_verificado",
            "alterado",
            "diferencia_bytes",
            "tiempo_verificacion_ms",
        ]);
    });
});