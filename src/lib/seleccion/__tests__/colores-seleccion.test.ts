import { afterEach, describe, expect, it } from "vitest";
import {
    PALETA_SELECCION_USUARIOS,
    PREFERENCIA_SELECCION_DEFECTO,
    asignarColoresUnicos,
    colorSeleccionUsuario,
    contrasteRelativo,
    esColorSeleccionValido,
    estiloSeleccionUsuario,
    guardarPreferenciaSeleccion,
    hexDePreferencia,
    leerPreferenciaSeleccion,
    parsearColorSeleccion,
    resolverSeleccionVisible,
    textoSeleccionParaFondo,
} from "../colores-seleccion";

describe("colores-seleccion", () => {
    afterEach(() => {
        if (typeof window !== "undefined" && window.localStorage) {
            window.localStorage.clear();
        }
    });

    it("genera estilos RGBA accesibles y variables CSS válidas para ::selection", () => {
        const est = estiloSeleccionUsuario("#007FFF");
        expect(est.hex).toBe("#007FFF");
        expect(est.fondo).toBe("rgba(0, 127, 255, 0.42)");
        expect(est.texto).toBe("#FFFFFF");
        expect(est.cssVars["--selection-background"]).toBe("rgba(0, 127, 255, 0.42)");
        expect(est.cssVars["--selection-foreground"]).toBe("#FFFFFF");

        const claro = estiloSeleccionUsuario("#FFBF00");
        expect(claro.texto).toBe("#071019");
    });

    it("asigna colores deterministas y únicos sin colisiones en sesiones compartidas y transmisiones", () => {
        const participantes = [
            { id: "maggasukha", nombre: "Alex", colorPreferido: "#007FFF" },
            { id: "hermes", nombre: "Hermes", colorPreferido: "#007FFF" }, // colisión intencional
            { id: "nodo-oracle-a1", nombre: "Oracle A1" },
            { id: "maggabox", nombre: "Maggabox" },
            { id: "transmision-canal-1", nombre: "Transmisión 1" },
            { id: "invitado-1", nombre: "Invitado 1" },
        ];
        const asignados = asignarColoresUnicos(participantes);
        const colores = Object.values(asignados).map((u) => u.hex);
        expect(colores).toHaveLength(participantes.length);
        expect(new Set(colores).size).toBe(participantes.length);
        expect(asignados.maggasukha.hex).toBe("#007FFF");
        expect(asignados.hermes.hex).not.toBe("#007FFF");
    });

    it("soporta salas con más usuarios que la paleta base sin repetir colores", () => {
        const muchos = Array.from({ length: PALETA_SELECCION_USUARIOS.length + 6 }, (_, i) => ({
            id: `usuario-${i + 1}`,
            nombre: `Usuario ${i + 1}`,
        }));
        const asignados = asignarColoresUnicos(muchos);
        const colores = Object.values(asignados).map((u) => u.hex);
        expect(new Set(colores).size).toBe(muchos.length);
    });

    it("persiste y lee preferencias de selección en localStorage / Storage", () => {
        const mapa = new Map<string, string>();
        const almacen = {
            getItem: (k: string) => mapa.get(k) ?? null,
            setItem: (k: string, v: string) => {
                mapa.set(k, v);
            },
        };
        expect(leerPreferenciaSeleccion(almacen)).toEqual(PREFERENCIA_SELECCION_DEFECTO);
        guardarPreferenciaSeleccion(
            {
                colorId: "horizon",
                hexPersonalizado: "#10B981",
                unicidadCompartida: true,
            },
            almacen,
        );
        const leida = leerPreferenciaSeleccion(almacen);
        expect(leida.colorId).toBe("horizon");
        expect(hexDePreferencia(leida)).toBe("#10B981");
        expect(colorSeleccionUsuario("maggasukha", leida).hex).toBe("#10B981");
    });
});

describe("selección visible (SEL1128A)", () => {
    it("rechaza vacío, transparente y valores no pintables", () => {
        expect(esColorSeleccionValido("")).toBe(false);
        expect(esColorSeleccionValido("   ")).toBe(false);
        expect(esColorSeleccionValido("transparent")).toBe(false);
        expect(esColorSeleccionValido("rgba(0, 127, 255, 0)")).toBe(false);
        expect(esColorSeleccionValido("no-es-un-color")).toBe(false);
        expect(esColorSeleccionValido("#007FFF")).toBe(true);
        expect(esColorSeleccionValido("rgba(0, 127, 255, 0.85)")).toBe(true);
    });

    it("lee hex de 3, 6 y 8 dígitos y rgb/rgba con porcentajes", () => {
        expect(parsearColorSeleccion("#0af")).toEqual({ r: 0, g: 170, b: 255, a: 1 });
        expect(parsearColorSeleccion("#007FFF80")?.a).toBeCloseTo(0.5, 1);
        expect(parsearColorSeleccion("rgb(0, 127, 255)")).toEqual({ r: 0, g: 127, b: 255, a: 1 });
        expect(parsearColorSeleccion("rgba(100%, 0%, 0%, 50%)")).toEqual({
            r: 255,
            g: 0,
            b: 0,
            a: 0.5,
        });
    });

    it("garantiza al menos 3:1 contra fondos claros, oscuros y de cristal", () => {
        const claros = resolverSeleccionVisible("", "#FFFFFF");
        const oscuros = resolverSeleccionVisible("transparent", "#0B1020");
        const cristal = resolverSeleccionVisible("rgba(255, 255, 255, 0.06)", "#101826");

        for (const par of [claros, oscuros, cristal]) {
            expect(par.contraste).toBeGreaterThanOrEqual(3);
            expect(par.contrasteTexto).toBeGreaterThanOrEqual(3);
            expect(par.texto === "#FFFFFF" || par.texto === "#071019").toBe(true);
        }
    });

    it("respeta un color válido que ya contrasta y sustituye el que se confunde con el fondo", () => {
        const valido = resolverSeleccionVisible("#007FFF", "#FFFFFF");
        expect(valido.fondo).toBe("rgb(0, 127, 255)");
        expect(valido.contraste).toBeGreaterThanOrEqual(3);

        const confundido = resolverSeleccionVisible("rgba(255, 255, 255, 0.9)", "#FFFFFF");
        expect(confundido.fondo).not.toContain("255, 255, 255");
        expect(confundido.contraste).toBeGreaterThanOrEqual(3);
    });

    it("elige tinta oscura sobre fondos claros y blanca sobre oscuros", () => {
        expect(textoSeleccionParaFondo("#FFBF00")).toBe("#071019");
        expect(textoSeleccionParaFondo("#0B1020")).toBe("#FFFFFF");
        expect(contrasteRelativo("#000000", "#FFFFFF")).toBeCloseTo(21, 0);
    });
});
