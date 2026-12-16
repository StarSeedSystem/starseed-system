import { describe, expect, test } from "vitest";
import type { SesionBase } from "../rama-sesion";
import { nombreDeCopia, puedeRamificar, ramificar, esRamaDe } from "../rama-sesion";

const crearSesionBase = (
    id = "sesion-1",
    nombre = "Mi Sesión",
    anfitrion = "maggasukha",
    miembros: string[] = ["maggasukha", "otro"],
    contenido: unknown = {},
    version = 1,
): SesionBase => ({
    id,
    nombre,
    anfitrion,
    miembros,
    contenido,
    version,
});

describe("rama-sesion", () => {
    describe("SesionBase interface", () => {
        test("es un tipo exportado y usable", () => {
            const s: SesionBase = crearSesionBase();
            expect(s.id).toBe("sesion-1");
            expect(s.nombre).toBe("Mi Sesión");
            expect(s.anfitrion).toBe("maggasukha");
            expect(s.miembros).toEqual(["maggasukha", "otro"]);
            expect(s.version).toBe(1);
        });
    });

    describe("nombreDeCopia", () => {
        test("devuelve 'X (copia)' cuando no hay existentes", () => {
            expect(nombreDeCopia("Test", [])).toBe("Test (copia)");
        });

        test("incrementa el contador cuando 'X (copia)' ya existe", () => {
            const existentes = ["Test (copia)", "Test (copia 2)"];
            expect(nombreDeCopia("Test", existentes)).toBe("Test (copia 3)");
        });

        test("maneja nombres con paréntesis existentes", () => {
            const existentes = ["Test (copia)", "Test (copia 2)"];
            expect(nombreDeCopia("Test", existentes)).toBe("Test (copia 3)");
        });
    });

    describe("puedeRamificar", () => {
        test("miembro con lectura puede ramificar", () => {
            const s = crearSesionBase();
            const result = puedeRamificar(s, "maggasukha", { lectura: true, copiar: false });
            expect(result.ok).toBe(true);
        });

        test("no miembro con permiso.copiar puede ramificar", () => {
            const s = crearSesionBase("origen", "Sesión", "a", ["b"]);
            const result = puedeRamificar(s, "c", { lectura: true, copiar: true });
            expect(result.ok).toBe(true);
        });

        test("no miembro sin permiso.copiar no puede ramificar", () => {
            const s = crearSesionBase("origen", "Sesión", "a", ["b"]);
            const result = puedeRamificar(s, "c", { lectura: true, copiar: false });
            expect(result.ok).toBe(false);
            expect(result.motivo).toBe("No tienes permiso para copiar esta sesión.");
        });

        test("si no tiene lectura, devuelve motivo", () => {
            const s = crearSesionBase();
            const result = puedeRamificar(s, "desconocido", { lectura: false, copiar: true });
            expect(result.ok).toBe(false);
            expect(result.motivo).toBe("No tienes acceso a esta sesión.");
        });
    });

    describe("ramificar", () => {
        test("crea una rama con copia profunda del contenido", () => {
            const s = crearSesionBase("origen-1", "Sesión Original", "anfitrion", ["a", "b"], { datos: "importantes" }, 3);
            const r = ramificar(s, "rama-1", "nuevo-anfitrion", "solo-yo");
            expect(r.id).toBe("rama-1");
            expect(r.anfitrion).toBe("nuevo-anfitrion");
            expect(r.nombre).toBe("Sesión Original (copia)");
            expect(r.version).toBe(1);
            expect(r.ramaDe).toEqual({ sesionId: "origen-1", versionOrigen: 3 });
            expect(r.miembros).toEqual(["nuevo-anfitrion"]);
        });

        test("modo 'mismos-miembros' mantiene miembros con nuevo anfitrion primero", () => {
            const s = crearSesionBase("origen-1", "Sesión", "antiguo", ["ana", "beto", "carla"]);
            const r = ramificar(s, "rama-2", "beto", "mismos-miembros");
            expect(r.miembros).toEqual(["beto", "ana", "carla"]);
        });

        test("lanza error cuando el contenido no es clonable", () => {
            const contenidoNoClonable: Record<string, unknown> = {};
            contenidoNoClonable.funcion = function () {};
            Object.defineProperty(contenidoNoClonable, "simbolo", {
                value: Symbol("test"),
                enumerable: false,
            });
            const s = crearSesionBase("origen-1", "Sesión", "a", ["b"], contenidoNoClonable, 1);
            expect(() => ramificar(s, "rama-1", "c", "solo-yo")).toThrow("Contenido no copiable");
        });

        test("el original no cambia (no mutes)", () => {
            const contenidoOriginal = { datos: "origen" };
            const s = crearSesionBase("origen-1", "Sesión", "antiguo", ["x"], contenidoOriginal, 5);
            ramificar(s, "rama-1", "nuevo", "solo-yo");
            expect(s.contenido).toBe(contenidoOriginal);
        });

        test("el contenido de la rama es independiente del original", () => {
            const contenidoOriginal = { datos: "origen", numeros: [1, 2, 3] };
            const s = crearSesionBase("origen-1", "Sesión", "a", ["b"], contenidoOriginal, 1);
            const r = ramificar(s, "rama-1", "c", "solo-yo");
            (r.contenido as { datos: string; numeros: number[] }).datos = "rama";
            (r.contenido as { datos: string; numeros: number[] }).numeros.push(4);
            expect((s.contenido as { datos: string; numeros: number[] }).datos).toBe("origen");
            expect((s.contenido as { datos: string; numeros: number[] }).numeros).toEqual([1, 2, 3]);
        });

        test("funciona con contenido primitivo", () => {
            const s = crearSesionBase("origen-1", "Sesión", "a", ["b"], "texto simple", 1);
            const r = ramificar(s, "rama-1", "c", "solo-yo");
            expect(r.contenido).toBe("texto simple");
        });

        test("funciona con arrays", () => {
            const s = crearSesionBase("origen-1", "Sesión", "a", ["b"], [1, 2, 3], 1);
            const r = ramificar(s, "rama-1", "c", "solo-yo");
            (r.contenido as number[]).push(4);
            expect((s.contenido as number[]).length).toBe(3);
            expect((r.contenido as number[]).length).toBe(4);
        });
    });

    describe("esRamaDe", () => {
        test("detecta si una sesión es rama de otra", () => {
            const original = crearSesionBase("origen-1", "Sesión", "a", ["b"]);
            const rama = ramificar(original, "rama-1", "c", "solo-yo");
            const noRama = crearSesionBase("otro", "Sesión", "x", ["y"]);
            expect(esRamaDe(rama, original)).toBe(true);
            expect(esRamaDe(noRama, original)).toBe(false);
        });

        test("false cuando ramaDe es undefined", () => {
            const s = crearSesionBase("x", "Sesión", "a");
            const o = crearSesionBase("y", "Sesión", "b");
            expect(esRamaDe(s, o)).toBe(false);
        });

        test("false cuando el id no coincide", () => {
            const original = crearSesionBase("origen-1", "Sesión", "a", ["b"]);
            const rama = crearSesionBase("rama-1", "Sesión (copia)", "c", ["d"], {}, 1);
            rama.ramaDe = { sesionId: "otro-id", versionOrigen: 1 };
            expect(esRamaDe(rama, original)).toBe(false);
        });

        test("false cuando la versionOrigen no coincide", () => {
            const original = crearSesionBase("origen-1", "Sesión", "a", ["b"], {}, 5);
            const rama = ramificar(original, "rama-1", "c", "solo-yo");
            const otroOriginal = crearSesionBase("origen-2", "Sesión", "a", ["b"], {}, 9);
            expect(esRamaDe(rama, otroOriginal)).toBe(false);
        });
    });
});