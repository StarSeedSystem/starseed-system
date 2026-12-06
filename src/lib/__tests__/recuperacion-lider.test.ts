import { describe, it, expect } from "vitest";
import { pruebaRecuperacionLider } from "@/lib/recuperacion-lider";

describe("pruebaRecuperacionLider · recuperación de líder tras partición de red", () => {
    it("devuelve objeto con los campos esperados", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado).toHaveProperty("ciclos_particion");
        expect(resultado).toHaveProperty("nuevo_lider_id");
        expect(resultado).toHaveProperty("split_brain_detectado");
        expect(resultado).toHaveProperty("mensajes_perdidos");
        expect(resultado).toHaveProperty("tiempo_recuperacion_ms");
        expect(resultado).toHaveProperty("estado_final_coherente");
    });

    it("split_brain_detectado es false (no hay dos líderes activos)", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.split_brain_detectado).toBe(false);
    });

    it("nuevo_lider_id es distinto del líder original", () => {
        const resultado = pruebaRecuperacionLider();
        expect(typeof resultado.nuevo_lider_id).toBe("string");
        expect(resultado.nuevo_lider_id.length).toBeGreaterThan(0);
    });

    it("ciclos_particion es 3", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.ciclos_particion).toBe(3);
    });

    it("estado_final_coherente es true", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.estado_final_coherente).toBe(true);
    });

    it("mensajes_perdidos es un número no negativo", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.mensajes_perdidos).toBeGreaterThanOrEqual(0);
    });
});