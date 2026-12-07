import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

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
});

describe("CapasCuentaPanel - Estado visual", () => {
  it("muestra el título 'Capas de mi cuenta'", () => {
    renderWithAppearance(<CapasCuentaPanel />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
  });

  it("muestra estado de carga inicial", () => {
    renderWithAppearance(<CapasCuentaPanel />);
    expect(screen.getByText(/cargando capas/i)).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Sin conexión al nodo", () => {
  it("muestra mensaje honesto cuando el nodo Maggabox no está disponible", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("Network error"));
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText(/nodo maggabox no disponible/i)).toBeInTheDocument();
    });
  });

  it("indica que se puede acceder vía Drive si hay token", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("Network error"));
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText(/drive/i)).toBeInTheDocument();
    });
  });
});

describe("CapasCuentaPanel - Sesión de Drive caducada", () => {
  it("muestra aviso cuando la sesión de Drive ha caducado", async () => {
    const mockFetch = vi.spyOn(global, "fetch");
    mockFetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: false, motivo: "sesion-caducada" }),
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText(/sesión de drive caducada/i)).toBeInTheDocument();
    });
  });
});

describe("CapasCuentaPanel - Árbol de la capa", () => {
  const manifiestoMock = {
    version: "1",
    actualizado: "2026-12-01T10:00:00Z",
    categorias: [
      {
        id: "peliculas",
        nombre: "Películas y ensayos",
        proyectos: [
          {
            id: "proj-1",
            nombre: "Documental StarSeed",
            etapas: [
              {
                id: "01-guion",
                nombre: "Guion",
                archivos: [
                  { id: "f1", nombre: "guion.md", origen: "maggabox", sha256: "abc123", size: 1024 },
                  { id: "f2", nombre: "guion.pdf", origen: "drive", sha256: "def456", size: 2048 },
                ],
              },
              {
                id: "02-storyboard",
                nombre: "Storyboard",
                archivos: [
                  { id: "f3", nombre: "storyboard.png", origen: "ambos", sha256: "ghi789", size: 51200, diff: true },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "explicativos",
        nombre: "Explicativos del OS",
        proyectos: [],
      },
    ],
  };

  it("renderiza el árbol categorías → proyectos → etapas → archivos", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => manifiestoMock,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText("Películas y ensayos")).toBeInTheDocument();
      expect(screen.getByText("Documental StarSeed")).toBeInTheDocument();
      expect(screen.getByText("Guion")).toBeInTheDocument();
      expect(screen.getByText("Storyboard")).toBeInTheDocument();
    });
  });

  it("muestra insignias de origen en los archivos", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => manifiestoMock,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText("Maggabox")).toBeInTheDocument();
      expect(screen.getByText("Drive")).toBeInTheDocument();
      expect(screen.getByText("En ambos")).toBeInTheDocument();
      expect(screen.getByText("Difiere")).toBeInTheDocument();
    });
  });

  it("muestra estado 'Fuera de línea' para archivos solo en Maggabox sin nodo", async () => {
    const manifiestoSinNodo = {
      ...manifiestoMock,
      categorias: [
        {
          id: "peliculas",
          nombre: "Películas y ensayos",
          proyectos: [
            {
              id: "proj-1",
              nombre: "Solo Maggabox",
              etapas: [
                {
                  id: "01-guion",
                  nombre: "Guion",
                  archivos: [
                    { id: "f1", nombre: "guion.md", origen: "maggabox", sha256: "abc123", size: 1024 },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("Network error"));
    vi.spyOn(global, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => manifiestoSinNodo,
    } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText(/fuera de línea/i)).toBeInTheDocument();
    });
  });
});

describe("CapasCuentaPanel - Refresco por versión de manifiesto", () => {
  it("recarga cuando cambia la versión del manifiesto", async () => {
    const mockFetch = vi.spyOn(global, "fetch");
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ version: "1", actualizado: "2026-12-01T10:00:00Z", categorias: [] }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ version: "2", actualizado: "2026-12-01T11:00:00Z", categorias: [] }),
      } as Response);

    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledTimes(2);
    });
  });
});

describe("CapasCuentaPanel - Nunca lista vacía fingida", () => {
  it("no muestra 'No hay capas' sino el motivo real", async () => {
    vi.spyOn(global, "fetch").mockRejectedValueOnce(new Error("Network error"));
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.queryByText(/no hay capas/i)).not.toBeInTheDocument();
      expect(screen.getByText(/nodo maggabox no disponible/i)).toBeInTheDocument();
    });
  });

  it("muestra motivo específico cuando no hay Drive ni nodo", async () => {
    vi.spyOn(global, "fetch")
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: false, motivo: "sin-cuenta" }),
      } as Response);
    renderWithAppearance(<CapasCuentaPanel />);
    await waitFor(() => {
      expect(screen.getByText(/conecta tu cuenta de drive/i)).toBeInTheDocument();
    });
  });
});