import { describe, it, expect } from "vitest";
import {
    crearDiseno,
    editarDiseno,
    versionarDiseno,
    validarContrasteAA,
    tokensACssVariables,
    aplicarDiseno,
    type Diseno,
    type DisenoTokens,
} from "../disenos";

const tokensEjemplo: DisenoTokens = {
    colores: {
        "primary-hsl": "270 80% 60%",
        "background-hsl": "270 20% 97%",
        "foreground-hsl": "265 25% 12%",
    },
    tipografias: {
        "font-body": "Inter",
        "font-headline": "Rajdhani",
    },
    radios: {
        radius: "1rem",
        "radius-lg": "1.5rem",
    },
    espaciado: {
        "space-4": "1rem",
        "space-8": "2rem",
    },
    sombras: {
        "shadow-md": "0 4px 6px -1px rgb(0 0 0 / 0.1)",
    },
    movimiento: {
        "transition-duration": "200ms",
    },
};

const disenoBase: Diseno = {
    id: "dsg_test_123",
    nombre: "Diseño de prueba",
    tipo: "tema",
    tokens: tokensEjemplo,
    referencias: [
        { id: "ref1", formato: "url", valor: "https://ejemplo.com/referencia", descripcion: "Inspiración" },
    ],
    recursos: [
        { id: "rec1", formato: "biblioteca", valor: "archivo.biblioteca", descripcion: "Recurso local" },
    ],
    vinculos: [
        { tipo: "proyecto", id: "proj_1", etiqueta: "Proyecto principal" },
    ],
    visibilidad: "privada",
    version: 1,
    autor: "usuario_test",
    creadoEn: 1700000000000,
    actualizadoEn: 1700000000000,
};

describe("crearDiseno", () => {
    it("crea un diseño con valores por defecto y campos requeridos", () => {
        const input = {
            nombre: "Mi tema",
            tipo: "tema" as const,
            tokens: { colores: { "primary-hsl": "0 0% 50%" } },
            autor: "autor_test",
        };
        const diseno = crearDiseno(input);

        expect(diseno.id).toMatch(/^dsg_\d+_[a-z0-9]+$/);
        expect(diseno.nombre).toBe("Mi tema");
        expect(diseno.tipo).toBe("tema");
        expect(diseno.tokens.colores["primary-hsl"]).toBe("0 0% 50%");
        expect(diseno.tokens.tipografias).toEqual({});
        expect(diseno.tokens.radios).toEqual({});
        expect(diseno.tokens.espaciado).toEqual({});
        expect(diseno.tokens.sombras).toEqual({});
        expect(diseno.tokens.movimiento).toEqual({});
        expect(diseno.referencias).toEqual([]);
        expect(diseno.recursos).toEqual([]);
        expect(diseno.vinculos).toEqual([]);
        expect(diseno.visibilidad).toBe("privada");
        expect(diseno.version).toBe(1);
        expect(diseno.autor).toBe("autor_test");
        expect(diseno.creadoEn).toBeGreaterThan(0);
        expect(diseno.actualizadoEn).toBe(diseno.creadoEn);
    });

    it("respeta visibilidad y arrays proporcionados", () => {
        const input = {
            nombre: "Estilo público",
            tipo: "estilo" as const,
            tokens: {},
            referencias: [{ id: "r1", formato: "url" as const, valor: "x" }],
            recursos: [{ id: "r2", formato: "biblioteca" as const, valor: "y" }],
            vinculos: [{ tipo: "perfil" as const, id: "p1" }],
            visibilidad: "publica" as const,
            autor: "autor",
        };
        const diseno = crearDiseno(input);

        expect(diseno.visibilidad).toBe("publica");
        expect(diseno.referencias).toHaveLength(1);
        expect(diseno.recursos).toHaveLength(1);
        expect(diseno.vinculos).toHaveLength(1);
    });
});

describe("editarDiseno", () => {
    it("actualiza solo los campos proporcionados y mantiene el resto", () => {
        const editado = editarDiseno(disenoBase, {
            nombre: "Nuevo nombre",
            tokens: { colores: { "accent-hsl": "300 70% 50%" } },
        });

        expect(editado.nombre).toBe("Nuevo nombre");
        expect(editado.tipo).toBe("tema");
        expect(editado.tokens.colores["primary-hsl"]).toBe("270 80% 60%");
        expect(editado.tokens.colores["accent-hsl"]).toBe("300 70% 50%");
        expect(editado.referencias).toEqual(disenoBase.referencias);
        expect(editado.version).toBe(1);
        expect(editado.actualizadoEn).toBeGreaterThan(disenoBase.actualizadoEn);
    });

    it("puede cambiar tipo, visibilidad y arrays completos", () => {
        const editado = editarDiseno(disenoBase, {
            tipo: "identidad",
            visibilidad: "malla",
            referencias: [],
            recursos: [],
            vinculos: [{ tipo: "grupo", id: "g1" }],
        });

        expect(editado.tipo).toBe("identidad");
        expect(editado.visibilidad).toBe("malla");
        expect(editado.referencias).toEqual([]);
        expect(editado.recursos).toEqual([]);
        expect(editado.vinculos).toHaveLength(1);
        expect(editado.vinculos[0].tipo).toBe("grupo");
    });
});

