// @vitest-environment jsdom
/** MGX1220P2 · La lógica pura del pulso compacto y la preferencia recordada. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { esAlerta, repartirFamilia, textoResumenFamilia, textoVerTodos } from "../pulso-compacto";
import { guardarPreferencia, leerPreferencia } from "../preferencia-local";

afterEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
});

describe("pulso compacto (P2)", () => {
    const familia = [
        { id: "a", tono: "ok" },
        { id: "b", tono: "aviso" },
        { id: "c", tono: "peligro" },
        { id: "d", tono: "normal", abierto: true },
        { id: "e", cargando: true },
        { id: "f" },
    ];

    it("compacto: solo avisos, peligros y lo abierto; del resto, cuántas van bien y cuántas miden", () => {
        const r = repartirFamilia(familia, true);
        expect(r.visibles.map((m) => m.id)).toEqual(["b", "c", "d"]);
        expect(r.bien).toBe(2);
        expect(r.midiendo).toBe(1);
        expect(textoResumenFamilia(r.bien, r.midiendo)).toBe("2 van bien · 1 midiendo");
    });

    it("desplegado: todo, en el mismo orden", () => {
        expect(repartirFamilia(familia, false).visibles.map((m) => m.id)).toEqual(["a", "b", "c", "d", "e", "f"]);
    });

    it("textos", () => {
        expect(esAlerta("aviso")).toBe(true);
        expect(esAlerta("ok")).toBe(false);
        expect(textoResumenFamilia(1, 0)).toBe("1 va bien");
        expect(textoResumenFamilia(0, 0)).toBe("");
        expect(textoVerTodos(28)).toBe("Ver los 28 medidores");
    });
});

describe("preferencia local", () => {
    it("recuerda y, sin almacenamiento, usa el valor por defecto sin romper", () => {
        expect(leerPreferencia("k", true)).toBe(true);
        guardarPreferencia("k", false);
        expect(leerPreferencia("k", true)).toBe(false);
        vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
            throw new Error("sin almacenamiento");
        });
        vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
            throw new Error("sin almacenamiento");
        });
        expect(leerPreferencia("k", true)).toBe(true);
        expect(() => guardarPreferencia("k", true)).not.toThrow();
    });
});

describe("MGX1220P2 · revisión: lo que aún no se ha medido no «va bien»", () => {
    it("una pastilla con valor «—» oculta cuenta como «midiendo», no como «va bien»", () => {
        const r = repartirFamilia([{ tono: "normal", valor: "—" }, { tono: "ok", valor: "9" }, { tono: "aviso", valor: "2" }], true);
        expect(r.visibles).toHaveLength(1);
        expect(r).toMatchObject({ bien: 1, midiendo: 1 });
    });
    it("una pastilla en «ok» con su panel abierto se sigue viendo", () => {
        expect(repartirFamilia([{ tono: "ok", abierto: true }], true).visibles).toHaveLength(1);
    });
});
