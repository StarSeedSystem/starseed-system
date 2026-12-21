/**
 * FRV1221A · regresión de la revisión adversarial (parte de interfaz): Esc×2 y «tu entrada gana»
 * solo cuentan eventos de la persona (`event.isTrusted`). Los eventos que fabrica el propio
 * ejecutor (Escape, clics) o cualquier script de la página no pueden parar ni pausar la sesión.
 * Vector de Freefall: `KillSwitch` e `InputArbiter` escuchan entrada física, no la inyectada.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ControladorControlUI } from "@/lib/control-directo/control-ui";
import type { ControlDirecto } from "@/lib/control-directo/crear-control";
import { EjecutorControl } from "@/lib/control-directo/ejecutor";
import { parsearLinea } from "@/lib/control-directo/gramatica";
import { ajustesPorDefecto, aplicarParcheControl } from "@/lib/control-directo/perfil";
import { CompaneroControl } from "../companero-control";

function controlador() {
  const a = aplicarParcheControl(ajustesPorDefecto(), { primerUso: "elegido", modo: "fondo" });
  const control = { ejecutar: vi.fn(), confirmar: vi.fn(), reanudar: vi.fn(), detener: vi.fn(), registrarEsc: vi.fn(() => false), registrarEntradaUsuario: vi.fn() } as unknown as ControlDirecto;
  const c = new ControladorControlUI({ leerAjustes: () => a, guardarAjustes: () => a, objetivo: () => null, crear: () => control });
  const esc = vi.spyOn(c, "registrarEsc");
  const entrada = vi.spyOn(c, "registrarEntradaUsuario");
  return { c, esc, entrada };
}

function sinteticos() {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  document.body.dispatchEvent(new WheelEvent("wheel", { bubbles: true }));
  document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("entrada real · los eventos sintéticos no paran ni pausan", () => {
  it("Escape×2, puntero, rueda y teclas fabricadas por script no llegan a registrarEsc ni a registrarEntradaUsuario", () => {
    const { c, esc, entrada } = controlador();
    render(<CompaneroControl controlador={c} />);
    sinteticos();
    expect(esc).not.toHaveBeenCalled();
    expect(entrada).not.toHaveBeenCalled();
  });

  it("el Escape y el clic que inyecta el propio ejecutor tampoco cuentan como de la persona", async () => {
    const { c, esc, entrada } = controlador();
    render(<CompaneroControl controlador={c} />);
    document.body.innerHTML += `<button id="b">Uno</button>`;
    (document.getElementById("b") as HTMLButtonElement).focus();
    const ej = new EjecutorControl(
      { destino: "os", modo: "conducir", nivelDestino: "controlar" },
      { mausbot: { puedeActuar: async () => ({ ok: true }), anunciarAccion: () => {} }, dom: { elementoEn: () => document.getElementById("b") } as never },
    );
    for (const l of ["press escape", "press escape", "click 5 5"]) {
      const o = parsearLinea(l, { ancho: 800, alto: 600 });
      if (!o || o.tipo !== "orden") throw new Error(l);
      await ej.ejecutar(o, { confirmado: true });
    }
    expect(esc).not.toHaveBeenCalled();
    expect(entrada).not.toHaveBeenCalled();
  });

  it("control: con `confiarSinteticos` (solo pruebas) los mismos eventos sí se registran", () => {
    const { c, esc, entrada } = controlador();
    render(<CompaneroControl controlador={c} confiarSinteticos />);
    sinteticos();
    expect(esc).toHaveBeenCalledTimes(2);
    expect(entrada).toHaveBeenCalled();
  });
});
