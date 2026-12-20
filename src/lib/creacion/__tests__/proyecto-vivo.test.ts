import { describe, it, expect } from "vitest";
import type { CanalColab, OyentesCanal } from "@/lib/vivo/doc-colaborativo/motor";
import {
    EVENTO_ACCION,
    abrirSalaProyecto,
    agregarAccion,
    filtrarAcciones,
    leerAccion,
    leerPresenciaProyecto,
    type AccionProyecto,
} from "../proyecto-vivo";

const acc = (id: string, t: number, extra: Partial<AccionProyecto> = {}): AccionProyecto => ({
    id, t, que: "editó", uid: "u1", nombre: "Ana", area: "pizarra", archivo: "a.md", ...extra,
});

describe("presencia de proyecto", () => {
    it("lee las otras pestañas con área y archivo, sin fiarse del canal", () => {
        const p = leerPresenciaProyecto(
            { yo: [{ nombre: "Yo" }], b: [{ uid: "u2", nombre: " Luz ", color: "#ff0000", area: "tabla", archivo: "x", desde: 5 }], c: ["basura"] },
            "yo",
        );
        expect(p).toHaveLength(1);
        expect(p[0]).toMatchObject({ clave: "b", nombre: "Luz", color: "#ff0000", area: "tabla", archivo: "x" });
    });
    it("color inválido cae al gris", () => {
        const p = leerPresenciaProyecto({ a: [{ color: "rojo", area: "doc" }] }, "z");
        expect(p[0].color).toBe("#888888");
    });
});

describe("registro de acciones", () => {
    it("rechaza acciones mal formadas", () => {
        expect(leerAccion({ id: "a", que: "creó" })).toBeNull();
        expect(leerAccion(acc("a", 1))).not.toBeNull();
    });
    it("no repite ids, ordena por tiempo y se acota", () => {
        let r: AccionProyecto[] = [];
        for (const [i, t] of [[1, 30], [2, 10], [3, 20]]) r = agregarAccion(r, acc(`i${i}`, t), 2);
        expect(r.map((a) => a.id)).toEqual(["i3", "i1"]);
        expect(agregarAccion(r, acc("i1", 99), 2)).toBe(r);
    });
    it("filtra por persona, área, archivo y tiempo", () => {
        const r = [acc("a", 1), acc("b", 5, { uid: "u2", area: "tabla" })];
        expect(filtrarAcciones(r, { uid: "u2" }).map((a) => a.id)).toEqual(["b"]);
        expect(filtrarAcciones(r, { area: "pizarra", desde: 0 }).map((a) => a.id)).toEqual(["a"]);
    });
});

describe("bordes de presencia y registro", () => {
    it("estado vacío o nulo no da presentes y ordena por antigüedad", () => {
        expect(leerPresenciaProyecto(null, "yo")).toEqual([]);
        expect(leerPresenciaProyecto(undefined, "yo")).toEqual([]);
        const p = leerPresenciaProyecto({ b: [{ desde: 9 }], a: [{ desde: 3 }], c: [{ desde: 3 }] }, "yo");
        expect(p.map((x) => x.clave)).toEqual(["a", "c", "b"]);
    });
    it("usa la última meta de una clave y recorta textos", () => {
        const p = leerPresenciaProyecto({ b: [{ nombre: "Vieja" }, { nombre: "x".repeat(200), area: "   " }] }, "yo");
        expect(p[0].nombre).toHaveLength(60);
        expect(p[0].area).toBeNull();
    });
    it("el filtro desde incluye el instante exacto y los filtros se combinan", () => {
        const r = [acc("a", 10), acc("b", 20, { archivo: "b.md" }), acc("c", 20, { uid: "u2" })];
        expect(filtrarAcciones(r, { desde: 20 }).map((a) => a.id)).toEqual(["b", "c"]);
        expect(filtrarAcciones(r, { desde: 20, uid: "u1", archivo: "b.md" }).map((a) => a.id)).toEqual(["b"]);
        expect(filtrarAcciones(r, {})).toHaveLength(3);
    });
    it("con el mismo instante desempata por id y rechaza tiempos no finitos", () => {
        const r = agregarAccion(agregarAccion([], acc("z", 5)), acc("a", 5));
        expect(r.map((a) => a.id)).toEqual(["a", "z"]);
        expect(leerAccion({ ...acc("q", 1), t: Number.NaN })).toBeNull();
        expect(leerAccion({ ...acc("q", 1), que: "  " })).toBeNull();
    });
});

describe("sala de proyecto con transporte doble", () => {
    it("anuncia presencia, difunde acciones propias y registra las ajenas", () => {
        const enviados: Array<[string, Record<string, unknown>]> = [];
        const anuncios: Record<string, unknown>[] = [];
        let oy!: OyentesCanal;
        const canal: CanalColab = {
            enviar: (e, c) => enviados.push([e, c]),
            anunciar: (s) => anuncios.push(s),
            cerrar: () => {},
        };
        let ultimo = { presentes: [] as unknown[], acciones: [] as AccionProyecto[] };
        const sala = abrirSalaProyecto(
            { abrirCanal: (o) => ((oy = o), canal), yo: { uid: "u1", nombre: "Ana", color: "#00ff00" }, ahora: () => 100, alCambiar: (e) => (ultimo = e) },
            "mia",
        );
        sala.irA("pizarra", "a.md");
        expect(anuncios[0]).toMatchObject({ area: "pizarra", archivo: "a.md", nombre: "Ana" });
        sala.registrar("editó", "pizarra", "a.md");
        expect(enviados[0][0]).toBe(EVENTO_ACCION);
        oy.alEvento(EVENTO_ACCION, { ...acc("otra-1", 200), uid: "u2" });
        oy.alEvento("otro", { id: "x" });
        expect(ultimo.acciones.map((a) => a.id)).toEqual(["mia-1", "otra-1"]);
        oy.alPresencia({ mia: [{}], b: [{ nombre: "Luz", area: "tabla" }] });
        expect(ultimo.presentes).toHaveLength(1);
    });
});
