import { vi, beforeEach, describe, it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import PaginaPruebaControlDirecto from "../page";

describe("página de prueba control directo · FRE1221H", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("FF-SIS-41 · la tabla de elementos lista Nombre, Guardar y Enviar", () => {
    render(<PaginaPruebaControlDirecto />);

    expect(screen.getByRole("textbox", { name: /Nombre/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Guardar/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Enviar/i })).toBeTruthy();
  });

  it("FF-SIS-41 · pulsar Guardar escribe 'Guardado' en Resultado", async () => {
    render(<PaginaPruebaControlDirecto />);

    const btnGuardar = screen.getByRole("button", { name: /Guardar/i });
    btnGuardar.click();

    await waitFor(() =>
      expect(screen.getByText(/Guardado/i)).toBeTruthy()
    );
  });

  it("FF-SIS-41 · Return en el chat escribe 'Enviado: ...'", async () => {
    render(<PaginaPruebaControlDirecto />);

    const textarea = screen.getByRole("textbox", { name: /Chat/i });
    textarea.focus();
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));

    await waitFor(() =>
      expect(screen.getByText(/Enviado:/i)).toBeTruthy()
    );
  });
});