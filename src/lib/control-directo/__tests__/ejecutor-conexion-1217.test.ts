import { describe, it, expect, vi, afterEach } from "vitest";
import { ejecutarOrden, ejecutorDeSesion, __resetPuertos, type ContextoEjecucion } from "../ejecutor";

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
});
