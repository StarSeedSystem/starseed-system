<<<<<<< HEAD
/**
 * IMG-agentes-reimaginada-profunda-corregir-te-d2 (parte 2) · planificación del
 * respiro del temporizador de la guía. Función pura: entrada (última
 * interacción, ahora, respiro) → salida (cuándo revisar y cuánto esperar). Sin
 * red, sin disco, sin window.
 */
import { describe, expect, it } from "vitest";
import {
  RESPIRO_POR_DEFECTO_MS,
  planificarRespiro,
} from "../use-timeout-interaction";

describe("planificarRespiro", () => {
  it("usa el respiro de la guía (900 ms) cuando no se indica otro", () => {
    expect(RESPIRO_POR_DEFECTO_MS).toBe(900);
    const plan = planificarRespiro(1_000, 1_000);
    expect(plan.esperaMs).toBe(RESPIRO_POR_DEFECTO_MS);
    expect(plan.revisarEnMs).toBe(1_000 + RESPIRO_POR_DEFECTO_MS);
  });

  it("con una interacción reciente espera solo lo que falta del respiro", () => {
    const plan = planificarRespiro(10_000 - 100, 10_000, 900);
    expect(plan).toEqual({
      ultimaInteraccionMs: 9_900,
      revisarEnMs: 10_800,
      esperaMs: 800,
    });
  });

  it("con el respiro ya cumplido no hace esperar: revisa de inmediato", () => {
    const plan = planificarRespiro(10_000 - 5_000, 10_000, 900);
    expect(plan.esperaMs).toBe(0);
    expect(plan.revisarEnMs).toBe(5_900);
  });

  it("justo en el límite del respiro la espera es cero", () => {
    expect(planificarRespiro(9_100, 10_000, 900).esperaMs).toBe(0);
    expect(planificarRespiro(9_101, 10_000, 900).esperaMs).toBe(1);
  });

  it("sin señal de interacción revisa de inmediato sin inventar una marca", () => {
    for (const sinSenal of [0, null, undefined, Number.NaN, -5, Number.POSITIVE_INFINITY]) {
      const plan = planificarRespiro(sinSenal, 4_200, 900);
      expect(plan).toEqual({
        ultimaInteraccionMs: 0,
        revisarEnMs: 4_200,
        esperaMs: 0,
      });
    }
  });

  it("un respiro inválido no espera: la puerta de apertura decidirá", () => {
    for (const respiroInvalido of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(planificarRespiro(9_900, 10_000, respiroInvalido).esperaMs).toBe(0);
    }
  });

  it("un `ahora` inválido se normaliza a 0 y no produce esperas negativas", () => {
    expect(planificarRespiro(1_000, Number.NaN, 900).esperaMs).toBe(1_900);
    expect(planificarRespiro(1_000, Number.NaN, 900).revisarEnMs).toBe(1_900);
=======
import { describe, expect, it } from "vitest";
import {
  ESPERA_INACTIVIDAD_MS,
  ESPERA_MAXIMA_MS,
  msParaAbrirGuia,
} from "../use-timeout-interaction";

const T0 = 1_000_000;

describe("msParaAbrirGuia · el temporizador no interrumpe la navegación", () => {
  it("sin interacción todavía, espera la inactividad completa", () => {
    expect(msParaAbrirGuia({ pedidoEn: T0, ultimaInteraccion: T0 }, T0)).toBe(
      ESPERA_INACTIVIDAD_MS,
    );
  });

  it("con la persona inactiva el tiempo acordado, abre ya (0)", () => {
    expect(
      msParaAbrirGuia({ pedidoEn: T0, ultimaInteraccion: T0 }, T0 + ESPERA_INACTIVIDAD_MS),
    ).toBe(0);
  });

  it("un gesto reciente reinicia la cuenta: devuelve lo que falta desde ese gesto", () => {
    const estado = { pedidoEn: T0, ultimaInteraccion: T0 + 800 };
    expect(msParaAbrirGuia(estado, T0 + 1000)).toBe(ESPERA_INACTIVIDAD_MS - 200);
  });

  it("nunca se aplaza más allá del techo, aunque no pare de interactuar", () => {
    const estado = { pedidoEn: T0, ultimaInteraccion: T0 + ESPERA_MAXIMA_MS - 1 };
    expect(msParaAbrirGuia(estado, T0 + ESPERA_MAXIMA_MS)).toBe(0);
  });

  it("cerca del techo devuelve solo lo que queda hasta él, no otra espera completa", () => {
    const ahora = T0 + ESPERA_MAXIMA_MS - 300;
    expect(msParaAbrirGuia({ pedidoEn: T0, ultimaInteraccion: ahora }, ahora)).toBe(300);
  });

  it("acepta umbrales propios y nunca deja el techo por debajo de la inactividad", () => {
    const estado = { pedidoEn: T0, ultimaInteraccion: T0 };
    const opciones = { esperaInactividadMs: 500, esperaMaximaMs: 1000 };
    expect(msParaAbrirGuia(estado, T0 + 100, opciones)).toBe(400);
    expect(
      msParaAbrirGuia(estado, T0 + 100, { esperaInactividadMs: 500, esperaMaximaMs: 100 }),
    ).toBe(400);
  });

  it("con un reloj que va hacia atrás no dispara antes de tiempo", () => {
    expect(msParaAbrirGuia({ pedidoEn: T0 + 500, ultimaInteraccion: T0 + 500 }, T0)).toBe(
      ESPERA_INACTIVIDAD_MS,
    );
>>>>>>> e05485cf0 (salvavidas · IMG-agentes-reimaginada-profunda-corregir-te: trabajo del agente antes de las puertas (tsc / vitest))
  });
});
