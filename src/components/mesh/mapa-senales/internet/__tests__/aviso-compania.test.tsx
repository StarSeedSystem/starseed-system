import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, it, expect } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AvisoCompania } from "../aviso-compania";

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(cleanup);

describe("Aviso Compañia", () => {
  it("se muestra al inicio", () => {
    render(<AvisoCompania />);
    const titulo = screen.getByRole("heading", {
      name: "⚠️ Aviso de compartir conexión",
    });
    expect(titulo).toBeInTheDocument();
  });

  it("al aceptar, se oculta y no vuelve a mostrar", () => {
    render(<AvisoCompania />);
    expect(screen.getByRole("button", { name: "Acepto y continuo" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Acepto y continuo" }));
    const seccion = screen.queryByRole("region", {
      name: "Aviso de compartir conexión",
    });
    expect(seccion).not.toBeInTheDocument();
  });

  it("al negar, se oculta", () => {
    render(<AvisoCompania />);
    fireEvent.click(screen.getByRole("button", { name: "No compartir" }));
    const seccion = screen.queryByRole("region", {
      name: "Aviso de compartir conexión",
    });
    expect(seccion).not.toBeInTheDocument();
  });
});