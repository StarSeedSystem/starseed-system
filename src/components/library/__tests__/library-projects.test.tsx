import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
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

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe("LibraryProjects - Estado visual", () => {
  it("muestra el encabezado de Producción StarSeed en estado de carga", () => {
    renderWithAppearance(<LibraryProjects />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText("Cargando proyectos de la capa personal...")).toBeInTheDocument();
  });

  it("muestra el estado de carga inicialmente", () => {
    renderWithAppearance(<LibraryProjects />);
    expect(screen.getByText("Cargando proyectos de la capa personal...")).toBeInTheDocument();
  });
});

describe("LibraryProjects - Sin conexión", () => {
  it("muestra mensaje cuando no hay conexión a la neurona", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("Network error"));
    renderWithAppearance(<LibraryProjects />);
    await waitFor(() => {
      expect(screen.getByText(/no hay conexión a la neurona/i)).toBeInTheDocument();
    });
  });
});

describe("LibraryProjects - Estado vacío", () => {
  it("muestra mensaje cuando no hay proyectos", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({ casos: [] }),
    } as Response);
    renderWithAppearance(<LibraryProjects />);
    await waitFor(() => {
      expect(screen.getByText("No hay proyectos en la capa personal")).toBeInTheDocument();
    });
  });
});