describe("versionarDiseno", () => {
    it("incrementa la versión y actualiza timestamp", () => {
        const v2 = versionarDiseno(disenoBase);

        expect(v2.version).toBe(2);
        expect(v2.id).toBe(disenoBase.id);
        expect(v2.nombre).toBe(disenoBase.nombre);
        expect(v2.actualizadoEn).toBeGreaterThan(disenoBase.actualizadoEn);
    });
});

describe("validarContrasteAA", () => {
    it("calcula ratio correcto para negro sobre blanco (21:1)", () => {
        const resultado = validarContrasteAA([{ texto: "#000000", fondo: "#FFFFFF" }]);
        expect(resultado.pares[0].ratio).toBe(21);
        expect(resultado.pares[0].pasaAA).toBe(true);
        expect(resultado.pares[0].pasaAALarge).toBe(true);
        expect(resultado.todosPasanAA).toBe(true);
    });

    it("calcula ratio correcto para blanco sobre negro (21:1)", () => {
        const resultado = validarContrasteAA([{ texto: "#FFFFFF", fondo: "#000000" }]);
        expect(resultado.pares[0].ratio).toBe(21);
        expect(resultado.pares[0].pasaAA).toBe(true);
    });

    it("detecta fallo AA para gris medio sobre blanco (~3.9:1)", () => {
        const resultado = validarContrasteAA([{ texto: "#777777", fondo: "#FFFFFF" }]);
        expect(resultado.pares[0].ratio).toBeLessThan(4.5);
        expect(resultado.pares[0].pasaAA).toBe(false);
        expect(resultado.todosPasanAA).toBe(false);
    });

    it("pasa AA Large (3:1) pero no AA normal (4.5:1) para ciertos grises", () => {
        // #888888 sobre blanco da ~3.9:1 - pasa AA Large pero no AA normal
        const resultado = validarContrasteAA([{ texto: "#888888", fondo: "#FFFFFF" }]);
        expect(resultado.pares[0].ratio).toBeGreaterThanOrEqual(3);
        expect(resultado.pares[0].ratio).toBeLessThan(4.5);
        expect(resultado.pares[0].pasaAA).toBe(false);
        expect(resultado.pares[0].pasaAALarge).toBe(true);
    });

    it("evalúa múltiples pares y todosPasanAA es false si uno falla", () => {
        const resultado = validarContrasteAA([
            { texto: "#000000", fondo: "#FFFFFF" },
            { texto: "#777777", fondo: "#FFFFFF" },
        ]);
        expect(resultado.pares).toHaveLength(2);
        expect(resultado.todosPasanAA).toBe(false);
    });
});

describe("tokensACssVariables", () => {
    it("aplana todas las categorías con prefijo por defecto", () => {
        const vars = tokensACssVariables(tokensEjemplo);
        expect(vars["--colores-primary-hsl"]).toBe("270 80% 60%");
        expect(vars["--colores-background-hsl"]).toBe("270 20% 97%");
        expect(vars["--tipografias-font-body"]).toBe("Inter");
        expect(vars["--radios-radius"]).toBe("1rem");
        expect(vars["--espaciado-space-4"]).toBe("1rem");
        expect(vars["--sombras-shadow-md"]).toBe("0 4px 6px -1px rgb(0 0 0 / 0.1)");
        expect(vars["--movimiento-transition-duration"]).toBe("200ms");
    });

    it("añade prefijo personalizado cuando se proporciona", () => {
        const vars = tokensACssVariables(tokensEjemplo, { prefijo: "mi-tema" });
        expect(vars["--mi-tema-colores-primary-hsl"]).toBe("270 80% 60%");
        expect(vars["--mi-tema-tipografias-font-body"]).toBe("Inter");
    });

    it("aplica sufijo -page para alcance página", () => {
        const vars = tokensACssVariables(tokensEjemplo, { alcance: "pagina" });
        expect(vars["--colores-primary-hsl-page"]).toBe("270 80% 60%");
        expect(vars["--tipografias-font-body-page"]).toBe("Inter");
    });

    it("aplica sufijo -project para alcance proyecto", () => {
        const vars = tokensACssVariables(tokensEjemplo, { alcance: "proyecto" });
        expect(vars["--colores-primary-hsl-project"]).toBe("270 80% 60%");
    });

    it("no modifica variables para alcance os", () => {
        const vars = tokensACssVariables(tokensEjemplo, { alcance: "os" });
        expect(vars["--colores-primary-hsl"]).toBe("270 80% 60%");
    });
});

describe("aplicarDiseno", () => {
    it("devuelve las variables CSS calculadas para ámbito os", () => {
        const vars = aplicarDiseno({ diseno: disenoBase, ambito: "os" });
        expect(vars["--colores-primary-hsl"]).toBe("270 80% 60%");
        expect(vars["--tipografias-font-body"]).toBe("Inter");
    });

    it("devuelve variables con sufijo -page para ámbito pagina", () => {
        const vars = aplicarDiseno({ diseno: disenoBase, ambito: "pagina" });
        expect(vars["--colores-primary-hsl-page"]).toBe("270 80% 60%");
        expect(vars["--tipografias-font-body-page"]).toBe("Inter");
    });

    it("devuelve variables con sufijo -project para ámbito proyecto", () => {
        const vars = aplicarDiseno({ diseno: disenoBase, ambito: "proyecto" });
        expect(vars["--colores-primary-hsl-project"]).toBe("270 80% 60%");
    });

    it("no lanza error aunque document no exista (entorno sin DOM)", () => {
        expect(() => aplicarDiseno({ diseno: disenoBase, ambito: "os" })).not.toThrow();
    });
});