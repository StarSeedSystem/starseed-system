import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { CapasCuentaPanel } from "../capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

const MOCK_RESPUESTA_EXITOSA = {
  capa: "Producción StarSeed",
  items: [
    { nombre: "Proyectos", tipo: "folder" },
    { nombre: "Recursos", tipo: "folder" },
    { nombre: "config.json", tipo: "file" },
  ],
  metadatos: {
    permisos: "Privada · @maggasukha",
    mediosEnlace: [
      { id: "p2p-multiantena", etiqueta: "P2P Multiantena" },
      { id: "malla-mesh", etiqueta: "Malla Mesh" },
      { id: "internet", etiqueta: "Internet" },
    ],
  },
};

const MOCK_RESPUESTA_VACIA = {
  capa: "Producción StarSeed",
  items: [],
  metadatos: {
    permisos: "Privada · @maggasukha",
    mediosEnlace: [],
  },
};

beforeEach(() => {
  if (typeof window !== "undefined") {
    window.matchMedia = window.matchMedia || function () {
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

describe("CapasCuentaPanel - Estado visual", () => {
  it("muestra título y carga inicial", () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => MOCK_RESPUESTA_EXITOSA,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    expect(screen.getByText("Capas de mi cuenta · Producción StarSeed")).toBeInTheDocument();
  });

  it("muestra estado de carga brevemente", () => {
    let resolveFetch: (value: Response) => void;
    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });
    vi.spyOn(global, "fetch").mockReturnValueOnce(fetchPromise);
    renderWithAppearance(<CapasCuentaPanel />);
    expect(screen.getByText("Capas de mi cuenta · Producción StarSeed")).toBeInTheDocument();
    resolveFetch!({
      ok: true,
      json: async () => MOCK_RESPUESTA_EXITOSA,
    } as Response);
  });
});

describe("CapasCuentaPanel - Datos exitosos", () => {
  it("pinta badges de carpetas cuando hay items de tipo folder", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => MOCK_RESPUESTA_EXITOSA,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText("Proyectos")).toBeInTheDocument();
      expect(screen.getByText("Recursos")).toBeInTheDocument();
    });
  });

  it("muestra permisos y medios de enlace", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => MOCK_RESPUESTA_EXITOSA,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText("Privada · @maggasukha")).toBeInTheDocument();
      expect(screen.getByText((content) => content.includes("P2P Multiantena"))).toBeInTheDocument();
      expect(screen.getByText((content) => content.includes("Malla Mesh"))).toBeInTheDocument();
      expect(screen.getByText((content) => content.includes("Internet"))).toBeInTheDocument();
    });
  });
});

describe("CapasCuentaPanel - Sin carpetas", () => {
  it("no muestra badges de carpetas cuando items está vacío", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => MOCK_RESPUESTA_VACIA,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.queryByText("Proyectos")).not.toBeInTheDocument();
    });
  });
});

describe("CapasCuentaPanel - Error de red", () => {
  it("no rompe la UI si fetch falla", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("Network error"));
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText("Capas de mi cuenta · Producción StarSeed")).toBeInTheDocument();
    });
  });
});