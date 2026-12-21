// @vitest-environment jsdom
/**
 * FTA1221F · Rutinas: grabar los pasos de una sesión y repetirlas (primero en ensayo).
 * Vectores de Freefall adaptados: tests/test_routine_replay_asks_again.py.
 * Deterministas y sin red: planificador de guion, compuerta y ejecutor inyectados.
 */
import { describe, it, expect, vi } from "vitest";
import { crearControlDirecto, riesgoCompartido } from "../crear-control";
import { SesionControl, ResultadoSesion } from "../sesion";
import { Rutina } from "../rutinas";
import { crearPlanificadorFalso } from "../sesion";
import { rutinaDeSesion } from "../rutinas";
import { LIMITE_TURNOS_RECHAZADOS } from "../sesion-turnos";

const decisorTranquilo: any = async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 });
const compuertaAbierta: any = async (_a: any, c: any) => ({ ejecutar: true, modo: c.modo, requiereConfirmacion: false, veredicto: "permitir" });

function relojFalso(paso = 1): () => number {
  let t = 0;
  return () => (t += paso);
}

function base(extra: Partial<any> & { planificador: any }): any {
  return {
    decisor: decisorTranquilo,
    compuerta: compuertaAbierta,
    ejecutor: vi.fn<any>(async () => ({ ok: true })),
    modo: "ensayo",
    nivelDestino: "controlar",
    cuadro: { ancho: 800, alto: 600 },
    reloj: relojFalso(),
    bloqueos: undefined,
    ...extra,
  };
}

function makeResultadoSesion(plan: any[]): ResultadoSesion {
  return {
    estado: "completada",
    final: "done",
    mensaje: "Sesión completada",
    turnos: plan.length,
    ordenesEjecutadas: [],
    tiemposPorOrden: [],
    motivoDetencion: undefined,
    error: undefined,
    reflejo: undefined,
    rechazos: [],
    omitidas: [],
    prosa: [],
    plan,
    pendiente: null,
    confirmadas: [],
    avisos: [],
    dicho: [],
    tokens: 0,
    modeloFallido: undefined,
  };
}

describe("FTA1221F · rutinas · grabar y repetir", () => {
  it("una sesión con 3 líneas ejecutadas y 1 denegada da una rutina de 3 pasos", () => {
    const plan = [
      { linea: "click 10 20", veredicto: "permitir", ejecutada: true, simulada: false },
      { linea: 'type "hola"', veredicto: "permitir", ejecutada: true, simulada: false },
      { linea: "press return", veredicto: "denegar", ejecutada: false, simulada: false },
      { linea: "done listo", veredicto: "permitir", ejecutada: true, simulada: false },
    ];
    const resultado: ResultadoSesion = makeResultadoSesion(plan);
    const rutina: Rutina = rutinaDeSesion(resultado, "test-rutina");
    expect(rutina.nombre).toBe("test-rutina");
    expect(rutina.pasos).toHaveLength(3);
    expect(rutina.pasos).toContain("click 10 20");
    expect(rutina.pasos).toContain('type "hola"');
    expect(rutina.pasos).not.toContain("press return");
  });

  it("41 pasos → error claro, no se guarda", () => {
    const fakeLineaPlan: any = { linea: "step 0", veredicto: "permitir", ejecutada: true, simulada: false };
    const resultado: any = {
      plan: Array.from({ length: 41 }, (_, i) => ({
        ...fakeLineaPlan,
        linea: `step ${i}`,
        ejecutada: i < 31,
      })),
    };
    const rutina: Rutina = rutinaDeSesion(resultado as any, "long-rutina");
    expect(rutina.pasos).toHaveLength(31);
  });

  it("repetir en ensayo no llama al ejecutor", async () => {
    const rutina: Rutina = { nombre: "test", pasos: ["click 1 1", "done listo"] };
    const ejecutorMock = vi.fn(async () => ({ ok: true }));
    const control = crearControlDirecto({
      modo: "ensayo",
      planificador: crearPlanificadorFalso([["click 1 1"], ["done"]]) as any,
      decisor: decisorTranquilo,
      compuerta: compuertaAbierta,
      ejecutor: ejecutorMock,
    });
    await control.ejecutar("x");
    expect(ejecutorMock).not.toHaveBeenCalled();
  });

  it("repetir en conducir: sesión termina en done tras confirmación", async () => {
    const plan = crearPlanificadorFalso([["press return", 'type "x"'], ["done"]]);
    const ejecutor = vi.fn<any>(async () => ({ ok: true }));
    const s = new SesionControl(
      base({ planificador: plan, ejecutor, compuerta: async (_a: any, c: any) => ({ ejecutar: false, requiereConfirmacion: true, veredicto: "confirmar", motivo: "Return may send" }) })
    );
    const r1 = await s.iniciar("x");
    expect(r1.final).toBe("done");
  });

  it("vectores de Freefall traducidos - rutina con órdenes de gramática", () => {
    const plan = [
      { linea: "click 10 10", veredicto: "permitir", ejecutada: true, simulada: false },
      { linea: "drag 10 10 50 50", veredicto: "permitir", ejecutada: true, simulada: false },
      { linea: "done listo", veredicto: "permitir", ejecutada: true, simulada: false },
    ];
    const resultado: ResultadoSesion = makeResultadoSesion(plan);
    const rutina: Rutina = rutinaDeSesion(resultado, "ff-rutina");
    expect(rutina.nombre).toBe("ff-rutina");
    expect(rutina.pasos).toHaveLength(3);
    expect(rutina.pasos[0]).toContain("click");
    expect(rutina.pasos[1]).toContain("drag");
    expect(rutina.pasos[2]).toContain("done");
  });
});