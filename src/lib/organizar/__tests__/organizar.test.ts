/** CTL1128 · lógica pura de organizar: mover, reconciliar y guardar el orden; ordenar, filtrar y agrupar listas. */
import { describe, expect, it } from "vitest";
import { borrarOrganizacion, guardarOrganizacion, interpretarOrganizacion, leerOrganizacion, moverA, moverEnOrden, normalizarOrden, ordenCambiado, type Almacen } from "../orden";
import { agruparRepetidos, filtrarElementos, normalizarTexto, ordenarElementos, prepararLista, textoVisto, type ElementoOrdenable } from "../listas";

function almacenDePrueba(): Almacen & { datos: Map<string, string> } {
    const datos = new Map<string, string>();
    return { datos, getItem: (k) => datos.get(k) ?? null, setItem: (k, v) => void datos.set(k, v), removeItem: (k) => void datos.delete(k) };
}

describe("CTL1128 · orden de secciones", () => {
    it("sube y baja un puesto sin salirse de los bordes", () => {
        expect(moverEnOrden(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
        expect(moverEnOrden(["a", "b", "c"], "b", 1)).toEqual(["a", "c", "b"]);
        expect(moverEnOrden(["a", "b", "c"], "a", -1)).toEqual(["a", "b", "c"]);
        expect(moverEnOrden(["a", "b", "c"], "c", 1)).toEqual(["a", "b", "c"]);
        expect(moverEnOrden(["a", "b"], "zz", 1)).toEqual(["a", "b"]);
    });

    it("arrastrar lleva la sección al puesto de la de destino", () => {
        expect(moverA(["a", "b", "c", "d"], "d", "b")).toEqual(["a", "d", "b", "c"]);
        expect(moverA(["a", "b", "c", "d"], "a", "c")).toEqual(["b", "c", "a", "d"]);
        expect(moverA(["a", "b"], "a", "a")).toEqual(["a", "b"]);
    });

    it("el orden guardado se reconcilia: quita lo que ya no existe y mete lo nuevo junto a su vecino", () => {
        expect(normalizarOrden(["c", "a", "b"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
        expect(normalizarOrden(["c", "vieja", "a"], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
        expect(normalizarOrden(["b", "a"], ["nueva", "a", "b"])).toEqual(["nueva", "b", "a"]);
        expect(normalizarOrden("basura", ["a", "b"])).toEqual(["a", "b"]);
        expect(normalizarOrden(["a", "a", 3], ["a", "b"])).toEqual(["a", "b"]);
        expect(ordenCambiado(["a", "b"], ["a", "b"])).toBe(false);
        expect(ordenCambiado(["b", "a"], ["a", "b"])).toBe(true);
    });

    it("guarda, lee y borra el orden y el plegado por clave; los datos rotos no rompen nada", () => {
        const a = almacenDePrueba();
        expect(leerOrganizacion("k", a)).toBeNull();
        expect(guardarOrganizacion("k", { orden: ["b", "a"], abiertas: { a: false } }, a)).toBe(true);
        expect(leerOrganizacion("k", a)).toEqual({ orden: ["b", "a"], abiertas: { a: false } });
        a.datos.set("k", "{no es json");
        expect(leerOrganizacion("k", a)).toBeNull();
        expect(interpretarOrganizacion(JSON.stringify({ orden: ["x", 1], abiertas: { x: true, y: "si" } }))).toEqual({ orden: ["x"], abiertas: { x: true } });
        expect(borrarOrganizacion("k", a)).toBe(true);
        expect(a.datos.has("k")).toBe(false);
    });

    it("un almacén que lanza (modo privado, cuota) no tumba la interfaz", () => {
        const roto: Almacen = {
            getItem: () => {
                throw new Error("bloqueado");
            },
            setItem: () => {
                throw new Error("cuota");
            },
            removeItem: () => {
                throw new Error("bloqueado");
            },
        };
        expect(leerOrganizacion("k", roto)).toBeNull();
        expect(guardarOrganizacion("k", { orden: [], abiertas: {} }, roto)).toBe(false);
        expect(borrarOrganizacion("k", roto)).toBe(false);
        expect(leerOrganizacion("k", null)).toBeNull();
    });
});

const E = (id: string, nombre: string, extra: Partial<ElementoOrdenable> = {}): ElementoOrdenable => ({ id, nombre, ...extra });

describe("CTL1128 · listas ordenables", () => {
    const lista = [
        E("1", "Maggaphone", { estado: 0, visto: 300, sistema: "android" }),
        E("2", "árbol", { estado: 2, visto: 100, sistema: "linux" }),
        E("3", "Maggabox", { estado: 1, sistema: "Linux", buscar: "OUCW-NCML" }),
        E("4", "Audiomorphic", { estado: 0, visto: 500 }),
    ];

    it("ordena por nombre (sin acentos ni mayúsculas), estado, última vez y sistema", () => {
        expect(ordenarElementos(lista, "nombre").map((x) => x.id)).toEqual(["2", "4", "3", "1"]);
        expect(ordenarElementos(lista, "estado").map((x) => x.id)).toEqual(["4", "1", "3", "2"]);
        expect(ordenarElementos(lista, "visto").map((x) => x.id)).toEqual(["4", "1", "2", "3"]);
        // android, luego los dos linux (desempata el nombre: «árbol» antes que «Maggabox») y al final el que no tiene sistema
        expect(ordenarElementos(lista, "sistema").map((x) => x.id)).toEqual(["1", "2", "3", "4"]);
        expect(lista.map((x) => x.id)).toEqual(["1", "2", "3", "4"]); // no toca la original
    });

    it("filtra por nombre, sistema y texto extra, palabra a palabra y sin acentos", () => {
        expect(filtrarElementos(lista, "ARBOL").map((x) => x.id)).toEqual(["2"]);
        expect(filtrarElementos(lista, "linux").map((x) => x.id)).toEqual(["2", "3"]);
        expect(filtrarElementos(lista, "ncml").map((x) => x.id)).toEqual(["3"]);
        expect(filtrarElementos(lista, "magga android").map((x) => x.id)).toEqual(["1"]);
        expect(filtrarElementos(lista, "   ")).toHaveLength(4);
        expect(normalizarTexto("  Él  Niño ")).toBe("el nino");
    });

    it("agrupa los repetidos: el más reciente se enseña y el resto queda plegado", () => {
        const nodos = [E("a", "starseed-nodo-1", { visto: 10 }), E("b", "Maggabox"), E("c", "Starseed-Nodo-1", { visto: 50 }), E("d", "starseed-nodo-1", { visto: 20 })];
        const g = agruparRepetidos(nodos);
        expect(g).toHaveLength(2);
        expect(g[0].principal.id).toBe("c");
        expect(g[0].repetidos.map((x) => x.id)).toEqual(["d", "a"]);
        expect(g[1]).toEqual({ clave: "maggabox", principal: nodos[1], repetidos: [] });
        // con clave propia (p. ej. por id de aparato) nada se junta
        expect(agruparRepetidos(nodos, (x) => x.id)).toHaveLength(4);
    });

    it("prepararLista filtra, ordena y agrupa en un paso", () => {
        const r = prepararLista([...lista, E("5", "maggaphone", { visto: 900 })], { criterio: "visto", filtro: "magga", agrupar: true });
        expect(r.map((g) => g.principal.id)).toEqual(["5", "3"]);
        expect(r[0].repetidos.map((x) => x.id)).toEqual(["1"]);
        expect(prepararLista(lista, { criterio: "nombre" }).every((g) => g.repetidos.length === 0)).toBe(true);
    });

    it("dice la última vez en palabras", () => {
        const ahora = Date.parse("2026-11-28T12:00:00Z");
        expect(textoVisto(undefined, ahora)).toBe("Sin datos");
        expect(textoVisto(ahora - 10_000, ahora)).toBe("Ahora");
        expect(textoVisto(ahora - 5 * 60_000, ahora)).toBe("Hace 5 min");
        expect(textoVisto(Date.parse("2026-11-28T09:23:00Z"), ahora)).toBe("Hoy a las 09:23");
        expect(textoVisto(Date.parse("2026-11-27T20:10:00Z"), ahora)).toBe("Ayer a las 20:10");
        expect(textoVisto(Date.parse("2026-11-12T08:00:00Z"), ahora)).toBe("12/11/2026");
    });
});
