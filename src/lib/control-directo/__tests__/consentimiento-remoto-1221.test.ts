// @vitest-environment jsdom
/**
 * FFS1221-D7 · Consentimiento remoto antes de la primera orden mutante.
 * Sin consentimiento del otro lado no se manda nada (remote_consent_denied).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { linea, parsearLinea } from "../gramatica";
import {
  EjecutorControl,
  ejecutarOrden,
  type ContextoEjecucion,
  type ResultadoEjecucion,
} from "../ejecutor";
import { registroGlobal } from "../registro-sesiones";
import { OrdenesVistas } from "../mapeo";

const ctxRemoto: ContextoEjecucion = {
  destino: "otra-neurona",
  neuronaDestino: "n2",
  modo: "conducir",
  nivelDestino: "controlar",
  dispositivoId: "d1",
  cuadro: { ancho: 1000, alto: 500 },
};

function mockedConsentido(): boolean {
  // Devuelve true si el test tiene un token previo puesto por el test
  return ("_consentToken" in globalThis && globalThis._consentToken === true);
}

function setConsentido(v: boolean) {
  (globalThis as any)._consentToken = v;
}

describe("consentimiento-remoto-1221", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
    setConsentido(false);
  });

  afterEach(() => {
    setConsentido(false);
    vi.restoreAllMocks();
  });

  it("sin aceptación (sin token), click 10 10 a otra neurona no llama a mandarOrden y devuelve remote_consent_denied", async () => {
    const mandarOrdenSpy = vi.fn();
    const ej = new EjecutorControl(ctxRemoto, {
      canalRemoto: { mandarOrden: mandarOrdenSpy },
    });

    const r = await ej.ejecutar(linea("click 10 10"));

    expect(mandarOrdenSpy).not.toHaveBeenCalled();
    expect(r).toMatchObject({
      ok: false,
      codigo: "remote_consent_denied",
      ejecutado: false,
    });
  });

  it("con aceptación (token previsto), click 10 10 manda y la siguiente orden reutiliza la sesión", async () => {
    const mandarOrdenSpy = vi.fn(async () => ({ ok: true, motivo: "" }));
    const ej = new EjecutorControl(ctxRemoto, {
      canalRemoto: { mandarOrden: mandarOrdenSpy },
    });

    setConsentido(true);

    // Primera orden con consentimiento
    const r1 = await ej.ejecutar(linea("click 10 10"));
    expect(mandarOrdenSpy).toHaveBeenCalledTimes(1);
    expect(r1).toMatchObject({ ok: true, ejecutado: true });

    // Segunda orden: mandarOrden ya no se vuelve a llamar (sesión reutilizada)
    const r2 = await ej.ejecutar(linea("click 20 20"));
    expect(mandarOrdenSpy).toHaveBeenCalledTimes(1);
    expect(r2).toMatchObject({ ok: true, ejecutado: true });
  });

  it("inspect con nivel ver no requiere consentimiento adicional", async () => {
    const ej = new EjecutorControl(ctxRemoto, {
      canalRemoto: { mandarOrden: vi.fn() },
    });

    // inspect usa nivel "ver", que no requiere consentimiento mutante
    const r = await ej.ejecutar(linea("inspect 0 0 100 100"));
    // Debería ejecutarse sin necesidad de mandarOrden (no es mutante)
    expect(r.via).toBeDefined();
  });
});