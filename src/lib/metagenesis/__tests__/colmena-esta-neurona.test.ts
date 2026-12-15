import { describe, it, expect } from "vitest";
import { botonesDeEstaNeurona } from "../colmena-tarjeta";
import type { NodoVista, OrdenVista } from "@/lib/metagenesis/remoto-nodos";

function nodoBase(overrides: Partial<NodoVista> = {}): NodoVista {
    return {
        nodo: "nodo-1",
        medio: "mac",
        etiqueta: "Mac de desarrollo",
        modo: "real",
        vivo: true,
        lider: false,
        hace_ms: 1000,
        puntos: 10,
        orquestadores: [],
        caidos: [],
        disco_gb: 100,
        ram_libre_mb: 8000,
        trabajo: {},
        enCurso: [],
        contenedor: { activo: false, agentes: 2, apto: true, motivo: "" },
        desconectando: false,
        relevo: false,
        informaTrabajo: true,
        ...overrides,
    };
}

function ordenBase(overrides: Partial<OrdenVista> = {}): OrdenVista {
    return {
        clave: "orden-1",
        accion: "desconectar",
        para: "nodo-1",
        t: Date.now(),
        estado: "pendiente",
        resultado: "",
        nodo: null,
        ...overrides,
    };
}

describe("botonesDeEstaNeurona", () => {
    const ahora = Date.now();
    const nodos = [nodoBase()];

    it("id nulo → encontrada:false, botones vacíos, explicación de no identificada", () => {
        const res = botonesDeEstaNeurona(nodos, null, [], ahora);
        expect(res.encontrada).toBe(false);
        expect(res.nodo).toBeNull();
        expect(res.botones.desconectar.visible).toBe(false);
        expect(res.botones.contenedor.visible).toBe(false);
        expect(res.explicacion).toBe("Esta neurona aún no se ha identificado como nodo.");
    });

    it("id vacío → encontrada:false, botones vacíos, explicación de no identificada", () => {
        const res = botonesDeEstaNeurona(nodos, "", [], ahora);
        expect(res.encontrada).toBe(false);
        expect(res.explicacion).toBe("Esta neurona aún no se ha identificado como nodo.");
    });

    it("id ausente en nodos → encontrada:false, explicación de no aparece en el enjambre", () => {
        const res = botonesDeEstaNeurona(nodos, "nodo-inexistente", [], ahora);
        expect(res.encontrada).toBe(false);
        expect(res.nodo).toBeNull();
        expect(res.explicacion).toBe("Esta neurona todavía no aparece entre los nodos del enjambre.");
    });

    it("id presente con una orden pendiente → encontrada:true, botón desconectar desactivado por orden en curso", () => {
        const ordenes = [ordenBase({ accion: "desconectar", estado: "pendiente" })];
        const res = botonesDeEstaNeurona(nodos, "nodo-1", ordenes, ahora);
        expect(res.encontrada).toBe(true);
        expect(res.nodo).not.toBeNull();
        expect(res.explicacion).toBeNull();
        expect(res.botones.desconectar.habilitado).toBe(false);
        expect(res.botones.desconectar.etiqueta).toBe("Desconectando…");
        expect(res.botones.desconectar.explica).toContain("traspaso");
    });

    it("id con espacios alrededor → se recorta y encuentra el nodo", () => {
        const res = botonesDeEstaNeurona(nodos, "  nodo-1  ", [], ahora);
        expect(res.encontrada).toBe(true);
        expect(res.nodo?.nodo).toBe("nodo-1");
        expect(res.explicacion).toBeNull();
    });

    it("id con espacios y nodo ausente → encontrada:false", () => {
        const res = botonesDeEstaNeurona(nodos, "  nodo-x  ", [], ahora);
        expect(res.encontrada).toBe(false);
        expect(res.explicacion).toBe("Esta neurona todavía no aparece entre los nodos del enjambre.");
    });
});