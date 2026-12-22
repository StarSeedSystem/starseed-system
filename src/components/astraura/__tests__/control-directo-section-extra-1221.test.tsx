/**
 * FOR1221A · Extra validaciones FFS1221-22
 * Pruebas de aceptación para tolerancia, atajos y textos fijos.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, fireEvent, screen, act } from "@testing-library/react";
import { ControlDirectoSection } from "../control-directo-section";
import { EVENTO_AJUSTES_CONTROL, leerAjustesControl } from "@/lib/control-directo/perfil";

const AHORA = () => "2026-12-21T00:00:00.000Z";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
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
    fireEvent.click(screen.getByRole("button", { name: "Grabar nuevo atajo para hablar" }));
    act(() => {
      fireEvent.keyDown(window, { ctrlKey: true, shiftKey: true, key: "H" });
    });
    const a1 = leerAjustesControl();
    expect(a1.atajos.hablar).toBe("ctrl+shift+h");
    fireEvent.click(screen.getByRole("button", { name: "Grabar nuevo atajo para abrir" }));
    act(() => {
      fireEvent.keyDown(window, { ctrlKey: true, shiftKey: true, key: "H" });
    });
    const a2 = leerAjustesControl();
    expect(a2.atajos.abrir).toBe("open");
    const aviso = screen.getByRole("status");
    expect(aviso.textContent).toMatch(/choca/);
  });

  it("existe el texto «Esc dos veces lo para todo» y no hay ningún control para cambiarlo", () => {
    render(<ControlDirectoSection />);
    expect(screen.getByText(/Esc dos veces lo para todo/)).toBeTruthy();
    expect(screen.queryByRole("checkbox", { name: /esc|cierre|salir/i })).toBeNull();
  });
});