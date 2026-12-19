import { describe, it, expect } from "vitest";
import { aplicarEvento, filtrar, resumen, Prueba } from "../tabla-pruebas";

describe("tabla-pruebas", () => {
  const pruebaBase: Prueba = {
    id: "1",
    titulo: "Test 1",
    tipo: "unitaria",
    area: "core",
    plataforma: "web",
    version: "1.0.0",
    estado: "pendiente",
    aprobacion: null,
    notas: [],
    observacionesFuturas: [],
    evidencia: [],
    registradaPor: "bot",
    fecha: "2026-12-19",
  };

  it("debe registrar una prueba", () => {
    const pruebas: Prueba[] = [];
    const evento = { tipo: "registrar" as const, prueba: pruebaBase };
    const nuevas = aplicarEvento(pruebas, evento);
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0].id).toBe("1");
  });

  it("debe cambiar el estado de una prueba", () => {
    const pruebas = [pruebaBase];
    const evento = { tipo: "cambiar-estado" as const, id: "1", estado: "superada" as const, resultado: "ok" };
    const nuevas = aplicarEvento(pruebas, evento);
    expect(nuevas[0].estado).toBe("superada");
    expect(nuevas[0].resultado).toBe("ok");
  });

  it("debe filtrar por estado", () => {
    const pruebas: Prueba[] = [
      { ...pruebaBase, id: "1", estado: "superada" },
      { ...pruebaBase, id: "2", estado: "pendiente" },
    ];
    const filtradas = filtrar(pruebas, { estado: "superada" });
    expect(filtradas).toHaveLength(1);
    expect(filtradas[0].id).toBe("1");
  });

  it("debe calcular el resumen", () => {
    const pruebas: Prueba[] = [
      { ...pruebaBase, id: "1", estado: "superada" },
      { ...pruebaBase, id: "2", estado: "pendiente" },
    ];
    const r = resumen(pruebas);
    expect(r.total).toBe(2);
    expect(r.porcentaje).toBe(50);
  });
});
