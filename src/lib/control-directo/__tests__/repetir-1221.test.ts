// @vitest-environment jsdom
/**
 * FRE1221E · Repetir una sesión guardada en ensayo.
 * Vectores de Freefall: `tests/test_replay.py`, `tests/test_replay_path.py`,
 * `tests/test_replay_tail.py`, `tests/test_replay_bom.py`.
 * Ids del inventario: FF-CLI-22, FF-APP-82.
 */
import { describe, expect, it, vi } from "vitest";
import { crearPlanificadorFalso } from "../sesion";
import { repetirEnEnsayo, type RegistroSesion } from "../repetir";
import type { LineaPlan, EstadoFinal } from "../sesion";

function crearRegistro(base: Partial<RegistroSesion> = {}): RegistroSesion {
  const plan: LineaPlan[] = [
    { turno: 1, indice: 1, linea: 'click 10 10', origen: "planificador", veredicto: "permitir", motivo: undefined, ejecutada: false, simulada: true },
    { turno: 1, indice: 2, linea: 'type "hola"', origen: "planificador", veredicto: "permitir", motivo: undefined, ejecutada: false, simulada: true },
    { turno: 2, indice: 3, linea: "done listo", origen: "planificador", veredicto: "permitir", motivo: undefined, ejecutada: false, simulada: true },
  ];
  return {
    peticion: "prepara la nota de hoy",
    plan,
    final: "done",
    resumen: "listo",
    turnos: 2,
    modoOriginal: "conducir",
    ...base,
  };
}

describe("repetirEnEnsayo · FF-CLI-22, FF-APP-82", () => {
  it("un registro de 2 turnos produce el mismo plan con el planificador falso", async () => {
    const registro = crearRegistro();
    const resultado = await repetirEnEnsayo(registro);

    expect(resultado.final).toBe("done");
    expect(resultado.turnos).toBe(2);
    expect(resultado.resumen).toBe("listo");
    expect(resultado.plan.map((l) => l.linea)).toEqual(['click 10 10', 'type "hola"', "done listo"]);
    expect(resultado.plan.every((l) => l.simulada === true && l.ejecutada === false)).toBe(true);
    expect(resultado.plan.map((l) => l.veredicto)).toEqual(["permitir", "permitir", "permitir"]);
  });

  it("pedir modo:\"conducir\" sigue siendo ensayo y el ejecutor no se llama", async () => {
    const registro = crearRegistro({ modoOriginal: "conducir" });
    const ejecutor = vi.fn(async () => ({ ok: true }));

    const resultado = await repetirEnEnsayo(registro, {
      ejecutor: ejecutor as any,
    } as any);

    expect(resultado.final).toBe("done");
    expect(ejecutor).not.toHaveBeenCalled();
    expect(resultado.plan.every((l) => l.simulada === true)).toBe(true);
  });

  it("un type sin texto se marca y no se ejecuta", async () => {
    const registro = crearRegistro({
      plan: [
        { turno: 1, indice: 1, linea: "type", origen: "planificador", veredicto: "permitir", motivo: undefined, ejecutada: false, simulada: true },
        { turno: 2, indice: 2, linea: "done", origen: "planificador", veredicto: "permitir", motivo: undefined, ejecutada: false, simulada: true },
      ],
    });

    const resultado = await repetirEnEnsayo(registro);

    expect(resultado.plan[0].linea).toContain("texto no guardado");
    expect(resultado.plan[0].veredicto).toBe("rechazada");
    expect(resultado.plan[0].ejecutada).toBe(false);
  });
});