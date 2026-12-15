import { describe, expect, it } from "vitest";
import { TOPE_PESTANAS, VACIO, abrir, activar, cerrar, leer, reordenar, serializar } from "../pestanas-abiertas";

const estadoCon = (rutas: string[], activa: string) => ({ abiertas: rutas.map((ruta) => ({ ruta, nombre: ruta })), activa });

describe("abrir", () => {
    it("añade una pestaña nueva y la activa", () => {
        const estado = abrir(VACIO, "src/lib/canales/canales.ts");

        expect(estado.abiertas).toEqual([
            { ruta: "src/lib/canales/canales.ts", nombre: "canales.ts" },
        ]);
        expect(estado.activa).toBe("src/lib/canales/canales.ts");
    });

    it("activa una pestaña ya abierta sin duplicarla", () => {
        const estado = {
            abiertas: [
                { ruta: "a.ts", nombre: "a.ts" },
                { ruta: "b.ts", nombre: "b.ts" },
            ],
            activa: "b.ts",
        };

        const resultado = abrir(estado, "a.ts");

        expect(resultado.abiertas).toHaveLength(2);
        expect(resultado.activa).toBe("a.ts");
    });

    it("conserva ocho pestañas y cierra la más antigua que no sea la activa", () => {
        const rutas = Array.from({ length: 9 }, (_, indice) => `src/${indice + 1}.ts`);
        const estado = rutas.reduce((actual, ruta) => abrir(actual, ruta), VACIO);

        expect(estado.abiertas).toHaveLength(TOPE_PESTANAS);
        expect(estado.abiertas.map((pestana) => pestana.ruta)).toEqual(rutas.slice(1));
        expect(estado.activa).toBe("src/9.ts");
    });

    it("ignora rutas vacías, absolutas, con «..» o demasiado largas", () => {
        const estado = { abiertas: [{ ruta: "a.ts", nombre: "a.ts" }], activa: "a.ts" };

        for (const ruta of ["", "/etc/passwd", "src/../x", "a".repeat(601)]) {
            expect(abrir(estado, ruta)).toBe(estado);
        }
        expect(estado.abiertas).toHaveLength(1);
    });
});

describe("cerrar", () => {
    it("quita la pestaña y activa a la vecina de la derecha", () => {
        const resultado = cerrar(estadoCon(["a.ts", "b.ts", "c.ts"], "b.ts"), "b.ts");

        expect(resultado.abiertas.map((pestana) => pestana.ruta)).toEqual(["a.ts", "c.ts"]);
        expect(resultado.activa).toBe("c.ts");
    });

    it("usa la izquierda al cerrar la última y null si era la única", () => {
        expect(cerrar(estadoCon(["a.ts", "b.ts"], "b.ts"), "b.ts").activa).toBe("a.ts");
        expect(cerrar(estadoCon(["a.ts"], "a.ts"), "a.ts").activa).toBeNull();
    });

    it("mantiene la activa si cierra otra y no cambia si no existe", () => {
        const estado = estadoCon(["a.ts", "b.ts"], "b.ts");

        expect(cerrar(estado, "a.ts").activa).toBe("b.ts");
        expect(cerrar(estado, "z.ts")).toBe(estado);
    });
});

describe("activar y reordenar", () => {
    it("activa solo si la pestaña existe", () => {
        const estado = estadoCon(["a.ts", "b.ts"], "a.ts");

        expect(activar(estado, "b.ts").activa).toBe("b.ts");
        expect(activar(estado, "z.ts")).toBe(estado);
    });

    it("mueve una pestaña sin cambiar la activa y rechaza índices fuera de rango", () => {
        const estado = estadoCon(["a.ts", "b.ts", "c.ts"], "c.ts");

        expect(reordenar(estado, 0, 2).abiertas.map((pestana) => pestana.ruta)).toEqual(["b.ts", "c.ts", "a.ts"]);
        expect(reordenar(estado, -1, 1)).toBe(estado);
        expect(reordenar(estado, 0, 3)).toBe(estado);
    });
});

describe("serializar y leer", () => {
    it("usa un formato versionado y conserva el estado", () => {
        const estado = estadoCon(["a.ts", "b.ts"], "b.ts");

        expect(JSON.parse(serializar(estado))).toEqual({ v: 1, abiertas: estado.abiertas, activa: "b.ts" });
        expect(leer(serializar(estado))).toEqual(estado);
    });

    it("descarta texto roto, versión distinta y rutas inválidas o duplicadas", () => {
        expect(leer("{")).toEqual(VACIO);
        expect(leer(JSON.stringify({ v: 2, abiertas: [], activa: null }))).toEqual(VACIO);
        const resultado = leer(JSON.stringify({ v: 1, abiertas: [{ ruta: "a.ts", nombre: "a.ts" }, { ruta: "../x", nombre: "x" }, { ruta: "a.ts", nombre: "a.ts" }, { ruta: "b.ts", nombre: "b.ts" }], activa: "../x" }));

        expect(resultado.abiertas.map((pestana) => pestana.ruta)).toEqual(["a.ts", "b.ts"]);
        expect(resultado.activa).toBe("b.ts");
    });
});

describe("inmutabilidad", () => {
    it("no modifica el estado recibido", () => {
        const estado = estadoCon(["a.ts", "b.ts"], "a.ts");
        const copia = JSON.parse(JSON.stringify(estado));

        abrir(estado, "c.ts"); cerrar(estado, "a.ts"); activar(estado, "b.ts"); reordenar(estado, 0, 1);
        expect(estado).toEqual(copia);
    });
});
