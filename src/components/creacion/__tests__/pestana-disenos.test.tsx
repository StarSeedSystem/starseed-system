import { describe, it, expect } from "vitest";
import {
    tokensACss,
    tokensValidos,
    aplicarDiseno,
    referenciaValida,
    mezclarTokens,
    type DisenoCreacion,
    type TokensDiseno,
    type DisenoReferencia,
} from "@/lib/creacion/disenos";

describe("tokensACss", () => {
    it("convierte tokens con vars y materialClass a variables CSS", () => {
        const tokens: TokensDiseno = {
            vars: { "--primary": "hsl(200 100% 50%)", "--secondary": "hsl(30 100% 50%)" },
            materialClass: "origami-paper"
        };
        const result = tokensACss(tokens);
        expect(result).toEqual({
            "--primary": "hsl(200 100% 50%)",
            "--secondary": "hsl(30 100% 50%)",
            "--material-class": "origami-paper"
        });
    });

    it("retorna objeto vacío cuando no hay vars", () => {
        const tokens: TokensDiseno = {
            vars: {}
        };
        const result = tokensACss(tokens);
        expect(result).toEqual({});
    });

    it("incluye materialClass aunque no hay vars", () => {
        const tokens: TokensDiseno = {
            vars: {},
            materialClass: "origami-paper"
        } as any;
        const result = tokensACss(tokens);
        expect(result).toEqual({ "--material-class": "origami-paper" });
    });
});

describe("tokensValidos", () => {
    it("retorna true para tokens válidos", () => {
        const tokens: TokensDiseno = {
            vars: { "--primary": "hsl(200 100% 50%)" }
        };
        expect(tokensValidos(tokens)).toBe(true);
    });

    it("retorna false para null", () => {
        expect(tokensValidos(null as any)).toBe(false);
    });

    it("retorna false para objetos sin vars", () => {
        expect(tokensValidos({ materialClass: "origami-paper" } as any)).toBe(false);
    });

    it("retorna false para vars vacío", () => {
        expect(tokensValidos({ vars: {} } as any)).toBe(false);
    });
});

describe("aplicarDiseno", () => {
    it("aplica tokens CSS al ámbito especificado", () => {
        const diseno: DisenoCreacion = {
            id: "test-1",
            nombre: "Test Design",
            descripcion: "Un diseño de prueba",
            autor: "test-user",
            version: "1.0.0",
            origen: "cuenta",
            visibilidad: "publica",
            tokens: { vars: { "--primary": "hsl(200 100% 50%)" } },
            fechaCreacion: Date.now(),
            fechaActualizacion: Date.now()
        };

        const result = aplicarDiseno(diseno, "página");
        expect(result.css).toEqual({ "--primary": "hsl(200 100% 50%)" });
        expect(result.ámbito).toBe("página");
        expect(result.tokens).toEqual(diseno.tokens);
    });
});

describe("referenciaValida", () => {
    it("valida una referencia con url", () => {
        const ref: DisenoReferencia = {
            id: "ref-1",
            tipo: "url",
            valor: "https://example.com/design"
        };
        expect(referenciaValida(ref)).toBe(true);
    });

    it("valida una referencia con archivo", () => {
        const ref: DisenoReferencia = {
            id: "ref-2",
            tipo: "archivo",
            valor: "/files/design-sketch.fig"
        };
        expect(referenciaValida(ref)).toBe(true);
    });

    it("valida una referencia con canal", () => {
        const ref: DisenoReferencia = {
            id: "ref-3",
            tipo: "canal",
            valor: "#design-discussion"
        };
        expect(referenciaValida(ref)).toBe(true);
    });

    it("retorna false para id vacío", () => {
        expect(referenciaValida({ id: "", tipo: "url", valor: "https://example.com" } as any)).toBe(false);
    });

    it("retorna false para tipo inválido", () => {
        expect(referenciaValida({ id: "ref", tipo: "invalid", valor: "x" } as any)).toBe(false);
    });

    it("retorna false para valor vacío", () => {
        expect(referenciaValida({ id: "ref", tipo: "url", valor: "" } as any)).toBe(false);
    });
});

describe("mezclarTokens", () => {
    it("mezcla dos conjuntos de tokens", () => {
        const t1: TokensDiseno = { vars: { "--primary": "blue", "--secondary": "gray" } };
        const t2: TokensDiseno = { vars: { "--primary": "red", "--accent": "green" } };

        const result = mezclarTokens(t1, t2, 0.6);
        expect(result.vars["--primary"]).toBe("red");
        expect(result.vars["--secondary"]).toBe("gray");
        expect(result.vars["--accent"]).toBe("green");
    });

    it("mantiene materialClass de tokens1 cuando existe", () => {
        const t1: TokensDiseno = { vars: { "--primary": "blue" }, materialClass: "origami-paper" };
        const t2: TokensDiseno = { vars: { "--primary": "red" } };

        const result = mezclarTokens(t1, t2);
        expect(result.materialClass).toBe("origami-paper");
    });

    it("usa materialClass de tokens2 cuando tokens1 no lo tiene", () => {
        const t1: TokensDiseno = { vars: { "--primary": "blue" } };
        const t2: TokensDiseno = { vars: { "--primary": "red" }, materialClass: "crystal" };

        const result = mezclarTokens(t1, t2);
        expect(result.materialClass).toBe("crystal");
    });
});