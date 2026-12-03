import { render, screen, cleanup } from "@testing-library/react";
import { describe, it, expect, afterEach, beforeEach } from "vitest";
import { LibraryProjects } from "@/components/library/library-projects";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

beforeEach(() => {
  if (typeof window !== "undefined") {
    window.matchMedia = window.matchMedia || function() {
      return {
        matches: false,
        media: "",
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      };
    };
  }
});

const cleanupAfterEach = () => {
  cleanup();
};

describe("LibraryProjects - Estado visual", () => {
  afterEach(cleanupAfterEach);

  it("muestra el encabezado de Producción StarSeed", () => {
    renderWithAppearance(<LibraryProjects />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText(/proyectos ordenados y fichas vivas/)).toBeInTheDocument();
  });

  it("muestra el estado de carga inicialmente", () => {
    renderWithAppearance(<LibraryProjects />);
    expect(screen.getByText("Cargando proyectos de la capa personal...")).toBeInTheDocument();
  });
});

describe("LibraryProjects - Sin conexión", () => {
  afterEach(cleanupAfterEach);

  it("muestra mensaje cuando no hay conexión a la neurona", () => {
    renderWithAppearance(<LibraryProjects />);
    expect(screen.getByText(/sin conexión/i)).toBeInTheDocument();
  });
});

describe("LibraryProjects - Estado vacío", () => {
  afterEach(cleanupAfterEach);

  it("muestra mensaje cuando no hay proyectos", () => {
    renderWithAppearance(<LibraryProjects />);
    expect(screen.getByText("No hay proyectos en la capa personal")).toBeInTheDocument();
  });
});