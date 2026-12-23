// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { borrarFotos, guardarFoto, leerFoto } from "../ultima-foto";

describe("última foto en este aparato", () => {
    beforeEach(() => { borrarFotos(); window.localStorage.clear(); });

    it("guarda, lee con su momento y no escribe más de una vez por minuto", () => {
        guardarFoto("estado", { a: 1 }, 1_000);
        guardarFoto("estado", { a: 2 }, 30_000);
        expect(leerFoto("estado", 31_000)).toEqual({ t: 1_000, datos: { a: 1 } });
        guardarFoto("estado", { a: 3 }, 61_001);
        expect(leerFoto<{ a: number }>("estado", 62_000)?.datos.a).toBe(3);
    });

    it("caduca a los 7 días, ignora lo corrupto y lo que no cabe", () => {
        guardarFoto("neurona", { a: 1 }, 0);
        expect(leerFoto("neurona", 8 * 24 * 3_600_000)).toBeNull();
        window.localStorage.setItem("starseed.mando.foto.v1.medidores", "{roto");
        expect(leerFoto("medidores")).toBeNull();
        guardarFoto("sin-publicar", { x: "y".repeat(700_000) });
        expect(leerFoto("sin-publicar")).toBeNull();
    });

    it("borrarFotos quita solo las fotos", () => {
        window.localStorage.setItem("starseed.otra", "1");
        guardarFoto("estado", { a: 1 });
        borrarFotos();
        expect(leerFoto("estado")).toBeNull();
        expect(window.localStorage.getItem("starseed.otra")).toBe("1");
    });

    it("sin sitio en el navegador no rompe nada", () => {
        const s = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("QuotaExceeded"); });
        expect(() => guardarFoto("estado", { a: 1 })).not.toThrow();
        s.mockRestore();
    });
});
