import { describe, expect, it } from "vitest";

import { pruebaRecuperacionLider, ResultadoRecuperacionLider } from "@/lib/pruebas/recuperacion-lider-RL1002";

describe("recuperación de líder tras partición de red (RL1002)", () => {
    it("devuelve un objeto con todos los campos esperados", () => {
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

    it("ciclos_particion es 3 (la partición dura 3 ciclos)", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.ciclos_particion).toBe(3);
    });

    it("nuevo_lider_id es un número entre 1 y 5 (cluster de 5 neuronas)", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.nuevo_lider_id).toBeGreaterThanOrEqual(1);
        expect(resultado.nuevo_lider_id).toBeLessThanOrEqual(5);
    });

    it("estado_final_coherente es true (el clúster termina coherente)", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.estado_final_coherente).toBe(true);
    });

    it("tiempo_recuperacion_ms es un número positivo", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.tiempo_recuperacion_ms).toBeGreaterThan(0);
    });

    it("mensajes_perdidos es un número no negativo", () => {
        const resultado = pruebaRecuperacionLider();
        expect(resultado.mensajes_perdidos).toBeGreaterThanOrEqual(0);
    });
});
