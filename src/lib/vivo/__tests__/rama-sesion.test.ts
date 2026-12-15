import { describe, expect, it } from "vitest";
import {
    ramificar,
    esRamaDe,
    puedeRamificar,
    nombreDeCopia,
    type SesionBase,
} from "@/lib/vivo/rama-sesion";

function crearSesionBase(overrides: Partial<SesionBase> = {}): SesionBase {
    return {
        id: "sesion-1",
        nombre: "Sesión original",
        anfitrion: "ana",
        miembros: ["ana", "juan", "pedro"],
        contenido: { trazos: [], notas: ["nota 1"] },
        version: 3,
        ...overrides,
    };
}

describe("ramificar", () => {
    it("crea una rama con copia profunda del contenido", () => {
        const original = crearSesionBase();
        const rama = ramificar(original, "sesion-2", "juan", "solo-yo");

        expect(rama.id).toBe("sesion-2");
        expect(rama.nombre).toBe("Sesión original (copia)");
        expect(rama.anfitrion).toBe("juan");
        expect(rama.miembros).toEqual(["juan"]);
        expect(rama.version).toBe(1);
        expect(rama.ramaDe).toEqual({ sesionId: "sesion-1", versionOrigen: 3 });
        expect(rama.contenido).toEqual(original.contenido);
        expect(rama.contenido).not.toBe(original.contenido);
    });

    it("modo 'mismos-miembros' mantiene la lista original sin duplicados con quien primero", () => {
        const original = crearSesionBase({ miembros: ["ana", "juan", "pedro"] });
        const rama = ramificar(original, "sesion-2", "pedro", "mismos-miembros");

        expect(rama.miembros).toEqual(["pedro", "ana", "juan"]);
    });

    it("modo 'mismos-miembros' elimina duplicados si quien ya está en la lista", () => {
        const original = crearSesionBase({ miembros: ["ana", "juan", "pedro"] });
        const rama = ramificar(original, "sesion-2", "ana", "mismos-miembros");

        expect(rama.miembros).toEqual(["ana", "juan", "pedro"]);
    });

    it("el original no se modifica (no muta)", () => {
        const original = crearSesionBase({ nombre: "Original", version: 2 });
        const originalNombre = original.nombre;
        const originalVersion = original.version;

        ramificar(original, "sesion-2", "juan", "solo-yo");

        expect(original.nombre).toBe(originalNombre);
        expect(original.version).toBe(originalVersion);
    });

    it("lanza Error 'Contenido no copiable' si el contenido no es clonable", () => {
        const original = crearSesionBase({
            contenido: new WeakMap(),
        });

        expect(() => ramificar(original, "sesion-2", "juan", "solo-yo")).toThrow(
            "Contenido no copiable"
        );
    });

    it("lanza Error 'Contenido no copiable' para funciones", () => {
        const original = crearSesionBase({
            contenido: () => "hola",
        });

        expect(() => ramificar(original, "sesion-2", "juan", "solo-yo")).toThrow(
            "Contenido no copiable"
        );
    });

    it("lanza Error 'Contenido no copiable' para símbolos", () => {
        const original = crearSesionBase({
            contenido: Symbol("test"),
        });

        expect(() => ramificar(original, "sesion-2", "juan", "solo-yo")).toThrow(
            "Contenido no copiable"
        );
    });

    it("copia correctamente arrays anidados", () => {
        const original = crearSesionBase({
            contenido: { matriz: [[1, 2], [3, 4]], items: ["a", "b"] },
        });
        const rama = ramificar(original, "sesion-2", "juan", "solo-yo");

        expect(rama.contenido).toEqual(original.contenido);
        (rama.contenido as { matriz: number[][] }).matriz[0].push(99);
        expect((original.contenido as { matriz: number[][] }).matriz[0]).toEqual([1, 2]);
    });

    it("copia correctamente objetos anidados", () => {
        const original = crearSesionBase({
            contenido: { config: { tema: "oscuro", idioma: "es" } },
        });
        const rama = ramificar(original, "sesion-2", "juan", "solo-yo");

        expect(rama.contenido).toEqual(original.contenido);
        (rama.contenido as { config: { tema: string } }).config.tema = "claro";
        expect((original.contenido as { config: { tema: string } }).config.tema).toBe("oscuro");
    });
});

