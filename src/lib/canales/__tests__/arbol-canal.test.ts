import { describe, expect, it } from "vitest";
import {
    ID_ITEM,
    ID_RAIZ,
    grafoDeArbol,
    itemsDeArbol,
    jerarquiaDe,
    padresDe,
    rutaDeNodo,
    type CerebroArbol,
    type NodoArbol,
    type RaizArbol,
} from "../arbol-canal";

const raices: RaizArbol[] = [
    { id: "memorias", nombre: "Memorias", ruta: "memory" },
    { id: "contratos", nombre: "Contratos", ruta: "architecture" },
];
const nodos: NodoArbol[] = [
    { raizId: "memorias", ruta: "memory/a/b.md", nombre: "b.md", esCarpeta: false, tipo: "texto" },
    { raizId: "memorias", ruta: "memory/a", nombre: "a", esCarpeta: true, tipo: "carpeta", cargada: true },
    { raizId: "memorias", ruta: "memory/foto.png", nombre: "foto.png", esCarpeta: false, tipo: "imagen", modificado: "2026-12-01T10:00:00Z" },
    { raizId: "contratos", ruta: "architecture/x:y.md", nombre: "x:y.md", esCarpeta: false, tipo: "texto" },
];
const cerebros: CerebroArbol[] = [{ id: "c1", nombre: "Cerebro uno", archivos: [{ id: "m1", nombre: "notas.md" }] }];

describe("grafoDeArbol", () => {
    it("crea canal, raíces, carpetas y archivos con aristas «contiene»", () => {
        const g = grafoDeArbol("principal", raices, nodos, null, {}, 1000);
        expect(g.nodos.size).toBe(1 + 2 + 4);
        expect(g.nodos.get("canal:principal")?.tipo).toBe("proyecto");
        expect(g.nodos.get(ID_RAIZ("memorias"))?.tipo).toBe("carpeta");
        expect(g.nodos.get(ID_ITEM("memorias", "memory/a"))?.tipo).toBe("carpeta");
        expect(g.nodos.get(ID_ITEM("memorias", "memory/a/b.md"))).toMatchObject({ tipo: "archivo", formato: "texto", ref: "memory/a/b.md", dueno: "principal" });
        expect(g.nodos.get(ID_ITEM("memorias", "memory/foto.png"))).toMatchObject({ formato: "imagen", t_actividad: Date.parse("2026-12-01T10:00:00Z") });
        const par = (de: string, a: string) => g.aristas.some((x) => x.de === de && x.a === a && x.tipo === "contiene");
        expect(par("canal:principal", ID_RAIZ("memorias"))).toBe(true);
        expect(par(ID_RAIZ("memorias"), ID_ITEM("memorias", "memory/a"))).toBe(true);
        expect(par(ID_ITEM("memorias", "memory/a"), ID_ITEM("memorias", "memory/a/b.md"))).toBe(true);
        expect(g.aristas).toHaveLength(g.nodos.size - 1);
    });

    it("los ids son estables entre llamadas y no dependen del orden de llegada", () => {
        const a = [...grafoDeArbol("principal", raices, nodos).nodos.keys()].sort();
        const b = [...grafoDeArbol("principal", raices, [...nodos].reverse()).nodos.keys()].sort();
        expect(b).toEqual(a);
    });

    it("un nodo cuyo padre no llegó (recorte) cuelga de su raíz", () => {
        const g = grafoDeArbol("principal", raices, [nodos[0]]);
        expect(g.aristas.some((x) => x.de === ID_RAIZ("memorias") && x.a === ID_ITEM("memorias", "memory/a/b.md"))).toBe(true);
    });

    it("añade los cerebros como una raíz más, solo con nombres", () => {
        const g = grafoDeArbol("principal", raices, nodos, cerebros);
        expect(g.nodos.get("cer:c1")).toMatchObject({ tipo: "cerebro", titulo: "Cerebro uno", ref: "/cerebro?cerebro=c1" });
        expect(g.nodos.get("mem:c1:m1")).toMatchObject({ tipo: "memoria", ref: "/memorias?recuerdo=m1" });
        expect(Object.keys(g.nodos.get("mem:c1:m1")!)).not.toContain("contenido");
    });
});

describe("padresDe", () => {
    it("da el índice del padre en el orden de los nodos (-1 para el canal)", () => {
        const g = grafoDeArbol("principal", raices, nodos);
        const ids = [...g.nodos.keys()];
        const padres = padresDe(g);
        expect(padres).toHaveLength(ids.length);
        expect(padres[0]).toBe(-1);
        const i = ids.indexOf(ID_ITEM("memorias", "memory/a/b.md"));
        expect(ids[padres[i]]).toBe(ID_ITEM("memorias", "memory/a"));
    });
});

describe("jerarquiaDe", () => {
    it("monta el árbol con el canal como raíz", () => {
        const h = jerarquiaDe(itemsDeArbol("principal", raices, nodos, cerebros))!;
        expect(h.item.id).toBe("canal:principal");
        expect(h.hijos.map((x) => x.item.titulo)).toEqual(["Memorias", "Contratos", "Cerebros de StarSeed OS"]);
        const mem = h.hijos[0];
        expect(mem.hijos.map((x) => x.item.titulo)).toEqual(["a", "foto.png"]);
        expect(mem.hijos[0].hijos[0].item.titulo).toBe("b.md");
    });
    it("sin elementos no hay jerarquía", () => expect(jerarquiaDe([])).toBeNull());
});

describe("rutaDeNodo", () => {
    it("vuelve de un nodo a su raíz y ruta, incluso si la ruta lleva «:»", () => {
        for (const n of nodos) expect(rutaDeNodo(ID_ITEM(n.raizId, n.ruta))).toEqual({ raizId: n.raizId, ruta: n.ruta });
    });
    it("una raíz da ruta vacía; canal, cerebros y basura dan null", () => {
        expect(rutaDeNodo(ID_RAIZ("memorias"))).toEqual({ raizId: "memorias", ruta: "" });
        expect(rutaDeNodo("raiz:cerebros")).toBeNull();
        expect(rutaDeNodo("canal:principal")).toBeNull();
        expect(rutaDeNodo("cer:c1")).toBeNull();
        expect(rutaDeNodo("arb:sinruta")).toBeNull();
        expect(rutaDeNodo("")).toBeNull();
    });
});
