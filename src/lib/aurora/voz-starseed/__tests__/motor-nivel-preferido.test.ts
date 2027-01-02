// src/lib/aurora/voz-starseed/__tests__/motor-nivel-preferido.test.ts
/**
 * TESTS DE HONORAR nivelPreferido EN hablarStarSeed
 * ─────────────────────────────────────────────────────────────────────────────
 * Prueba PURA de la resolución de nivel que respeta la preferencia del usuario.
 */

import { describe, expect, it } from "vitest";
import { resolverNivelConPreferencia, type PreferenciaNivel, type NivelVoz, type UsoVoz } from "../motor";

describe("resolverNivelConPreferencia · honra la preferencia del usuario", () => {
    it("preferencia explícita (opciones.nivel) manda sobre todo", () => {
        expect(resolverNivelConPreferencia("estudio", "auto", "ligera", "conversacion")).toBe("estudio");
        expect(resolverNivelConPreferencia("minima", "estudio", "alta", "conversacion")).toBe("minima");
    });

    it("preferencia del usuario (no auto) manda sobre hardware", () => {
        expect(resolverNivelConPreferencia(undefined, "estudio", "ligera", "conversacion")).toBe("estudio");
        expect(resolverNivelConPreferencia(undefined, "alta", "minima", "lectura")).toBe("alta");
        expect(resolverNivelConPreferencia(undefined, "nube", "estudio", "aviso")).toBe("nube");
    });

    it("preferencia 'auto' deja decidir al hardware", () => {
        expect(resolverNivelConPreferencia(undefined, "auto", "alta", "conversacion")).toBe("alta");
        expect(resolverNivelConPreferencia(undefined, "auto", "ligera", "lectura")).toBe("ligera");
    });

    it("el tope de uso solo acota el hardware (preferencia 'auto')", () => {
        // preferencia 'auto' → decide hardware y se acota
        expect(resolverNivelConPreferencia(undefined, "auto", "estudio", "conversacion")).toBe("alta");
        expect(resolverNivelConPreferencia(undefined, "auto", "alta", "aviso")).toBe("alta");
        // lectura/audiolibro: sin tope, hardware "estudio" se mantiene
        expect(resolverNivelConPreferencia(undefined, "auto", "estudio", "lectura")).toBe("estudio");
        expect(resolverNivelConPreferencia(undefined, "auto", "estudio", "audiolibro")).toBe("estudio");
    });

    it("nunca sube un nivel que ya cayó por hardware", () => {
        // hardware dice "ligera", usuario prefiere "auto" → "ligera"
        expect(resolverNivelConPreferencia(undefined, "auto", "ligera", "conversacion")).toBe("ligera");
        // hardware dice "minima", usuario prefiere "auto" → "minima"
        expect(resolverNivelConPreferencia(undefined, "auto", "minima", "lectura")).toBe("minima");
    });

    it("preferencia usuario + tope de uso: la preferencia gana y NO se acota", () => {
        // usuario quiere "nube", hardware "ligera", conversación → "nube" (preferencia manda, no se acota)
        expect(resolverNivelConPreferencia(undefined, "nube", "ligera", "conversacion")).toBe("nube");
        // usuario quiere "estudio", hardware "estudio", conversación → "estudio" (preferencia manda, no se acota)
        expect(resolverNivelConPreferencia(undefined, "estudio", "estudio", "conversacion")).toBe("estudio");
    });
});
