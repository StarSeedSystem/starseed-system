import { describe, it, expect, vi, afterEach } from "vitest";
import { ejecutarOrden, ejecutorDeSesion, __resetPuertos, __setPuertosMock, type ContextoEjecucion } from "../ejecutor";
import { SesionControl, crearPlanificadorFalso } from "../sesion";
import { pasarCompuerta } from "../compuerta";

const ctxOS: ContextoEjecucion = { destino: "os", modo: "conducir", nivelDestino: "controlar", dispositivoId: "d1" };

afterEach(() => __resetPuertos());

describe("ejecutor · conexión con SesionControl y puertos reales", () => {
  it("ejecutorDeSesion manda la acción al puerto Mausbot", async () => {
    const anunciarAccion = vi.fn();
    const puertos = { mausbot: { puedeActuar: async () => ({ ok: true, requiereConfirmacion: false }), anunciarAccion } };
    const r = await ejecutorDeSesion(ctxOS, puertos)({ tipo: "click", objetivo: "#guardar", reversible: true });
    expect(r.ok).toBe(true);
    expect(anunciarAccion).toHaveBeenCalledTimes(1);
  });

  it("ejecutorDeSesion lanza el motivo si el ejecutor rechaza", async () => {
    const puertos = { mausbot: { puedeActuar: async () => ({ ok: false, motivo: "agente apagado" }), anunciarAccion: vi.fn() } };
    await expect(ejecutorDeSesion(ctxOS, puertos)({ tipo: "click", objetivo: "#x", reversible: true })).rejects.toThrow("agente apagado");
  });

  it("sin puertos inyectados usa los reales: esta neurona dice capacidad no disponible", async () => {
    const r = await ejecutarOrden({ tipo: "click", objetivo: "#x" }, { ...ctxOS, destino: "neurona-propia" });
    expect(r.ejecutado).toBe(false);
    expect(r.motivo).toMatch(/Capacidad no disponible/);
  });

  it("sin puertos inyectados el destino os llega al Mausbot real", async () => {
    const r = await ejecutarOrden({ tipo: "click", objetivo: "#x" }, ctxOS);
    expect(r.motivo).not.toMatch(/Puerto Mausbot no disponible/);
  });

  it("SesionControl sin ejecutor propio usa el ejecutor del OS hacia el Mausbot", async () => {
    const anunciarAccion = vi.fn();
    __setPuertosMock({ mausbot: { puedeActuar: async () => ({ ok: true, requiereConfirmacion: false }), anunciarAccion } });
    const sesion = new SesionControl({
      // Un verbo de la gramática ya no es frase instantánea: lo escribe el planificador (FGR1221A).
      planificador: crearPlanificadorFalso(["click 10 20"]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
      compuerta: async (a, c) => pasarCompuerta(a, c),
      modo: "conducir",
      nivelDestino: "controlar",
      destino: { destino: "os", dispositivoId: "d1" },
    });
    const r = await sesion.iniciar("guarda el documento");
    expect(r.estado).toBe("completada");
    expect(anunciarAccion).toHaveBeenCalledTimes(1);
    expect(anunciarAccion.mock.calls[0][0]).toMatchObject({ deviceId: "d1", tipo: "click" });
  });
});
