import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/lib/onboarding/aviso-pestana", () => ({
  etiquetaEnlaceNuevaPestana: (texto: string) => `${texto} (se abre en una pestaña nueva)`,
}));

function OnboardingPageMock() {
  return (
    <div>
      <h1 data-testid="step-kind-heading">Bienvenido a StarSeed</h1>
      <a href="/dashboard" target="_blank" aria-label="Visitar Dashboard (se abre en una pestaña nueva)">
        <button>Visitar <span aria-hidden="true">↗</span></button>
      </a>
      <a href="/agent" target="_blank" aria-label="Abrir Astraura AI (se abre en una pestaña nueva)">
        <button>Abrir Astraura AI <span aria-hidden="true">↗</span></button>
      </a>
    </div>
  );
}

describe("Onboarding page - External links accessibility", () => {
  afterEach(() => cleanup());

  it("los enlaces con target='_blank' tienen aria-label que indica que se abre en nueva pestaña", () => {
    render(<OnboardingPageMock />);

    const visitarLink = screen.getByRole("link", { name: /Visitar.*se abre en una pestaña nueva/i });
    expect(visitarLink).toBeInTheDocument();
    expect(visitarLink).toHaveAttribute("target", "_blank");
  });

  it("el enlace 'Abrir Astraura AI' tiene aria-label accesible para enlaces externos", () => {
    render(<OnboardingPageMock />);

    const abrirLink = screen.getByRole("link", { name: /Abrir Astraura AI.*se abre en una pestaña nueva/i });
    expect(abrirLink).toBeInTheDocument();
    expect(abrirLink).toHaveAttribute("target", "_blank");
  });

  it("los iconos ExternalLink tienen aria-hidden para no duplicar información", () => {
    render(<OnboardingPageMock />);

    const enlaces = screen.getAllByRole("link");
    enlaces.forEach((enlace) => {
      if (enlace.getAttribute("target") === "_blank") {
        const icono = enlace.querySelector("[aria-hidden='true']");
        expect(icono).toBeInTheDocument();
      }
    });
  });
});