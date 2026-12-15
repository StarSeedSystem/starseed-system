import { describe, it, expect } from "vitest";
import {
    pendientes,
    marcarRevisada,
    marcarVariasRevisadas,
    marcadoresDe,
    editarYRevisar,
    avance,
    puedeCompartirComoRevisado,
    PaqueteIdiomaRevisable
} from "../revision";

function crearPaquete(): PaqueteIdiomaRevisable {
    return {
        formato: "starseed-idioma",
        version: 1,
        codigo: "en",
        nombre: "Inglés",
        dir: "ltr",
        autor: { nombre: "Test" },
        creado: "2026-12-15T00:00:00Z",
        revisado: { estado: "automatico" },
        licencia: "MIT",
        base: "es",
        entradas: {
            "hola": "hello {nombre}",
            "adios": "goodbye %s"
        },
        hash: "123"
    };
}

describe("pendientes", () => {
    it("debe listar claves pendientes", () => {
        const p = crearPaquete();
        expect(pendientes(p)).toEqual(["adios", "hola"]);
    });

    it("retorna claves ordenadas alfabéticamente", () => {
        const p = crearPaquete();
        const resultado = pendientes(p);
        expect(resultado).toEqual(resultado.slice().sort());
    });
});

describe("marcarRevisada", () => {
    it("marca una clave como revisada", () => {
        const p = crearPaquete();
        const r = marcarRevisada(p, "hola", "admin", 100);
        expect(r.revisiones?.["hola"]).toEqual({ estado: "revisado", por: "admin", fecha: 100 });
    });

    it("no modifica el paquete original", () => {
        const p = crearPaquete();
        marcarRevisada(p, "hola", "admin", 100);
        expect(p.revisiones).toBeUndefined();
    });

    it("retorna el paquete igual si la clave no existe", () => {
        const p = crearPaquete();
        const r = marcarRevisada(p, "nobody", "admin", 100);
        expect(r).toBe(p);
    });
});

describe("marcarVariasRevisadas", () => {
    it("marca múltiples claves como revisadas", () => {
        const p = crearPaquete();
        const r = marcarVariasRevisadas(p, ["hola", "adios"] as const, "admin", 100);
        expect(r.revisiones?.["hola"]).toEqual({ estado: "revisado", por: "admin", fecha: 100 });
        expect(r.revisiones?.["adios"]).toEqual({ estado: "revisado", por: "admin", fecha: 100 });
    });
});

describe("marcadoresDe", () => {
    it("extrae marcadores de variable ordenados sin repetir", () => {
        expect(marcadoresDe("Hola {n}, {n} y %s")).toEqual(["%s", "{n}"]);
    });

    it("retorna array vacío si no hay marcadores", () => {
        expect(marcadoresDe("Hola mundo")).toEqual([]);
    });
});

describe("editarYRevisar", () => {
    it("cambia el texto y lo marca revisado", () => {
        const p = crearPaquete();
        const r = editarYRevisar(p, "hola", "hi {nombre}", "admin", 100);
        expect(r.entradas["hola"]).toBe("hi {nombre}");
        expect(r.revisiones?.["hola"]?.estado).toBe("revisado");
    });

    it("lanza error si los marcadores no coinciden", () => {
        const p = crearPaquete();
        expect(() => editarYRevisar(p, "hola", "hi %s", "admin", 100)).toThrow("Los marcadores no coinciden: hola");
    });

    it("no modifica el paquete original", () => {
        const p = crearPaquete();
        editarYRevisar(p, "hola", "hi {nombre}", "admin", 100);
        expect(p.entradas["hola"]).toBe("hello {nombre}");
    });

    it("retorna el paquete igual si la clave no existe", () => {
        const p = crearPaquete();
        const r = editarYRevisar(p, "nobody", "text", "admin", 100);
        expect(r).toBe(p);
    });

    it("marca automatico si texto cambiado y revisado por otra persona", () => {
        const p = crearPaquete();
        p.revisiones = { hola: { estado: "revisado", por: "otro", fecha: 50 } };
        const r = editarYRevisar(p, "hola", "hello {nombre}", "admin", 100);
        expect(r.revisiones?.["hola"]?.estado).toBe("automatico");
    });
});

describe("avance", () => {
    it("cuenta total y revisadas correctamente", () => {
        const p = crearPaquete();
        p.revisiones = { hola: { estado: "revisado", por: "admin", fecha: 1 } };
        const a = avance(p);
        expect(a).toEqual({ total: 2, revisadas: 1, porcentaje: 50 });
    });

    it("retorna 0 para paquete vacío", () => {
        const p = crearPaquete();
        p.entradas = {};
        expect(avance(p)).toEqual({ total: 0, revisadas: 0, porcentaje: 0 });
    });
});

describe("puedeCompartirComoRevisado", () => {
    it("retorna true cuando el avance es 100", () => {
        const p = crearPaquete();
        p.revisiones = { hola: { estado: "revisado" }, adios: { estado: "revisado" } };
        expect(puedeCompartirComoRevisado(p)).toBe(true);
    });

    it("retorna false cuando el avance es menor", () => {
        const p = crearPaquete();
        expect(puedeCompartirComoRevisado(p)).toBe(false);
    });

    it("permite umbral personalizado", () => {
        const p = crearPaquete();
        p.revisiones = { hola: { estado: "revisado" } };
        expect(puedeCompartirComoRevisado(p, 50)).toBe(true);
    });
});
