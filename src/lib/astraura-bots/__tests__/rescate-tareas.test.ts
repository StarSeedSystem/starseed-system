import { describe, expect, it } from "vitest";
import { aplicarRescate, clasificarAtascadas, type Tarea } from "../rescate-tareas";

const AHORA = 1_800_000_000_000;
const MIN = 60_000;

const tarea = (o: Partial<Tarea> = {}): Tarea => ({
  id: "t1",
  estado: "en-cola",
  desde: AHORA,
  intentos: 0,
  ...o,
});

describe("clasificarAtascadas", () => {
  it("una tarea en arranque hace más de 10 min se marca para fallar sin reintento", () => {
    const tareas = [tarea({ estado: "en-arranque", desde: AHORA - 11 * MIN })];
    expect(clasificarAtascadas(tareas, AHORA).get("t1")).toBe("fallar-sin-reintento");
  });

  it("una tarea en arranque con menos de 10 min no se toca", () => {
    const tareas = [tarea({ estado: "en-arranque", desde: AHORA - 9 * MIN })];
    expect(clasificarAtascadas(tareas, AHORA).has("t1")).toBe(false);
  });

  it("en el borde exacto de 10 min no se toca", () => {
    const tareas = [tarea({ estado: "en-arranque", desde: AHORA - 10 * MIN })];
    expect(clasificarAtascadas(tareas, AHORA).has("t1")).toBe(false);
  });

  it("una tarea en cola hace más de 60 s se marca para recoger", () => {
    const tareas = [tarea({ estado: "en-cola", desde: AHORA - 61_000 })];
    expect(clasificarAtascadas(tareas, AHORA).get("t1")).toBe("recoger");
  });

  it("una tarea en cola con menos de 60 s no se toca", () => {
    const tareas = [tarea({ estado: "en-cola", desde: AHORA - 59_000 })];
    expect(clasificarAtascadas(tareas, AHORA).has("t1")).toBe(false);
  });

  it("en el borde exacto de 60 s no se toca", () => {
    const tareas = [tarea({ estado: "en-cola", desde: AHORA - 60_000 })];
    expect(clasificarAtascadas(tareas, AHORA).has("t1")).toBe(false);
  });

  it("las tareas en curso, hechas y fallidas no se tocan", () => {
    const tareas = [
      tarea({ id: "a", estado: "en-curso", desde: AHORA - 100 * MIN }),
      tarea({ id: "b", estado: "hecha", desde: AHORA - 100 * MIN }),
      tarea({ id: "c", estado: "fallida", desde: AHORA - 100 * MIN }),
    ];
    expect(clasificarAtascadas(tareas, AHORA).size).toBe(0);
  });

  it("en-curso no se rescata aunque lleve mucho tiempo", () => {
    const tareas = [tarea({ estado: "en-curso", desde: AHORA - 60 * MIN })];
    expect(clasificarAtascadas(tareas, AHORA).size).toBe(0);
  });
});

describe("aplicarRescate", () => {
  it("recoger pasa de en-cola a en-arranque e incrementa intentos", () => {
    const tareas = [tarea({ id: "t1", estado: "en-cola", desde: AHORA - 2 * MIN, intentos: 1 })];
    const acciones = new Map([["t1", "recoger" as const]]);
    const res = aplicarRescate(tareas, acciones, AHORA);
    expect(res[0]).toMatchObject({ estado: "en-arranque", intentos: 2, desde: AHORA });
  });

  it("fallar-sin-reintento pasa a fallida con motivo arranque-atascado", () => {
    const tareas = [tarea({ id: "t1", estado: "en-arranque", desde: AHORA - 15 * MIN, intentos: 2 })];
    const acciones = new Map([["t1", "fallar-sin-reintento" as const]]);
    const res = aplicarRescate(tareas, acciones, AHORA);
    expect(res[0]).toMatchObject({ estado: "fallida", motivo: "arranque-atascado" });
  });

  it("al cuarto intento (ya con 3) falla con motivo sin-intentos", () => {
    const tareas = [tarea({ id: "t1", estado: "en-cola", desde: AHORA - 2 * MIN, intentos: 3 })];
    const acciones = new Map([["t1", "recoger" as const]]);
    const res = aplicarRescate(tareas, acciones, AHORA);
    expect(res[0]).toMatchObject({ estado: "fallida", motivo: "sin-intentos" });
  });

  it("con 3 intentos pasados (por encima del máximo) también falla", () => {
    const tareas = [tarea({ id: "t1", estado: "en-cola", desde: AHORA - 2 * MIN, intentos: 5 })];
    const acciones = new Map([["t1", "recoger" as const]]);
    const res = aplicarRescate(tareas, acciones, AHORA);
    expect(res[0]).toMatchObject({ estado: "fallida", motivo: "sin-intentos" });
  });

  it("las tareas sin acción se devuelven igual", () => {
    const tareas = [
      tarea({ id: "a", estado: "en-cola", desde: AHORA }),
      tarea({ id: "b", estado: "hecha", desde: AHORA - 5 * MIN }),
    ];
    const res = aplicarRescate(tareas, new Map(), AHORA);
    expect(res[0].estado).toBe("en-cola");
    expect(res[1].estado).toBe("hecha");
  });

  it("no muta la entrada", () => {
    const tareas = [tarea({ id: "t1", estado: "en-cola", desde: AHORA - 2 * MIN, intentos: 0 })];
    const antes = JSON.parse(JSON.stringify(tareas));
    const acciones = new Map([["t1", "recoger" as const]]);
    aplicarRescate(tareas, acciones, AHORA);
    expect(tareas).toEqual(antes);
  });

  it("es idempotente: aplicarlo dos veces da el mismo resultado", () => {
    const tareas = [
      tarea({ id: "a", estado: "en-cola", desde: AHORA - 2 * MIN, intentos: 0 }),
      tarea({ id: "b", estado: "en-arranque", desde: AHORA - 15 * MIN, intentos: 1 }),
    ];
    const accionesA = new Map([["a", "recoger" as const], ["b", "fallar-sin-reintento" as const]]);
    const primera = aplicarRescate(tareas, accionesA, AHORA);
    expect(primera[0]).toMatchObject({ estado: "en-arranque", intentos: 1 });
    expect(primera[1]).toMatchObject({ estado: "fallida", motivo: "arranque-atascado" });

    const segunda = aplicarRescate(primera, accionesA, AHORA);
    expect(segunda).toEqual(primera);
  });

  it("aplicar dos veces seguidas el rescate de cola no vuelve a incrementar intentos", () => {
    const tareas = [tarea({ id: "t1", estado: "en-cola", desde: AHORA - 2 * MIN, intentos: 0 })];
    const acciones = new Map([["t1", "recoger" as const]]);
    const primera = aplicarRescate(tareas, acciones, AHORA);
    const segunda = aplicarRescate(primera, acciones, AHORA + 5 * MIN);
    expect(segunda[0]).toMatchObject({ estado: "en-arranque", intentos: 1, desde: AHORA });
  });
});
