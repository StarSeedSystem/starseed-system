import { describe, it, expect } from "vitest";
import {
  tokensACss,
  tokensValidos,
  aplicarDiseno,
  DisenoReferencia,
  referenciaValida,
  mezclarTokens,
  type TokensDiseno,
  type DisenoCreacion,
} from "../disenos";

const tokensBase: TokensDiseno = {
  vars: {
    "--primary": "270 80% 60%",
    "--background": "240 10% 8%",
    "--foreground": "0 0% 95%",
  },
  materialClass: "ss-crystal",
};

const disenoBase: DisenoCreacion = {
  id: "diseño-base",
  nombre: "Diseño Base",
  descripcion: "Un diseño de prueba",
  autor: "usuario-test",
  version: "1.0.0",
  origen: "cuenta" as const,
  visibilidad: "privada" as const,
  tokens: tokensBase,
  fechaCreacion: Date.now(),
  fechaActualizacion: Date.now(),
};

describe("disenos — gestión de temas y estilos", () => {
  describe("tokensACss", () => {
    it("convierte tokens de diseño a variables CSS", () => {
      const css = tokensACss(tokensBase);
      expect(css).toHaveProperty("--primary", "270 80% 60%");
      expect(css).toHaveProperty("--background", "240 10% 8%");
      expect(css).toHaveProperty("--foreground", "0 0% 95%");
      expect(css).toHaveProperty("--material-class", "ss-crystal");
    });

    it("retorna objeto vacío cuando tokens.vars está vacío", () => {
      const vacios: TokensDiseno = { vars: {} };
      const css = tokensACss(vacios);
      expect(css).toEqual({});
    });
  });

  describe("tokensValidos", () => {
    it("acepta tokens con vars válidos", () => {
      expect(tokensValidos(tokensBase)).toBe(true);
    });

    it("rechaza tokens nulos", () => {
      expect(tokensValidos(null)).toBe(false);
    });

    it("rechaza tokens sin vars", () => {
      const sinVars: TokensDiseno = { materialClass: "ss-crystal" };
      expect(tokensValidos(sinVars)).toBe(false);
    });

it("rechaza objeto sin vars como objeto", () => {
      expect(tokensValidos({})).toBe(false);
    });
  });

  describe("aplicarDiseno", () => {
    it("aplica un diseño al ámbito OS", () => {
      const resultado = aplicarDiseno(disenoBase, "OS");
      expect(resultado.css).toHaveProperty("--primary", "270 80% 60%");
      expect(resultado.ámbito).toBe("OS");
      expect(resultado.tokens).toBe(disenoBase.tokens);
    });

    it("aplica un diseño al ámbito página", () => {
      const resultado = aplicarDiseno(disenoBase, "página");
      expect(resultado.ámbito).toBe("página");
    });

    it("aplica un diseño al ámbito proyecto", () => {
      const resultado = aplicarDiseno(disenoBase, "proyecto");
      expect(resultado.ámbito).toBe("proyecto");
    });
  });

  describe("DisenoReferencia", () => {
    it("valida una referencia URL", () => {
      const urlRef: DisenoReferencia = {
        id: "ref-001",
        tipo: "url",
        valor: "https://example.com/design.css",
      };
      expect(referenciaValida(urlRef)).toBe(true);
    });

    it("valida una referencia de archivo", () => {
      const archivoRef: DisenoReferencia = {
        id: "ref-002",
        tipo: "archivo",
        valor: "/ruta/al/archivo.css",
      };
      expect(referenciaValida(archivoRef)).toBe(true);
    });

    it("valida una referencia de canal", () => {
      const canalRef: DisenoReferencia = {
        id: "ref-003",
        tipo: "canal",
        valor: "#general",
      };
      expect(referenciaValida(canalRef)).toBe(true);
    });

    it("rechaza referencia sin id", () => {
      const sinId: unknown = {
        tipo: "url",
        valor: "https://example.com",
      };
      expect(referenciaValida(sinId)).toBe(false);
    });

    it("rechaza referencia con tipo inválido", () => {
      const invalidRef: unknown = {
        id: "ref-004",
        tipo: "invalid",
        valor: "https://example.com",
      };
      expect(referenciaValida(invalidRef)).toBe(false);
    });

    it("rechaza referencia vacía valor", () => {
      const vacioRef: DisenoReferencia = {
        id: "ref-005",
        tipo: "url",
        valor: "",
      };
      expect(referenciaValida(vacioRef)).toBe(false);
    });
  });

  describe("mezclarTokens", () => {
    it("mezcla dos conjuntos de tokens preservando vars", () => {
      const tokens1: TokensDiseno = {
        vars: { "--primary": "270 80% 60%", "--bg": "0 0% 100%" },
      };
      const tokens2: TokensDiseno = {
        vars: { "--primary": "180 50% 50%", "--accent": "30 70% 60%" },
      };
      const mezclado = mezclarTokens(tokens1, tokens2, 0.8);
      expect(mezclado.vars).toHaveProperty("--primary", "180 50% 50%");
      expect(mezclado.vars).toHaveProperty("--accent", "30 70% 60%");
      expect(mezclado.vars).toHaveProperty("--bg", "0 0% 100%");
    });

    it("usa peso por defecto 0.5 al mezclar (prefiere v2 con 50% prob)", () => {
      const tokens1: TokensDiseno = {
        vars: { "--primary": "270 80% 60%" },
      };
      const tokens2: TokensDiseno = {
        vars: { "--primary": "180 50% 50%" },
      };
      const mezclado = mezclarTokens(tokens1, tokens2);
      // Con peso 0.5, el resultado puede ser v1 o v2; verificamos que sea uno de los dos
      expect(["270 80% 60%", "180 50% 50%"]).toContain(mezclado.vars["--primary"]);
    });

    it("funde vars comunes según aleatoriedad", () => {
      const t1: TokensDiseno = { vars: { "--c": "1" } };
      const t2: TokensDiseno = { vars: { "--c": "2" } };
      const m = mezclarTokens(t1, t2);
      expect(["1", "2"]).toContain(m.vars["--c"]);
      // Determinista: dos mezclas iguales dan lo mismo.
      expect(mezclarTokens(t1, t2).vars["--c"]).toBe(m.vars["--c"]);
    });
  });
});
