import { describe, expect, it } from "vitest";
import {
    agruparAccionesSeleccion,
    construirAccionesSeleccion,
    normalizarTextoSeleccion,
    textoParaConsulta,
    tituloDesdeSeleccion,
    type ContextoSeleccion,
} from "../acciones-seleccion";

function contexto(parcial: Partial<ContextoSeleccion> = {}): ContextoSeleccion {
    return {
        texto: "La selección debe verse siempre",
        haySeleccion: true,
        editable: false,
        puedePegar: false,
        puedeCompartir: false,
        ...parcial,
    };
}

describe("acciones-seleccion · qué acciones salen según el contexto", () => {
    it("con texto y sin edición ofrece copiar, guardar, compartir, conversar e investigar", () => {
        const acciones = construirAccionesSeleccion(contexto());
        const ids = acciones.map((a) => a.id);

        expect(ids).toContain("copiar");
        expect(ids).toContain("guardar-biblioteca");
        expect(ids).toContain("compartir");
        expect(ids).toContain("conversar-astraura");
        expect(ids).toContain("investigar-navegador");
        expect(ids).not.toContain("cortar");
        expect(ids).not.toContain("pegar");
        expect(acciones.find((a) => a.id === "copiar")?.habilitada).toBe(true);
    });

    it("en un campo editable añade cortar y pegar según el portapapeles", () => {
        const sinPegar = construirAccionesSeleccion(contexto({ editable: true, puedePegar: false }));
        expect(sinPegar.find((a) => a.id === "cortar")?.habilitada).toBe(true);
        expect(sinPegar.find((a) => a.id === "pegar")?.habilitada).toBe(false);

        const conPegar = construirAccionesSeleccion(contexto({ editable: true, puedePegar: true }));
        expect(conPegar.find((a) => a.id === "pegar")?.habilitada).toBe(true);
    });

    it("sin texto deshabilita las acciones que lo necesitan pero deja seleccionar todo", () => {
        const acciones = construirAccionesSeleccion(
            contexto({ texto: "   ", haySeleccion: false }),
        );
        expect(acciones.find((a) => a.id === "copiar")?.habilitada).toBe(false);
        expect(acciones.find((a) => a.id === "guardar-biblioteca")?.habilitada).toBe(false);
        expect(acciones.find((a) => a.id === "seleccionar-todo")?.habilitada).toBe(true);
    });

    it("«Más» solo contiene acciones que existen de verdad (leer, nota y tarea)", () => {
        const { principales, mas } = agruparAccionesSeleccion(construirAccionesSeleccion(contexto()));
        expect(mas.map((a) => a.id)).toEqual(["leer-voz", "crear-nota", "crear-tarea"]);
        expect(principales.some((a) => a.id === "leer-voz")).toBe(false);
    });
});

describe("acciones-seleccion · texto normalizado", () => {
    it("colapsa espacios y recorta títulos largos", () => {
        expect(normalizarTextoSeleccion("  hola \n\n mundo  ")).toBe("hola mundo");
        const largo = "a".repeat(100);
        const titulo = tituloDesdeSeleccion(largo, 20);
        expect(titulo).toHaveLength(20);
        expect(titulo.endsWith("…")).toBe(true);
    });

    it("recorta la consulta para el navegador sin dejarla vacía", () => {
        expect(textoParaConsulta("  buscar   esto ", 100)).toBe("buscar esto");
        expect(textoParaConsulta("x".repeat(300), 50)).toHaveLength(50);
    });
});
