import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CapasCuentaPanel } from "../capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import * as capasCuenta from "@/lib/library/capas-cuenta";

vi.mock("@/lib/library/capas-cuenta", () => ({
  getCapasCuenta: vi.fn(),
  subscribeCapasCuenta: vi.fn(() => () => {}),
  leerManifiestoDesdeNodo: vi.fn(),
  fusionarManifiestos: vi.fn(),
  manifiestoAArbol: vi.fn(),
  semillaProduccionStarseed: vi.fn(),
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn() },
  })),
}));

const mockCapa: capasCuenta.CapaCuenta = {
  id: "capa-1",
  nombre: "Producción StarSeed",
  nodo: "maggabox",
  rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
  driveRootFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canalMetagenesis: "Producción audiovisual · diseño",
  versionManifiesto: 1,
  actualizadaEn: "2024-01-01T00:00:00Z",
};

const mockManifiesto: capasCuenta.ManifiestoCapa = {
  version: 1,
  actualizadoEn: "2024-01-01T00:00:00Z",
  categorias: [
    {
      id: "cat-1",
      nombre: "Diseño",
      proyectos: [
        {
          id: "proj-1",
          nombre: "Identidad",
          etapas: [
            {
              id: "etapa-1",
              nombre: "Logos",
              archivos: [
                { id: "arch-1", nombre: "logo.svg", tipo: "archivo", ruta: "/logo.svg", origen: "maggabox" },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const mockArbol: capasCuenta.ArbolCapa = {
  categorias: [
    {
      id: "cat-1",
      nombre: "Diseño",
      tipo: "categoria",
      categoriaId: "cat-1",
      hijos: [
        {
          id: "proj-1",
          nombre: "Identidad",
          tipo: "proyecto",
          proyectoId: "proj-1",
          categoriaId: "cat-1",
          hijos: [
            {
              id: "etapa-1",
              nombre: "Logos",
              tipo: "etapa",
              etapaId: "etapa-1",
              proyectoId: "proj-1",
              categoriaId: "cat-1",
              hijos: [
                {
                  id: "arch-1",
                  nombre: "logo.svg",
                  tipo: "archivo",
                  archivo: { id: "arch-1", nombre: "logo.svg", tipo: "archivo", ruta: "/logo.svg", origen: "maggabox" },
                  insignia: "maggabox",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  (capasCuenta.getCapasCuenta as vi.Mock).mockResolvedValue({
    capas: [mockCapa],
    version: 1,
    actualizadaEn: "2024-01-01T00:00:00Z",
  });
  (capasCuenta.subscribeCapasCuenta as vi.Mock).mockImplementation(() => () => {});
  (capasCuenta.leerManifiestoDesdeNodo as vi.Mock).mockResolvedValue({ ok: true, manifiesto: mockManifiesto });
  (capasCuenta.fusionarManifiestos as vi.Mock).mockReturnValue(mockManifiesto);
  (capasCuenta.manifiestoAArbol as vi.Mock).mockReturnValue(mockArbol);
});

function renderWithProviders(ui: React.ReactElement) {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
}

describe("CapasCuentaPanel", () => {
  it("muestra estado de carga inicialmente", () => {
    (capasCuenta.getCapasCuenta as vi.Mock).mockImplementation(() => new Promise(() => {}));
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    expect(screen.getByText("Cargando capas de la cuenta…")).toBeInTheDocument();
  });

  it("muestra las capas cuando se cargan correctamente", async () => {
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    });
  });

  it("muestra mensaje cuando no hay capas", async () => {
    (capasCuenta.getCapasCuenta as vi.Mock).mockResolvedValue({
      capas: [],
      version: 1,
      actualizadaEn: "2024-01-01T00:00:00Z",
    });
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(screen.getByText("Esta cuenta no tiene capas registradas.")).toBeInTheDocument();
    });
  });

  it("muestra error cuando el nodo está fuera de línea", async () => {
    (capasCuenta.leerManifiestoDesdeNodo as vi.Mock).mockResolvedValue({
      ok: false,
      error: "nodo-fuera-de-linea",
      detalle: "El nodo Maggabox no está accesible desde el navegador.",
    });
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      const elements = screen.getAllByText("El nodo Maggabox no está accesible desde el navegador.");
      expect(elements.length).toBeGreaterThan(0);
    });
  });

  it("muestra error cuando la sesión de Drive ha caducado", async () => {
    const capaDrive = { ...mockCapa, id: "capa-2", nodo: "drive" as const };
    (capasCuenta.getCapasCuenta as vi.Mock).mockResolvedValue({
      capas: [capaDrive],
      version: 1,
      actualizadaEn: "2024-01-01T00:00:00Z",
    });
    (capasCuenta.leerManifiestoDesdeNodo as vi.Mock).mockResolvedValue({
      ok: false,
      error: "drive-sesion-caducada",
      detalle: "La sesión de Google Drive ha caducado. Reconecta en Integraciones.",
    });
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(screen.getByText("La sesión de Google Drive ha caducado.")).toBeInTheDocument();
    });
  });

  it("filtra por texto de búsqueda", async () => {
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    });
    const input = screen.getByPlaceholderText("Buscar en capas…");
    fireEvent.change(input, { target: { value: "Identidad" } });
    await waitFor(() => {
      expect(screen.getByText("Identidad")).toBeInTheDocument();
    });
  });

  it("renderiza insignia Maggabox para archivos de Maggabox", async () => {
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(screen.getByText("Maggabox")).toBeInTheDocument();
    });
  });

  it("llama a subscribeCapasCuenta al montar", async () => {
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(capasCuenta.subscribeCapasCuenta).toHaveBeenCalledWith("user-123", expect.any(Function));
    });
  });

  it("no renderiza nada si uid es null", () => {
    renderWithProviders(<CapasCuentaPanel uid={null} />);
    expect(screen.queryByText("Capas de mi cuenta")).not.toBeInTheDocument();
  });

  it("muestra botón de refrescar en estado de error", async () => {
    (capasCuenta.leerManifiestoDesdeNodo as vi.Mock).mockResolvedValue({
      ok: false,
      error: "error",
      detalle: "Error de red",
    });
    renderWithProviders(<CapasCuentaPanel uid="user-123" />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
    });
  });
});