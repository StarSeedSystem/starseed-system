import { describe, expect, it } from "vitest";
import type { TareaRescate } from "../rescate-tareas";
import { aplicarRescate, clasificarAtascadas, TipoAccionRescate } from "../rescate-tareas";

type TareaMock = {
  id: string;
  estado: "en-cola" | "en-arranque" | "en-curso" | "hecha" | "fallida";
  desde: number;
  intentos: number;
};

describe("clasificarAtascadas", () => {
  const ahora = 1700000000000;

  it("convierte 'en-arranque' desde hace más de 10 min en 'fallir-sin-reintento'", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - 11 * 60 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([{ id: "t1", accion: "fallir-sin-reintento" }]);
  });

  it("convierte 'en-arranque' justo a 10 min exactos en 'fallir-sin-reintento'", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - 10 * 60 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([{ id: "t1", accion: "fallir-sin-reintento" }]);
  });

  it("deja 'en-arranque' desde menos de 10 min sin tocar", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - 9 * 60 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([]);
  });

  it("convierte 'en-cola' desde hace más de 60 s en 'recoger'", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([{ id: "t1", accion: "recoger" }]);
  });

  it("convierte 'en-cola' justo a 60 s exactos en 'recoger'", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 60 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([{ id: "t1", accion: "recoger" }]);
  });

  it("deja 'en-cola' desde menos de 60 s sin tocar", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 59 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([]);
  });

  it("no toca 'en-curso', 'hecha' o 'fallida'", () => {
    const tareas: TareaMock[] = [
      { id: "t-en-curso", estado: "en-curso", desde: ahora - 15 * 60 * 1000, intentos: 0 },
      { id: "t-hecha", estado: "hecha", desde: ahora - 100 * 60 * 1000, intentos: 0 },
      { id: "t-fallida", estado: "fallida", desde: ahora - 50 * 60 * 1000, intentos: 5 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([]);
  });

  it("clasifica múltiples tareas atascadas correctamente", () => {
    const tareas: TareaMock[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - 11 * 60 * 1000, intentos: 0 },
      { id: "t2", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 1 },
      { id: "t3", estado: "en-curso", desde: ahora - 20 * 60 * 1000, intentos: 0 },
    ];
    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([
      { id: "t1", accion: "fallir-sin-reintento" },
      { id: "t2", accion: "recoger" },
    ]);
  });
});

describe("aplicarRescate", () => {
  const ahora = 1700000000000;

  it("aplica 'fallir-sin-reintento' a 'en-arranque' atascado", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - 11 * 60 * 1000, intentos: 0 },
    ];
    const acciones: TipoAccionRescate[] = [{ id: "t1", accion: "fallir-sin-reintento" }];
    const resultado = aplicarRescate(tareas, acciones, ahora);
    expect(resultado).toEqual([
      { id: "t1", estado: "fallida", desde: expect.any(Number), intentos: 0, motivo: "arranque-atascado" },
    ]);
  });

  it("aplica 'recoger' a 'en-cola' atascada, incrementa intentos y pasa a 'en-arranque'", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 1 },
    ];
    const acciones: TipoAccionRescate[] = [{ id: "t1", accion: "recoger" }];
    const resultado = aplicarRescate(tareas, acciones, ahora);
    expect(resultado).toEqual([
      { id: "t1", estado: "en-arranque", desde: ahora, intentos: 2 },
    ]);
  });

  it("no muta la entrada original", () => {
    const original: TareaRescate[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 1 },
    ];
    const acciones: TipoAccionRescate[] = [{ id: "t1", accion: "recoger" }];
    const resultado = aplicarRescate(original, acciones, ahora);
    expect(original[0].estado).toBe("en-cola");
    expect(original[0].intentos).toBe(1);
    expect(resultado[0].estado).toBe("en-arranque");
    expect(resultado[0].intentos).toBe(2);
  });

  it("máximo 3 intentos: al cuarto falla con motivo 'sin-intentos'", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 3 },
    ];
    const acciones: TipoAccionRescate[] = [{ id: "t1", accion: "recoger" }];
    const resultado = aplicarRescate(tareas, acciones, ahora);
    expect(resultado).toEqual([
      { id: "t1", estado: "fallida", desde: ahora, intentos: 3, motivo: "sin-intentos" },
    ]);
  });

  it("es idempotente: aplicar dos veces seguidas da el mismo resultado", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 1 },
    ];
    const acciones: TipoAccionRescate[] = [{ id: "t1", accion: "recoger" }];
    const resultado1 = aplicarRescate(tareas, acciones, ahora);
    const resultado2 = aplicarRescate(resultado1, acciones, ahora);
    expect(resultado1).toEqual(resultado2);
  });

  it("no aplica acciones a tareas que no coinciden", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "en-cola", desde: ahora - 120 * 1000, intentos: 0 },
    ];
    const acciones: TipoAccionRescate[] = [{ id: "t2", accion: "recoger" }];
    const resultado = aplicarRescate(tareas, acciones, ahora);
    expect(resultado).toEqual(tareas);
  });

  it("no aplica acciones a tareas 'hecha'", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "hecha", desde: ahora - 100 * 60 * 1000, intentos: 0 },
    ];
    const acciones: TipoAccionRescate[] = [
      { id: "t1", accion: "recoger" },
      { id: "t1", accion: "fallir-sin-reintento" },
    ];
    const resultado = aplicarRescate(tareas, acciones, ahora);
    expect(resultado).toEqual(tareas);
  });

  it("mantiene tareas sin acción sin cambios", () => {
    const tareas: TareaRescate[] = [
      { id: "t1", estado: "en-curso", desde: ahora - 5 * 60 * 1000, intentos: 0 },
    ];
    const resultado = aplicarRescate(tareas, [], ahora);
    expect(resultado).toEqual(tareas);
  });
});