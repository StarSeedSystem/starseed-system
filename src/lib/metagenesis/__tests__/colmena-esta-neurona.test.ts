import { describe, it, expect } from "vitest";
import { botonesDeEstaNeurona } from "../colmena-tarjeta";
import type { NodoVista, OrdenVista } from "../remoto-nodos";

function nodoBase(id: string, overrides: Partial<NodoVista> = {}): NodoVista {
    return {
        nodo: id,
        medio: "mac",
        etiqueta: "Mac de desarrollo",
        modo: "real",
        vivo: true,
        lider: false,
        hace_ms: 1000,
        puntos: 0,
        orquestadores: [],
        caidos: [],
        disco_gb: 100,
        ram_libre_mb: 8000,
        trabajo: {},
        enCurso: [],
        contenedor: null,
        desconectando: false,
        relevo: false,
        informaTrabajo: true,
        ...overrides,
    };
}

function ordenBase(accion: string, para: string, overrides: Partial<OrdenVista> = {}): OrdenVista {
    return {
        clave: `nonce-${accion}-${para}`,
        accion,
        para,
        t: Date.now() - 1000,
        estado: "pendiente",
        resultado: "",
        nodo: null,
        ...overrides,
    };
}

describe("botonesDeEstaNeurona", () => {
    const ahora = Date.now();

    it("idLocal nulo → encontrada:false, botones vacíos, explicación", () => {
        const nodos = [nodoBase("nodo-1")];
        const ordenes: OrdenVista[] = [];

        const resultado = botonesDeEstaNeurona(nodos, null, ordenes, ahora);

        expect(resultado.encontrada).toBe(false);
        expect(resultado.nodo).toBeNull();
        expect(resultado.botones.desconectar.visible).toBe(false);
        expect(resultado.botones.contenedor.visible).toBe(false);
        expect(resultado.explicacion).toBe("Esta neurona aún no se ha identificado como nodo.");
    });

    it("idLocal vacío → encontrada:false, botones vacíos, explicación", () => {
        const nodos = [nodoBase("nodo-1")];
        const ordenes: OrdenVista[] = [];

        const resultado = botonesDeEstaNeurona(nodos, "", ordenes, ahora);

        expect(resultado.encontrada).toBe(false);
        expect(resultado.nodo).toBeNull();
        expect(resultado.botones.desconectar.visible).toBe(false);
        expect(resultado.botones.contenedor.visible).toBe(false);
        expect(resultado.explicacion).toBe("Esta neurona aún no se ha identificado como nodo.");
    });

    it("idLocal con espacios → se recortan antes de comparar", () => {
        const nodos = [nodoBase("nodo-1")];
        const ordenes: OrdenVista[] = [];

        const resultado = botonesDeEstaNeurona(nodos, "  nodo-1  ", ordenes, ahora);

        expect(resultado.encontrada).toBe(true);
        expect(resultado.nodo?.nodo).toBe("nodo-1");
        expect(resultado.explicacion).toBeNull();
    });

    it("idLocal ausente en nodos → encontrada:false, explicación", () => {
        const nodos = [nodoBase("nodo-1"), nodoBase("nodo-2")];
        const ordenes: OrdenVista[] = [];

        const resultado = botonesDeEstaNeurona(nodos, "nodo-3", ordenes, ahora);

        expect(resultado.encontrada).toBe(false);
        expect(resultado.nodo).toBeNull();
        expect(resultado.botones.desconectar.visible).toBe(false);
        expect(resultado.botones.contenedor.visible).toBe(false);
        expect(resultado.explicacion).toBe("Esta neurona todavía no aparece entre los nodos del enjambre.");
    });

    it("idLocal presente con una orden pendiente → botones reflejan 'en curso'", () => {
        const nodos = [nodoBase("nodo-1")];
        const ordenes = [ordenBase("desconectar", "nodo-1")];

        const resultado = botonesDeEstaNeurona(nodos, "nodo-1", ordenes, ahora);

        expect(resultado.encontrada).toBe(true);
        expect(resultado.nodo?.nodo).toBe("nodo-1");
        expect(resultado.explicacion).toBeNull();
        expect(resultado.botones.desconectar.visible).toBe(true);
        expect(resultado.botones.desconectar.habilitado).toBe(false);
    });

    it("solo se filtran las órdenes cuyo destino coincide con idLocal", () => {
        const nodos = [nodoBase("nodo-1"), nodoBase("nodo-2")];
        const ordenes = [
            ordenBase("desconectar", "nodo-1"),
            ordenBase("contenedor", "nodo-2"),
        ];

        const resultado = botonesDeEstaNeurona(nodos, "nodo-1", ordenes, ahora);

        expect(resultado.encontrada).toBe(true);
        expect(resultado.botones.desconectar.habilitado).toBe(false);
        expect(resultado.botones.contenedor.habilitado).toBe(true);
    });
});