import { describe, it, expect } from "vitest";
import { detalleDeMedidor } from "@/lib/mando/medidores";

const ahora = Date.parse("2026-12-24T12:00:00Z");

const cloudroomConCreditos = {
  version: 1,
  t: "2026-12-24T12:00:00Z",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 21, reinicia: "2027-01-23T12:00:00Z" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: [],
        creditos: {
          usado: 151,
          limite: 1000,
          restante: 849,
          pct: 15.1,
          reinicia: "2026-12-24",
          extra: 0,
          ultimos7: 0,
          antes7: 0
        }
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-12-24T12:00:00Z",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

const cloudroomSinCreditos = {
  version: 1,
  t: "2026-12-24T12:00:00Z",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 21, reinicia: "2027-01-23T12:00:00Z" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: []
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-12-24T12:00:00Z",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

const cloudroomCreditosCorrupto = {
  version: 1,
  t: "2026-12-24T12:00:00Z",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 21, reinicia: "2027-01-23T12:00:00Z" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: [],
        credititos: {
          usado: 151,
          limite: 1000
        }
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-12-24T12:00:00Z",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

describe("medidor-creditos-creditos-cloud", () => {
  describe("extras.creditos 151/1000", () => {
    it("la fila Cloudroom incluye «Créditos» con 151/1000 · quedan 849", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConCreditos }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      expect(fila).toBeDefined();
      
      const filaCredito = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
      expect(filaCredito).toBeDefined();
      expect(filaCredito?.valor).toContain("151/1000 · quedan 849");
      expect(filaCredito?.valor).toContain("reinicia 24 dic");
    });

    it("muestra «0 en 7 días» cuando ultimos7 es 0", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConCreditos }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      
      const filaCredito = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
      expect(filaCredito?.valor).toContain("0 en 7 días");
    });
  });

  describe("sin extras.creditos", () => {
    it("no aparece la fila Créditos", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomSinCreditos }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      
      const filaCredito = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
      expect(filaCredito).toBeUndefined();
    });
  });

  describe("datos corruptos", () => {
    it("no lanza error cuando credititos tiene nombre mal escrito", () => {
      expect(() => {
        detalleDeMedidor("creditos", { creditosPago: cloudroomCreditosCorrupto }, ahora);
      }).not.toThrow();
    });

    it("no muestra Créditos cuando los datos están incompletos", () => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomCreditosCorrupto }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      
      const filaCredito = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
      expect(filaCredito).toBeUndefined();
    });
  });
});