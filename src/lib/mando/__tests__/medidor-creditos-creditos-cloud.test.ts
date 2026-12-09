import { describe, it, expect } from "vitest";
import { detalleDeMedidor } from "@/lib/mando/medidores";

const ahora = Date.parse("2026-12-09T10:00:00+01:00");

const cloudroomConCreditos = {
  version: 1,
  t: "2026-12-09T10:00:00+01:00",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 15, reinicia: "2026-12-24T10:00:00+01:00" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: [
          {
            hilo: "hilo-1",
            tarea: "TG1",
            creado: "2026-12-08T10:00:00+01:00",
            harness: "pi",
            modelo: "minimax-m3.1-flash",
            estado: "completed",
            final: "traida",
            de_metagenesis: true,
            entrego: true,
            gasto: 0.05,
          },
        ],
        creditos: {
          usado: 151,
          limite: 1000,
          restante: 849,
          pct: 15.1,
          reinicia: "2026-12-24T10:00:00+01:00",
          extra: false,
          ultimos7: 0,
          antes7: 151,
        },
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-12-09T10:00:00+01:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

const cloudroomSinCreditos = {
  version: 1,
  t: "2026-12-09T10:00:00+01:00",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 15, reinicia: "2026-12-24T10:00:00+01:00" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: [],
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-12-09T10:00:00+01:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

const cloudroomCreditosCorruptos = {
  version: 1,
  t: "2026-12-09T10:00:00+01:00",
  medidores: {
    cloudroom: {
      id: "cloudroom",
      proveedor: "cloudroom",
      nombre: "Cloudroom",
      tipo: "cupo",
      plan: "gratis",
      ventanas: [
        { id: "mes", etiqueta: "Mes (30 días)", usado_pct: 15, reinicia: "2026-12-24T10:00:00+01:00" },
      ],
      saldo: null,
      extras: {
        resumen: { usados: 21, quedan: 79, entregados: 1, olvidados: 1, sin_registro: 1, por_harness: {}, por_modelo: {} },
        hilos: [],
        creditos: "no-es-un-objeto",
      },
      fuente: "medidor_cloudroom.py",
      leido: "2026-12-09T10:00:00+01:00",
      ok: true,
      obsoleto: false,
      error: null,
      enlace: "https://cloudroom.ai",
    },
  },
};

describe("medidor creditos - Cloudroom créditos reales (CLR1208D)", () => {
  it("extras.creditos 151/1000 -> la ficha dice 'Créditos' y '0 en 7 días'", () => {
    const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomConCreditos }, ahora);
    const fila = detalle.filas.find((f) => f.id === "cloudroom");
    expect(fila).toBeDefined();

    // Debe haber una fila "Créditos" en la ficha
    const creditosFicha = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
    expect(creditosFicha).toBeDefined();
    expect(creditosFicha?.valor).toContain("151/1000");
    expect(creditosFicha?.valor).toContain("quedan 849");
    expect(creditosFicha?.valor).toContain("reinicia 24 dic");
    expect(creditosFicha?.valor).toContain("0 en 7 días");
  });

  it("sin extras.creditos -> no aparece la fila nueva", () => {
    const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomSinCreditos }, ahora);
    const fila = detalle.filas.find((f) => f.id === "cloudroom");
    expect(fila).toBeDefined();

    const creditosFicha = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
    expect(creditosFicha).toBeUndefined();
  });

  it("datos corruptos en extras.creditos -> no lanza", () => {
    expect(() => {
      const detalle = detalleDeMedidor("creditos", { creditosPago: cloudroomCreditosCorruptos }, ahora);
      const fila = detalle.filas.find((f) => f.id === "cloudroom");
      expect(fila).toBeDefined();
      const creditosFicha = fila?.ficha?.find((f) => f.etiqueta === "Créditos");
      expect(creditosFicha).toBeUndefined();
    }).not.toThrow();
  });
});
