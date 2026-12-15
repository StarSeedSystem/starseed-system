import { describe, it, expect } from "vitest";
import type { Via } from "@/lib/recursos-ia/tipos";
import { modelosDeServidorPropio, elegirModeloPropio } from "../servidor-propio";

describe("modelosDeServidorPropio", () => {
    it("devuelve [] si baseUrl es null o no http", () => {
        expect(modelosDeServidorPropio({ baseUrl: null, via: "local" as Via, neuronaId: "n1", motivo: "" }, ["m1"])).toEqual([]);
        expect(modelosDeServidorPropio({ baseUrl: "ftp://servidor", via: "local" as Via, neuronaId: "n1", motivo: "" }, ["m1"])).toEqual([]);
    });

    it("mapea ids correctamente con prefijo servidor-propio/", () => {
        const destino = { baseUrl: "http://host:4480/v1", via: "local" as Via, neuronaId: "n1", motivo: "test" };
        const res = modelosDeServidorPropio(destino, ["model1"]);
        expect(res).toHaveLength(1);
        expect(res[0]).toMatchObject({
            id: "servidor-propio/model1",
            nombre: "model1",
            baseUrl: "http://host:4480/v1",
            local: true,
        });
    });

    it("elimina duplicados", () => {
        const destino = { baseUrl: "http://host:4480/v1", via: "red-starseed" as Via, neuronaId: "n1", motivo: "test" };
        const res = modelosDeServidorPropio(destino, ["m1", "m1"]);
        expect(res).toHaveLength(1);
    });

    it("recorta a 50 modelos", () => {
        const destino = { baseUrl: "http://host:4480/v1", via: "red-starseed" as Via, neuronaId: "n1", motivo: "test" };
        const ids = Array.from({ length: 60 }, (_, i) => `m${i}`);
        const res = modelosDeServidorPropio(destino, ids);
        expect(res).toHaveLength(50);
    });

    it("descarta ids inválidos", () => {
        const destino = { baseUrl: "http://host:4480/v1", via: "red-starseed" as Via, neuronaId: "n1", motivo: "test" };
        const res = modelosDeServidorPropio(destino, ["", "a".repeat(121)]);
        expect(res).toHaveLength(0);
    });
});

describe("elegirModeloPropio", () => {
    const m1 = { id: "servidor-propio/m1", nombre: "m1", baseUrl: "", neuronaId: null, via: "", motivo: "", local: false };
    const m2 = { id: "servidor-propio/m2", nombre: "m2", baseUrl: "", neuronaId: null, via: "", motivo: "", local: false };
    const modelos = [m1, m2];

    it("devuelve null si no hay modelos", () => {
        expect(elegirModeloPropio([], "m1")).toBeNull();
    });

    it("devuelve el primero por defecto", () => {
        expect(elegirModeloPropio(modelos)).toEqual(m1);
    });

    it("devuelve el preferido si existe", () => {
        expect(elegirModeloPropio(modelos, "m2")).toEqual(m2);
        expect(elegirModeloPropio(modelos, "servidor-propio/m2")).toEqual(m2);
    });

    it("devuelve el primero si el preferido no existe", () => {
        expect(elegirModeloPropio(modelos, "m3")).toEqual(m1);
    });
});
