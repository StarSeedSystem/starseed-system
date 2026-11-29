import { describe, expect, it } from "vitest";
import {
    accionesDisponibles,
    etiquetaAccion,
    extractoSeleccion,
    posicionMenuSeleccion,
    rutaNavegadorConBusqueda,
    textoParaGuardar,
    textoSeleccionUtil,
    urlBusquedaNavegador,
} from "../acciones-seleccion";

describe("acciones-seleccion", () => {
    it("con texto y campo editable ofrece copiar, cortar, pegar y todo lo de lectura", () => {
        const acciones = accionesDisponibles({ texto: "  hola mundo  ", esEditable: true });
        expect(acciones).toContain("copiar");
        expect(acciones).toContain("cortar");
        expect(acciones).toContain("pegar");
        expect(acciones).toContain("seleccionar-todo");
        expect(acciones).toContain("guardar-biblioteca");
        expect(acciones).toContain("compartir");
        expect(acciones).toContain("conversar-astraura");
        expect(acciones).toContain("investigar-navegador");
        expect(acciones).toContain("mas");
    });

    it("fuera de un campo editable no ofrece cortar ni pegar, pero sí copiar y el resto", () => {
        const acciones = accionesDisponibles({ texto: "una publicación", esEditable: false });
        expect(acciones).not.toContain("cortar");
        expect(acciones).not.toContain("pegar");
        expect(acciones).toContain("copiar");
        expect(acciones).toContain("guardar-biblioteca");
        expect(acciones).toContain("investigar-navegador");
    });

    it("sin texto solo queda seleccionar todo (y pegar si el campo es editable)", () => {
        expect(accionesDisponibles({ texto: "   ", esEditable: false })).toEqual(["seleccionar-todo"]);
        expect(accionesDisponibles({ texto: "", esEditable: true })).toEqual([
            "pegar",
            "seleccionar-todo",
        ]);
    });

    it("no repite acciones y conserva etiquetas en español", () => {
        const acciones = accionesDisponibles({ texto: "texto", esEditable: true });
        expect(new Set(acciones).size).toBe(acciones.length);
        expect(etiquetaAccion("copiar")).toBe("Copiar");
        expect(etiquetaAccion("guardar-biblioteca")).toBe("Guardar en Biblioteca");
        expect(etiquetaAccion("conversar-astraura")).toBe("Conversar con Astraura");
    });

    it("normaliza el texto y lo recorta para guardar o titular", () => {
        expect(textoSeleccionUtil("  hola\u00a0mundo \n")).toBe("hola mundo");
        expect(extractoSeleccion("una frase\ncon salto", 10)).toBe("una frase…");
        expect(textoParaGuardar("x".repeat(50), 10)).toBe("x".repeat(10));
    });

    it("construye la búsqueda del navegador con la consulta codificada", () => {
        expect(urlBusquedaNavegador("flor de la vida")).toBe(
            "https://duckduckgo.com/?q=flor%20de%20la%20vida",
        );
        expect(rutaNavegadorConBusqueda("a&b")).toBe(
            `/navegador?url=${encodeURIComponent("https://duckduckgo.com/?q=a%26b")}`,
        );
    });

    it("coloca el menú encima de la selección, debajo si no cabe y sin salirse de la vista", () => {
        const vista = { ancho: 400, alto: 800 };
        const menu = { ancho: 320, alto: 44 };

        const encima = posicionMenuSeleccion(
            { left: 100, top: 300, right: 200, bottom: 320, width: 100, height: 20 },
            vista,
            menu,
        );
        expect(encima.colocacion).toBe("arriba");
        expect(encima.arriba).toBe(248);

        const debajo = posicionMenuSeleccion(
            { left: 100, top: 20, right: 200, bottom: 40, width: 100, height: 20 },
            vista,
            menu,
        );
        expect(debajo.colocacion).toBe("abajo");
        expect(debajo.arriba).toBe(48);

        const pegado = posicionMenuSeleccion(
            { left: -200, top: 300, right: 250, bottom: 320, width: 450, height: 20 },
            vista,
            menu,
        );
        expect(pegado.izquierda).toBe(8);
    });
});
