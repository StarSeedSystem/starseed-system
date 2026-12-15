// Pruebas del rescate de tareas (BOT1214C).
import { describe, expect, it } from "vitest";
import { UMBRAL_ARRANQUE_MS, UMBRAL_COLA_MS, aplicarRescate, clasificarAtascadas } from "../rescate-tareas";
import type { TareaRescatable } from "../rescate-tareas";

describe("rescate de tareas", () => {
  it("clasifica correctamente tareas en los bordes", () => {
    const ahora = 1000000;
    const tareas: TareaRescatable[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - UMBRAL_ARRANQUE_MS - 1, intentos: 0 },
      { id: "t2", estado: "en-arranque", desde: ahora - UMBRAL_ARRANQUE_MS, intentos: 0 },
      { id: "t3", estado: "en-cola", desde: ahora - UMBRAL_COLA_MS - 1, intentos: 0 },
      { id: "t4", estado: "en-cola", desde: ahora - UMBRAL_COLA_MS, intentos: 0 },
      { id: "t5", estado: "hecha", desde: ahora - 9999999, intentos: 0 },
    ];

    const acciones = clasificarAtascadas(tareas, ahora);
    expect(acciones).toEqual([
      { id: "t1", accion: "fallar-sin-reintento", motivo: "arranque-atascado" },
      { id: "t2", accion: "ninguna" },
      { id: "t3", accion: "recoger" },
      { id: "t4", accion: "ninguna" },
      { id: "t5", accion: "ninguna" },
    ]);
  });

  it("aplica rescate sin mutar la entrada y es idempotente", () => {
    const ahora = 2000000;
    const original: TareaRescatable[] = [
      { id: "t1", estado: "en-arranque", desde: ahora - UMBRAL_ARRANQUE_MS - 100, intentos: 1 },
      { id: "t2", estado: "en-cola", desde: ahora - UMBRAL_COLA_MS - 100, intentos: 1 },
    ];

    const copiaOriginal = JSON.parse(JSON.stringify(original));
    const acciones = clasificarAtascadas(original, ahora);
    const resultado1 = aplicarRescate(original, acciones, ahora);
    const resultado2 = aplicarRescate(resultado1, clasificarAtascadas(resultado1, ahora), ahora);

    expect(original).toEqual(copiaOriginal);
    expect(resultado1[0]).toMatchObject({ estado: "fallida", motivo: "arranque-atascado" });
    expect(resultado1[1]).toMatchObject({ estado: "en-arranque", intentos: 2 });
    expect(resultado2).toEqual(resultado1);
  });

  it("superar 3 intentos falla con motivo sin-intentos", () => {
    const ahora = 3000000;
    const tareas: TareaRescatable[] = [
      { id: "t3", estado: "en-cola", desde: ahora - UMBRAL_COLA_MS - 10, intentos: 3 },
    ];

    const acciones = clasificarAtascadas(tareas, ahora);
    const resultado = aplicarRescate(tareas, acciones, ahora);
    expect(resultado[0]).toMatchObject({ estado: "fallida", intentos: 4, motivo: "sin-intentos" });
  });
});
