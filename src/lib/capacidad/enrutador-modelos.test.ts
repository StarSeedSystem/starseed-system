import { describe, it, expect } from "vitest";
import {
  construirEnrutador,
  CAPACIDADES_DISPOSITIVO,
  type CapacidadDispositivo,
} from "./enrutador-modelos";

const PRINCIPAL_ESPERADO: Record<CapacidadDispositivo, string> = {
  servidor: "bonsai2-9b-q2_0",
  computadora: "bonsai2-4b-q2_0",
  telefono: "bonsai2-2b-q2_0",
  tableta: "bonsai2-2b-q2_0",
  web: "bonsai1-7b-onnx",
};

describe("construirEnrutador · modelo principal por capacidad", () => {
  for (const capacidad of CAPACIDADES_DISPOSITIVO) {
    it(`«${capacidad}» usa el modelo principal ${PRINCIPAL_ESPERADO[capacidad]}`, () => {
      const r = construirEnrutador(capacidad);
      expect(r.principal.id).toBe(PRINCIPAL_ESPERADO[capacidad]);
      expect(r.principal.tipo).toBe("bonsai");
      expect(r.principal.local).toBe(true);
    });
  }

  it("las cinco capacidades de la tabla tienen principal", () => {
    expect(CAPACIDADES_DISPOSITIVO).toEqual([
      "servidor",
      "computadora",
      "telefono",
      "tableta",
      "web",
    ]);
  });
});

describe("construirEnrutador · opciones Laya, BitNet y Needle", () => {
  for (const capacidad of CAPACIDADES_DISPOSITIVO) {
    it(`«${capacidad}» ofrece Laya, BitNet y Needle`, () => {
      const { opciones } = construirEnrutador(capacidad);
      const tipos = opciones.map((o) => o.tipo);
      expect(tipos).toEqual(expect.arrayContaining(["laya", "bitnet", "needle"]));
      expect(opciones).toHaveLength(3);
      for (const opcion of opciones) {
        expect(opcion.id.length).toBeGreaterThan(0);
        expect(opcion.nombre.length).toBeGreaterThan(0);
      }
    });
  }

  it("no comparte la misma lista entre llamadas (sin efectos colaterales)", () => {
    const a = construirEnrutador("servidor");
    const b = construirEnrutador("servidor");
    expect(a.opciones).not.toBe(b.opciones);
    a.opciones.pop();
    expect(construirEnrutador("servidor").opciones).toHaveLength(3);
  });
});

describe("construirEnrutador · actualización automática", () => {
  it("resuelve sin red ni efectos colaterales", async () => {
    const r = construirEnrutador("computadora");
    await expect(r.actualizarAutomatico()).resolves.toBeUndefined();
  });

  it("es una función en cada capacidad", () => {
    for (const capacidad of CAPACIDADES_DISPOSITIVO) {
      expect(typeof construirEnrutador(capacidad).actualizarAutomatico).toBe("function");
    }
  });
});
