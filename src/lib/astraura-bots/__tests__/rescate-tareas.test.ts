import { describe, it, expect } from "vitest";
import { 
  clasificarAtascadas, 
  aplicarRescate, 
  UMBRAL_ARRANQUE_MS, 
  UMBRAL_COLA_MS, 
  MAX_INTENTOS,
  type TareaRescatable 
} from "../rescate-tareas";

describe("rescate de tareas", () => {
  const AHORA = 1000000;

  it("clasifica tareas atascadas correctamente", () => {
    const tareas: TareaRescatable[] = [
      { id: "t1", estado: "en-arranque", desde: AHORA - UMBRAL_ARRANQUE_MS - 1, intentos: 0 },
      { id: "t2", estado: "en-cola", desde: AHORA - UMBRAL_COLA_MS - 1, intentos: 0 },
      { id: "t3", estado: "en-curso", desde: AHORA - UMBRAL_ARRANQUE_MS - 1, intentos: 0 }, // no se toca
      { id: "t4", estado: "en-arranque", desde: AHORA - 1000, intentos: 0 }, // no se toca
    ];

    const clasificaciones = clasificarAtascadas(tareas, AHORA);
    expect(clasificaciones).toEqual([
      { tareaId: "t1", accion: "fallar-sin-reintento", motivo: "arranque-atascado" },
      { tareaId: "t2", accion: "recoger" },
      { tareaId: "t3", accion: "ninguna" },
      { tareaId: "t4", accion: "ninguna" },
    ]);
  });

  it("aplica rescate sin mutar y respeta lógica de estados", () => {
    const tareas: TareaRescatable[] = [
      { id: "t1", estado: "en-arranque", desde: AHORA - UMBRAL_ARRANQUE_MS - 1, intentos: 0 },
      { id: "t2", estado: "en-cola", desde: AHORA - UMBRAL_COLA_MS - 1, intentos: 0 },
      { id: "t5", estado: "en-cola", desde: AHORA - UMBRAL_COLA_MS - 1, intentos: MAX_INTENTOS },
    ];

    const acciones = clasificarAtascadas(tareas, AHORA);
    const result = aplicarRescate(tareas, acciones, AHORA);

    expect(result).toEqual([
      { id: "t1", estado: "fallida", desde: AHORA, intentos: 0, motivo: "arranque-atascado" },
      { id: "t2", estado: "en-arranque", desde: AHORA, intentos: 1 },
      { id: "t5", estado: "fallida", desde: AHORA, intentos: MAX_INTENTOS + 1, motivo: "sin-intentos" },
    ]);
    
    // Verificar idempotencia
    const acciones2 = clasificarAtascadas(result, AHORA);
    const result2 = aplicarRescate(result, acciones2, AHORA);
    expect(result2).toEqual(result);
  });
});
