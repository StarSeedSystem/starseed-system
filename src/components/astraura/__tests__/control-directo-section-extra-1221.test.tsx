/**
 * FOR1221A · Extra validaciones FFS1221-22
 * Pruebas de aceptación para tolerancia, atajos y textos fijos.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { ControlDirectoSection } from "../control-directo-section";
import { CLAVE_AJUSTES_CONTROL, leerAjustesControl, EVENTO_AJUSTES_CONTROL } from "@/lib/control-directo/perfil";
import { act } from "react";

const AHORA = () => "2026-12-21T00:00:00.000Z";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

afterEach(() => {
  window.removeEventListener?.("keydown", window.__testKeydownHandler__);
});

describe("ControlDirectoSection extra", () => {
  it("cambiar la tolerancia a «Asistida» guarda entrada.tolerancia y emite EVENTO_AJUSTES_CONTROL", () => {
    const onEvent = vi.fn();
    window.addEventListener(EVENTO_AJUSTES_CONTROL, onEvent, { once: true });
    render(<ControlDirectoSection ahora={AHORA} />);
    fireEvent.change(
      screen.getByLabelText(/Tolerancia/) as HTMLSelectElement,
      { target: { value: "asistida" } }
    );
    const a = leerAjustesControl();
    expect(a.entrada.tolerancia).toBe("asistida");
    expect(onEvent).toHaveBeenCalledTimes(1);
  });

  it("grabar ctrl+shift+h como hablar y luego el mismo como abrir muestra aviso de conflicto y no guarda el segundo", () => {
    render(<ControlDirectoSection ahora={AHORA} />);
    fireEvent.keyDown(document.documentElement, { ctrlKey: true, shiftKey: true, key: "h" });
    const a1 = leerAjustesControl();
    expect(a1.atajos.hablar).toBe("ctrl+shift+h");
    fireEvent.keyDown(document.documentElement, { ctrlKey: true, shiftKey: true, key: "h" });
    const a2 = leerAjustesControl();
    expect(a2.atajos.abrir).toBe("open");
    const aviso = screen.getByRole("status");
    expect(aviso.textContent).toMatch(/choca/);
  });

  it("existe el texto «Esc dos veces lo para todo» y no hay control para cambiarlo", () => {
    render(<ControlDirectoSection />);
    expect(screen.getByText(/Esc dos veces lo para todo/)).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /esc|cierre|salir/i })).toBeNull();
  });
});
