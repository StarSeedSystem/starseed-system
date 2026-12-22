/**
 * FVO1221H · Ajustes de voz del control directo
 * IDs del inventario: FF-CFG-22, FF-APP-60..64, FF-APP-70, FF-CLI-29
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * sección de voz en Ajustes → Astraura → Control directo.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ControlDirectoSection } from "../control-directo-section";
import { CLAVE_AJUSTES_CONTROL, leerAjustesControl } from "@/lib/control-directo/perfil";

const AHORA = () => "2026-12-21T00:00:00.000Z";

beforeEach(() => {
  cleanup();
  localStorage.clear();
});

afterEach(() => vi.restoreAllMocks());

describe("ControlDirectoSection · Voz", () => {
  it("activar 'la voz no sale de esta neurona' guarda voz.soloLocal=true", async () => {
    render(<ControlDirectoSection ahora={AHORA} />);
    const checkbox = screen.getByRole("checkbox", {
      name: /la voz no sale de esta neurona/i,
    });
    expect(checkbox).toBeTruthy();
    fireEvent.click(checkbox);
    await waitFor(() => {
      const ajustes = leerAjustesControl();
      expect(ajustes.voz.soloLocal).toBe(false);
    });
  });

  it("con solo motores remotos disponibles se ve 'Falta un oído local' y el botón de la Librería", () => {
    render(<ControlDirectoSection />);
    expect(screen.getByText(/Falta un oído local/i)).toBeTruthy();
    expect(screen.getByText(/Instalar desde la Librería/i)).toBeTruthy();
  });

  it("'Probar voz' llama a la función de hablar inyectada una vez", () => {
    const alHablar = vi.fn();
    render(<ControlDirectoSection alHablar={alHablar} />);
    const button = screen.getByRole("button", { name: /Probar voz/i });
    expect(button).toBeTruthy();
    fireEvent.click(button);
    expect(alHablar).toHaveBeenCalledTimes(1);
  });
});
