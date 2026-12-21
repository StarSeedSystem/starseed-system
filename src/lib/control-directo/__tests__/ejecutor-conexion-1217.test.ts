// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { ejecutarOrden, ejecutorDeSesion, __resetPuertos, __setPuertosMock, type ContextoEjecucion } from "../ejecutor";
import { SesionControl, crearPlanificadorFalso } from "../sesion";
import { pasarCompuerta } from "../compuerta";
import { parsearLinea, type Orden } from "../gramatica";

const o = (l: string) => parsearLinea(l) as Orden;
const elementoEn = () => document.body;

const ctxOS: ContextoEjecucion = { destino: "os", modo: "conducir", nivelDestino: "controlar", dispositivoId: "d1" };

afterEach(() => __resetPuertos());

describe("ejecutor · conexión con SesionControl y puertos reales", () => {
  it("ejecutorDeSesion manda la acción al puerto Mausbot", async () => {
    const anunciarAccion = vi.fn();
    const puertos = { mausbot: { puedeActuar: async () => ({ ok: true, requiereConfirmacion: false }), anunciarAccion }, dom: { elementoEn } };
    const r = await ejecutorDeSesion(ctxOS, puertos)({ tipo: "click", objetivo: "10,10", reversible: true, orden: o("click 10 10") });
    expect(r.ok).toBe(true);
    expect(anunciarAccion).toHaveBeenCalledTimes(1);
  });

  it("ejecutorDeSesion devuelve el código y el motivo si el ejecutor rechaza (no lanza: la sesión lo devuelve al modelo)", async () => {
    const puertos = { mausbot: { puedeActuar: async () => ({ ok: false, motivo: "agente apagado" }), anunciarAccion: vi.fn() } };
    const r = await ejecutorDeSesion(ctxOS, puertos)({ tipo: "click", objetivo: "1,1", reversible: true, orden: o("click 1 1") });
    expect(r).toMatchObject({ ok: false, codigo: "level_denied", motivo: "agente apagado" });
  });

  it("sin puertos inyectados usa los reales: esta neurona dice capacidad no disponible", async () => {
    const r = await ejecutarOrden(o("click 1 1"), { ...ctxOS, destino: "neurona-propia" });
    expect(r.ejecutado).toBe(false);
    expect(r.codigo).toBe("native_gate_missing");
  });

  it("sin puertos inyectados el destino os llega al Mausbot real", async () => {
    const r = await ejecutarOrden(o("click 1 1"), ctxOS);
    expect(r.codigo).not.toBe("no_port");
  });

  it("SesionControl sin ejecutor propio usa el ejecutor del OS hacia el Mausbot", async () => {
    const anunciarAccion = vi.fn();
    __setPuertosMock({ mausbot: { puedeActuar: async () => ({ ok: true, requiereConfirmacion: false }), anunciarAccion }, dom: { elementoEn } });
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
