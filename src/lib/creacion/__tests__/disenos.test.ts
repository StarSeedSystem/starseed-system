import { describe, it, expect } from "vitest";
import {
    crearDiseno,
    editarDiseno,
    versionarDiseno,
    validarContraste,
    tokensACSS,
    aplicarDisenoA,
    esMismoDiseno,
    type Diseno,
    type TokensDiseno,
    type Recurso,
    type Vinculo,
} from "../disenos";

const tokensBase: TokensDiseno = {
    colores: { primario: "#3b82f6", secundario: "#10b981" },
    tipografias: { cuerpo: "Inter", heading: "Satoshi" },
    radios: { tarjeta: "0.5rem", borde: "0.25rem" },
    espaciado: { pequeno: "0.25rem", medio: "0.5rem", grande: "1rem" },
    sombras: { ligera: "0 1px 2px 0 rgb(0 0 0 / 0.05)", intensa: "0 4px 6px -1px rgb(0 0 0 / 0.1)" },
    movimiento: { fade: "0.2s ease-out", slide: "0.3s ease-out" },
};

const disenoBase: Diseno = {
    id: "test-diseno-1",
    nombre: "Test Design",
    tipo: "tema",
    tokens: tokensBase,
    referencias: [],
    vinculos: [],
    visibilidad: "privada",
    version: 1,
    autor: "test-author",
};

describe("disenos.ts - funciones puras de gestión de diseños", () => {
    it("crearDiseno crea un diseño con id, version 1 y autor asignados", () => {
        const creado = crearDiseno("Nuevo Tema", "tema", tokensBase, "alice");
        expect(creado.nombre).toBe("Nuevo Tema");
        expect(creado.tipo).toBe("tema");
        expect(creado.version).toBe(1);
        expect(creado.autor).toBe("alice");
        expect(typeof creado.id).toBe("string");
        expect(creado.id).toMatch(/^tema-/);
    });

    it("editarDiseno actualiza el diseño y incrementa la versión", () => {
        const editado = editarDiseno(disenoBase, { nombre: "Design Editado" });
        expect(editado.nombre).toBe("Design Editado");
        expect(editado.version).toBe(2);
        expect(editado.id).toBe(disenoBase.id);
    });

    it("versionarDiseno incrementa la versión", () => {
        const versionado = versionarDiseno(disenoBase);
        expect(versionado.version).toBe(2);
        expect(versionado.nombre).toBe(disenoBase.nombre);
    });

    it("validarContraste retorna razón y si pasa AA 4.5", () => {
        const blanco = "#ffffff";
        const negro = "#000000";

        const r1 = validarContraste("#ffffff", "#000000");
        expect(r1.aprobadoAA).toBe(true);
        expect(r1.razon).toBeGreaterThanOrEqual(4.5);

        const r2 = validarContraste("#ffffff", "#ffffff");
        expect(r2.aprobadoAA).toBe(false);

        const r3 = validarContraste("#000000", "#ffffff");
        expect(r3.aprobadoAA).toBe(true);
    });

    it("tokensACSS convierte tokens a variables CSS", () => {
        const css = tokensACSS(tokensBase);
        expect(css["--color-primario"]).toBe("#3b82f6");
        expect(css["--color-secundario"]).toBe("#10b981");
        expect(css["--font-cuerpo"]).toBe("Inter");
        expect(css["--font-heading"]).toBe("Satoshi");
        expect(css["--radius-tarjeta"]).toBe("0.5rem");
        expect(css["--radius-borde"]).toBe("0.25rem");
        expect(css["--space-pequeno"]).toBe("0.25rem");
        expect(css["--space-medio"]).toBe("0.5rem");
        expect(css["--space-grande"]).toBe("1rem");
        expect(css["--shadow-ligera"]).toBe("0 1px 2px 0 rgb(0 0 0 / 0.05)");
        expect(css["--shadow-intensa"]).toBe("0 4px 6px -1px rgb(0 0 0 / 0.1)");
        expect(css["--motion-fade"]).toBe("0.2s ease-out");
        expect(css["--motion-slide"]).toBe("0.3s ease-out");
    });

    it("aplicarDisenoA devuelve las variables CSS para el ámbito especificado", () => {
        const resultadoOS = aplicarDisenoA(disenoBase, "OS");
        expect(resultadoOS).toEqual(tokensACSS(disenoBase.tokens));

        const resultadoPagina = aplicarDisenoA(disenoBase, "pagina");
        expect(resultadoPagina).toEqual(tokensACSS(disenoBase.tokens));

        const resultadoProyecto = aplicarDisenoA(disenoBase, "proyecto");
        expect(resultadoProyecto).toEqual(tokensACSS(disenoBase.tokens));
    });

    it("esMismoDiseno devuelve true para el mismo diseño y false para diferentes", () => {
        expect(esMismoDiseno(disenoBase, disenoBase)).toBe(true);

        const otro: Diseno = {
            ...disenoBase,
            id: "otro-id",
            nombre: "Otro Design",
        };
        expect(esMismoDiseno(disenoBase, otro)).toBe(false);

        const mismoObjeto: Diseno = {
            ...disenoBase,
            id: "test-diseno-1",
        };
        expect(esMismoDiseno(disenoBase, mismoObjeto)).toBe(true);
    });

    it("validarContraste con colores del mundo real", () => {
        const textoSobreFondo = validarContraste("#111827", "#f3f4f6");
        expect(textoSobreFondo.aprobadoAA).toBe(true);

        const textoSobreFondoOscuro = validarContraste("#ffffff", "#111827");
        expect(textoSobreFondoOscuro.aprobadoAA).toBe(true);

        const textoSobreFondoMalo = validarContraste("#111827", "#fbbf24");
        expect(textoSobreFondoMalo.aprobadoAA).toBe(true);
    });
});