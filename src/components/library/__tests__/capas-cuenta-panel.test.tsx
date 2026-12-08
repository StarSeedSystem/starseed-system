import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { CapasCuentaPanel } from "../capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const localStorageMock: Record<string, string> = {};

const mockLeerCapasCuenta = vi.fn().mockImplementation(() => {
  return [
    {
      id: "produccion-starseed",
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      origen: "maggabox",
      estadoConexion: "en-linea",
      proyectosCount: 14,
      driveLink: "https://drive.google.com",
    },
    {
      id: "identidad",
      nombre: "Identidad y branding",
      nodo: "maggabox",
      origen: "drive",
      estadoConexion: "en-linea",
      proyectosCount: 3,
    },
  ];
});

vi.mock("@/lib/library/capas-cuenta", () => ({
  leerCapasCuenta: () => mockLeerCapasCuenta(),
  tipoOrigenCapa: (origen: string) => origen,
  etiquetaOrigenCapa: (origen: string) => {
    const mapa: Record<string, string> = {
      maggabox: "Maggabox",
      drive: "Google Drive",
      local: "Local",
    };
    return mapa[origen] ?? origen;
  },
  colorOrigenCapa: (origen: string) => {
    const colores: Record<string, string> = {
      maggabox: "text-purple-400",
      drive: "text-blue-400",
      local: "text-emerald-400",
    };
    return colores[origen] ?? "text-muted-foreground";
  },
  iconoOrigenCapa: (origen: string) => {
    const iconos: Record<string, { displayName: string; className?: string }> = {
      maggabox: { displayName: "Cloud", className: "text-purple-400" },
      drive: { displayName: "HardDrive", className: "text-blue-400" },
      local: { displayName: "Folder", className: "text-emerald-400" },
    };
    return iconos[origen] ?? { displayName: "Folder" };
  },
  crearCapaCuenta: vi.fn(),
  agregarCapaCuenta: vi.fn(),
  eliminarCapaCuenta: vi.fn(),
}));

vi.mock("lucide-react", () => ({
  HardDrive: () => <div data-testid="icon-hard-drive" />,
  Cloud: () => <div data-testid="icon-cloud" />,
  Folder: () => <div data-testid="icon-folder" />,
  FileIcon: () => <div data-testid="icon-file" />,
  AlertCircle: () => <div data-testid="icon-alert-circle" />,
  Wifi: () => <div data-testid="icon-wifi" />,
  WifiOff: () => <div data-testid="icon-wifi-off" />,
  ChevronRight: () => <div data-testid="icon-chevron-right" />,
  ChevronDown: () => <div data-testid="icon-chevron-down" />,
}));

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

afterEach(() => {
  vi.clearAllMocks();
  cleanup();
});

describe("CapasCuentaPanel", () => {
  it("muestra el título y el contador de capas", () => {
    renderWithAppearance(<CapasCuentaPanel />);
    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
    expect(screen.getByText("2 capas")).toBeInTheDocument();
  });

  it("muestra los badges de origen para cada capa", async () => {
    renderWithAppearance(<CapasCuentaPanel />);
    
    await waitFor(() => {
      expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
      expect(screen.getByText("Identidad y branding")).toBeInTheDocument();
    });

    expect(screen.getAllByText("Maggabox")).toHaveLength(1);
    expect(screen.getAllByText("Google Drive")).toHaveLength(1);
  });

  it("muestra el estado de conexión para cada capa", async () => {
    renderWithAppearance(<CapasCuentaPanel />);
    
    await waitFor(() => {
      expect(screen.getAllByText("En línea")).toHaveLength(2);
    });
  });

  it("muestra el contador de proyectos por capa", async () => {
    renderWithAppearance(<CapasCuentaPanel />);
    
    await waitFor(() => {
      expect(screen.getByText("14 proyectos")).toBeInTheDocument();
      expect(screen.getByText("3 proyectos")).toBeInTheDocument();
    });
  });
});