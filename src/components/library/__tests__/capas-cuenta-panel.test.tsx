import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";
import type { CapaCuenta } from "@/lib/library/capas-cuenta";
import { fireEvent } from "@testing-library/react";

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

const capaListaMock: CapaCuenta = {
  puntero: {
    id: "capa-produccion-uid-123",
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetaGenesis: "Producción audiovisual · diseño",
    versionManifiesto: 1,
    actualizadoEn: "2026-12-01T10:00:00Z",
  },
  manifiesto: {
    version: 1,
    actualizadoEn: "2026-12-01T10:00:00Z",
    categorias: [
      {
        id: "cat-1",
        nombre: "Películas",
        proyectos: [
          {
            id: "proj-1",
            nombre: "Génesis del símbolo",
            etapas: [
              {
                id: "etapa-1",
                nombre: "01-guion",
                archivos: [
                  {
                    id: "arch-1",
                    nombre: "guion.md",
                    mime: "text/markdown",
                    tamaño: 2048,
                    sha256: "abc123",
                    mtime: "2026-11-15T10:00:00Z",
                    origen: "ambos",
                    driveId: "drive-1",
                    maggaboxRuta: "01-guion/guion.md",
                    enlaceDrive: "https://drive.google.com/file/d/drive-1",
                  },
                  {
                    id: "arch-2",
                    nombre: "storyboard.pdf",
                    mime: "application/pdf",
                    tamaño: 102400,
                    sha256: "def456",
                    mtime: "2026-11-16T10:00:00Z",
                    origen: "maggabox",
                    maggaboxRuta: "01-guion/storyboard.pdf",
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        id: "cat-2",
        nombre: "Explicativos",
        proyectos: [
          {
            id: "proj-2",
            nombre: "OS Overview",
            etapas: [
              {
                id: "etapa-2",
                nombre: "05-referencias",
                archivos: [
                  {
                    id: "arch-3",
                    nombre: "refs.md",
                    mime: "text/markdown",
                    tamaño: 512,
                    mtime: "2026-11-17T10:00:00Z",
                    origen: "drive",
                    driveId: "drive-2",
                    enlaceDrive: "https://drive.google.com/file/d/drive-2",
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  estado: "listo",
};

const capaSinNodoMock: CapaCuenta = {
  puntero: {
    id: "capa-produccion-uid-123-sin-nodo",
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetaGenesis: "Producción audiovisual · diseño",
  },
  manifiesto: null,
  estado: "sin-nodo",
  error: "El nodo maggabox no está en línea. La capa se leerá desde Drive cuando esté disponible.",
};

const capaSinDriveMock: CapaCuenta = {
  puntero: {
    id: "capa-produccion-uid-123-sin-drive",
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetaGenesis: "Producción audiovisual · diseño",
  },
  manifiesto: null,
  estado: "sin-drive",
  error: "La sesión de Drive ha caducado. Reconecta Drive para ver los archivos de la nube.",
};

const capaCargandoMock: CapaCuenta = {
  puntero: {
    id: "capa-produccion-uid-123-cargando",
    nombre: "Producción StarSeed",
    nodo: "maggabox",
    rutaRelativa: "capas_privadas/maggasukha/produccion-starseed",
    driveRootId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    canalMetaGenesis: "Producción audiovisual · diseño",
  },
  manifiesto: null,
  estado: "cargando",
};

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
});

describe("CapasCuentaPanel - Estado visual", () => {
  it("muestra el título y descripción del panel", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    expect(screen.getByText(/Árbol de proyectos sincronizado/i)).toBeInTheDocument();
  });

  it("muestra el buscador", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    expect(screen.getByPlaceholderText("Buscar en capas…")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Capa en estado listo", () => {
  it("muestra la capa con su nombre y estadísticas", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText(/2 cat\./)).toBeInTheDocument();
    expect(screen.getByText(/2 proj\./)).toBeInTheDocument();
    expect(screen.getByText(/2 etapas/)).toBeInTheDocument();
    expect(screen.getByText(/3 archivos/)).toBeInTheDocument();
  });

  it("muestra las categorías del manifiesto", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    expect(screen.getByText("Películas")).toBeInTheDocument();
    expect(screen.getByText("Explicativos")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Capa sin nodo", () => {
  it("muestra mensaje de nodo fuera de línea", () => {
    const onRefrescar = vi.fn();
    renderWithAppearance(<CapasCuentaPanel capas={[capaSinNodoMock]} onRefrescar={onRefrescar} />);
    expect(screen.getByText(/Nodo fuera de línea/i)).toBeInTheDocument();
    expect(screen.getByText(/no está en línea/i)).toBeInTheDocument();
    expect(screen.getByText(/Reintentar/i)).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Capa sin Drive", () => {
  it("muestra mensaje de Drive no disponible", () => {
    const onRefrescar = vi.fn();
    renderWithAppearance(<CapasCuentaPanel capas={[capaSinDriveMock]} onRefrescar={onRefrescar} />);
    expect(screen.getByText(/Drive no disponible/i)).toBeInTheDocument();
    expect(screen.getByText(/sesión de Drive ha caducado/i)).toBeInTheDocument();
    expect(screen.getByText(/Reintentar/i)).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Capa cargando", () => {
  it("muestra estado de carga", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaCargandoMock]} />);
    expect(screen.getByText(/Cargando Producción StarSeed/i)).toBeInTheDocument();
    // El spinner es un SVG con clase animate-spin
    const spinner = document.querySelector('svg.animate-spin') || document.querySelector('.animate-spin');
    expect(spinner).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Múltiples capas", () => {
  it("renderiza múltiples capas en grid", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock, capaSinNodoMock, capaSinDriveMock]} />);
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText(/Nodo fuera de línea/i)).toBeInTheDocument();
    expect(screen.getByText(/Drive no disponible/i)).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Sin capas", () => {
  it("muestra estado vacío cuando no hay capas", () => {
    renderWithAppearance(<CapasCuentaPanel capas={[]} />);
    expect(screen.getByText(/No hay capas registradas/i)).toBeInTheDocument();
    expect(screen.getByText(/capa semilla.*Producción StarSeed.*debería aparecer/i)).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Búsqueda", () => {
  it("filtra el árbol por término de búsqueda y expande nodos coincidentes", async () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    const input = screen.getByPlaceholderText("Buscar en capas…");
    
    fireEvent.change(input, { target: { value: "Génesis" } });
    
    await waitFor(() => {
      expect(screen.getByText(/Génesis del símbolo/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/Explicativos/i)).not.toBeInTheDocument();
  });

  it("filtra por nombre de archivo", async () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    const input = screen.getByPlaceholderText("Buscar en capas…");
    
    fireEvent.change(input, { target: { value: "storyboard" } });
    
    await waitFor(() => {
      expect(screen.getByText(/storyboard\.pdf/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/guion\.md/i)).not.toBeInTheDocument();
  });

  it("muestra botón para limpiar búsqueda", async () => {
    renderWithAppearance(<CapasCuentaPanel capas={[capaListaMock]} />);
    const input = screen.getByPlaceholderText("Buscar en capas…");
    
    fireEvent.change(input, { target: { value: "test" } });
    expect(screen.getByLabelText("Limpiar búsqueda")).toBeInTheDocument();
  });
});

describe("CapasCuentaPanel - Callback de refrescar", () => {
  it("llama al callback onRefrescar al hacer clic en Reintentar", async () => {
    const onRefrescar = vi.fn().mockResolvedValue(undefined);
    renderWithAppearance(<CapasCuentaPanel capas={[capaSinNodoMock]} onRefrescar={onRefrescar} />);
    
    const botonReintentar = screen.getByText(/Reintentar/i);
    fireEvent.click(botonReintentar);
    
    await waitFor(() => {
      expect(onRefrescar).toHaveBeenCalledTimes(1);
    });
  });
});