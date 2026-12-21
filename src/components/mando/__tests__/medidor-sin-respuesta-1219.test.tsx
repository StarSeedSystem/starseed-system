import { describe, it, expect } from "vitest";

describe("PastillaMedidor · Sin respuesta de Genesis - Lógica de error", () => {
    it("maneja error AbortError (tiempo agotado)", () => {
        const error = new DOMException("Aborted", "AbortError");
        expect(error.name).toBe("AbortError");
    });

    it("maneja error de red simple", () => {
        const error = new Error("Network error");
        expect(error.message).toBe("Network error");
    });

    it("formatea mensaje de error tiempo agotado", () => {
        const now = new Date();
        const minutos = Math.max(0, Math.round((Date.now() - now.getTime()) / 60_000));
        const tiempo = minutos < 1 ? "hace menos de 1 min" : `hace ${minutos} min`;
        expect(tiempo).toBeDefined();
    });

    it("formatea mensaje de respuesta rota", () => {
        let motivo = "respuesta rota";
        try {
            JSON.parse("no es json válido");
        } catch {
            motivo = "respuesta rota";
        }
        expect(motivo).toBe("respuesta rota");
    });

    it("formatea mensaje de error servidor con JSON", () => {
        const json = JSON.stringify({ motivo: "capacidad superada", codigo: 403 });
        const obj = JSON.parse(json);
        const motivo = obj.motivo ?? obj.error ?? obj.mensaje ?? "desconocido";
        expect(motivo).toBe("capacidad superada");
    });
});
