/**
 * «Tu entrada gana»: la sesión en pausa sigue sola tras 1,5 s quieta (FF-SEG-32, FF-WS-15).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar). Escrito desde la
 * descripción del encargo: falta cotejarlo con `tests/test_shutdown_control.py` y `tests/test_stop_before_send.py`.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ParadaEmergencia } from "../compuerta";
import { ControladorControlUI, admiteEntrada } from "../control-ui";
import type { ControlDirecto } from "../crear-control";
import { ajustesPorDefecto } from "../perfil";
import type { ResultadoSesion } from "../sesion";

const resultado = (final: ResultadoSesion["final"]) =>
  ({ final, plan: [], dicho: [], resumen: "", mensaje: final, tokens: 0 }) as unknown as ResultadoSesion;

/** Controlador con un motor falso cuya primera petición queda corriendo hasta `pausar()`. */
async function montar() {
  const parada = new ParadaEmergencia();
  let soltar: (r: ResultadoSesion) => void = () => {};
  let empezada: () => void = () => {};
  const enMarcha = new Promise<void>((r) => (empezada = r));
  const reanudar = vi.fn(async () => resultado("done"));
  const control = {
    parada,
    ejecutar: () => {
      empezada();
      return new Promise<ResultadoSesion>((r) => (soltar = r));
    },
    reanudar,
    detener: () => {},
    registrarEsc: (t: number) => parada.registrarEsc(t),
    registrarEntradaUsuario: () => {},
  } as unknown as ControlDirecto;
  const ajustes = ajustesPorDefecto();
  ajustes.primerUso = "elegido";
  ajustes.historial.guardar = false;
  const c = new ControladorControlUI({ leerAjustes: () => ajustes, objetivo: () => null, crear: () => control, reloj: () => Date.now() });
  c.abrir("orbe");
  const tarea = c.pedir("ordena las notas");
  await enMarcha;
  vi.setSystemTime(0);
  const pausar = async () => {
    soltar(resultado("paused"));
    await tarea;
  };
  return { c, reanudar, pausar };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("reanudar sola tras 1,5 s quieta", () => {
  it("entrada en t=0 y nada más: reanuda en t=1500 y no antes, una sola vez", async () => {
    const { c, reanudar, pausar } = await montar();
    c.registrarEntradaUsuario();
    await pausar();
    expect(c.getSnapshot().mensaje).toBe("En pausa: sigues tú. Continúo cuando dejes el ratón 1,5 s");
    await vi.advanceTimersByTimeAsync(1499);
    expect(reanudar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(reanudar).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reanudar).toHaveBeenCalledTimes(1);
    expect(c.getSnapshot().estado).toBe("hecho");
  });

  it("una entrada en t=1000 reinicia la espera: reanuda en t=2500", async () => {
    const { c, reanudar, pausar } = await montar();
    c.registrarEntradaUsuario();
    await pausar();
    await vi.advanceTimersByTimeAsync(1000);
    c.registrarEntradaUsuario();
    await vi.advanceTimersByTimeAsync(1499);
    expect(reanudar).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(reanudar).toHaveBeenCalledTimes(1);
  });

  it("Esc dos veces en medio: nunca se reanuda", async () => {
    const { c, reanudar, pausar } = await montar();
    c.registrarEntradaUsuario();
    await pausar();
    await vi.advanceTimersByTimeAsync(1400);
    c.registrarEsc();
    await vi.advanceTimersByTimeAsync(900);
    expect(c.registrarEsc()).toBe(true);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reanudar).not.toHaveBeenCalled();
    expect(c.getSnapshot().final).toBe("stopped");
  });

  it("cerrar la caja cancela la reanudación, también al volver a abrirla", async () => {
    const { c, reanudar, pausar } = await montar();
    c.registrarEntradaUsuario();
    await pausar();
    c.cerrar();
    c.abrir("orbe");
    c.registrarEntradaUsuario();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(reanudar).not.toHaveBeenCalled();
    expect(admiteEntrada(c.getSnapshot())).toBe(false);
  });

  it("en pausa se sigue admitiendo la entrada (la escucha del ratón no se apaga)", () => {
    expect(admiteEntrada({ corriendo: false, final: "paused" })).toBe(true);
    expect(admiteEntrada({ corriendo: true, final: null })).toBe(true);
    expect(admiteEntrada({ corriendo: false, final: "done" })).toBe(false);
  });
});