describe("esRamaDe", () => {
    it("devuelve true si la sesión es rama de la original", () => {
        const original = crearSesionBase({ id: "sesion-1", version: 3 });
        const rama = { ...crearSesionBase(), id: "sesion-2", ramaDe: { sesionId: "sesion-1", versionOrigen: 3 } };

        expect(esRamaDe(rama, original)).toBe(true);
    });

    it("devuelve false si ramaDe no coincide con el id de la original", () => {
        const original = crearSesionBase({ id: "sesion-1", version: 3 });
        const rama = { ...crearSesionBase(), id: "sesion-2", ramaDe: { sesionId: "otra-sesion", versionOrigen: 1 } };

        expect(esRamaDe(rama, original)).toBe(false);
    });

    it("devuelve false si ramaDe no coincide con la versión de la original", () => {
        const original = crearSesionBase({ id: "sesion-1", version: 3 });
        const rama = { ...crearSesionBase(), id: "sesion-2", ramaDe: { sesionId: "sesion-1", versionOrigen: 2 } };

        expect(esRamaDe(rama, original)).toBe(false);
    });

    it("devuelve false si la sesión no tiene ramaDe", () => {
        const original = crearSesionBase({ id: "sesion-1", version: 3 });
        const otra = crearSesionBase({ id: "sesion-2" });

        expect(esRamaDe(otra, original)).toBe(false);
    });

    it("devuelve false si ramaDe es undefined", () => {
        const original = crearSesionBase({ id: "sesion-1", version: 3 });
        const sinRama = crearSesionBase({ id: "sesion-2" });
        delete sinRama.ramaDe;

        expect(esRamaDe(sinRama, original)).toBe(false);
    });
});

describe("puedeRamificar", () => {
    it("permite ramificar si quien es miembro de la sesión", () => {
        const sesion = crearSesionBase({ miembros: ["ana", "juan"] });
        const resultado = puedeRamificar(sesion, "juan", { lectura: true, copiar: false });

        expect(resultado.ok).toBe(true);
        expect(resultado.motivo).toBeUndefined();
    });

    it("permite ramificar si quien tiene permiso de copiar aunque no sea miembro", () => {
        const sesion = crearSesionBase({ miembros: ["ana"] });
        const resultado = puedeRamificar(sesion, "juan", { lectura: true, copiar: true });

        expect(resultado.ok).toBe(true);
    });

    it("deniega si quien no es miembro y no tiene permiso de copiar", () => {
        const sesion = crearSesionBase({ miembros: ["ana"] });
        const resultado = puedeRamificar(sesion, "juan", { lectura: true, copiar: false });

        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No eres miembro de esta sesión y no tienes permiso para copiarla.");
    });

    it("deniega si no tiene permiso de lectura", () => {
        const sesion = crearSesionBase({ miembros: ["ana", "juan"] });
        const resultado = puedeRamificar(sesion, "juan", { lectura: false, copiar: true });

        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No tienes acceso a esta sesión.");
    });

    it("deniega si no tiene lectura ni es miembro", () => {
        const sesion = crearSesionBase({ miembros: ["ana"] });
        const resultado = puedeRamificar(sesion, "juan", { lectura: false, copiar: false });

        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No tienes acceso a esta sesión.");
    });
});

describe("nombreDeCopia", () => {
    it("devuelve 'X (copia)' si no hay colisiones", () => {
        expect(nombreDeCopia("Sesión", [])).toBe("Sesión (copia)");
    });

    it("devuelve 'X (copia 2)' si 'X (copia)' ya existe", () => {
        expect(nombreDeCopia("Sesión", ["Sesión (copia)"])).toBe("Sesión (copia 2)");
    });

    it("incrementa correctamente el número", () => {
        expect(nombreDeCopia("Sesión", ["Sesión (copia)", "Sesión (copia 2)"])).toBe("Sesión (copia 3)");
    });

    it("ignora nombres que no siguen el patrón", () => {
        expect(nombreDeCopia("Sesión", ["Otra cosa", "Sesión (copia)"])).toBe("Sesión (copia 2)");
    });

    it("maneja nombres con paréntesis en el original", () => {
        expect(nombreDeCopia("Sesión (final)", ["Sesión (final) (copia)"])).toBe("Sesión (final) (copia 2)");
    });

    it("devuelve 'X (copia)' si existentes está vacío", () => {
        expect(nombreDeCopia("Mi sesión", [])).toBe("Mi sesión (copia)");
    });
});
