import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AvisoCompania } from "../aviso-compania";

const aviso = () => screen.queryByRole("note", { name: "Aviso sobre tu compañía" });

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Aviso antes de compartir internet", () => {
  it("avisa de la compañía y de que StarSeed no cobra ni revende", () => {
    render(<AvisoCompania />);
    expect(aviso()).toHaveTextContent("Algunas compañías prohíben compartir o revender la conexión: mira tu contrato.");
    expect(aviso()).toHaveTextContent("StarSeed no cobra ni revende.");
  });

  it("se lee una vez: tras «Entendido» no vuelve", () => {
    const vista = render(<AvisoCompania />);
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(aviso()).not.toBeInTheDocument();
    vista.unmount();
    render(<AvisoCompania />);
    expect(aviso()).not.toBeInTheDocument();
  });

  it("si el aparato no deja guardar, se cierra igual", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("lleno");
    });
    render(<AvisoCompania />);
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));
    expect(aviso()).not.toBeInTheDocument();
  });
});
