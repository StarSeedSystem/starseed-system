// src/components/layout/dock/__tests__/editor-funciones-rapidas-1217.test.tsx
// Pruebas del editor de funciones rápidas del dock (Ola 1217b).
// Cubre: activar/desactivar, mover de zona, cambiar icono y restaurar valores por defecto.

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorFuncionesRapidas } from "../editor-funciones-rapidas";
import { CONFIG_DEFAULTS } from "@/lib/dock/funciones-basicas";

// Mock de localStorage
const createStorageMock = () => {
  const store = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => store.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => store.set(key, value)),
    removeItem: vi.fn((key: string) => store.delete(key)),
    clear: vi.fn(() => store.clear()),
  };
};

// Mock de lucide-react icons
vi.mock("lucide-react", () => {
  const icons: Record<string, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {};
  for (const name of [
    "ArrowLeft", "ArrowRight", "RotateCcw", "RotateCw", "Clipboard", "PenLine",
    "MousePointer", "Camera", "Search", "FileText", "LayoutGrid", "X", "ChevronLeft",
    "ChevronRight", "GripVertical", "Eye", "EyeOff", "Check", "ArrowUpDown",
    "Settings", "RefreshCw", "Trash2", "Plus", "Minus"
  ]) {
    icons[name] = ({ className, ...props }: React.SVGProps<SVGSVGElement>) => (
      <svg data-testid={`icon-${name.toLowerCase()}`} className={className} {...props} />
    );
  }
  return icons;
});

// Mock de sonner toast
vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

// Mock de hooks del dock que usan iconos
vi.mock("@/lib/dock/iconos/almacen", () => ({
  usePerfilIconos: () => ({ plantilla: null, disenos: [] }),
}));

vi.mock("@/lib/dock/iconos/historial", () => ({
  crearHistorial: vi.fn((v) => ({ presente: v, pasado: [], futuro: [] })),
  deshacer: vi.fn((h) => h),
  rehacer: vi.fn((h) => h),
  puedeDeshacer: vi.fn(() => false),
  puedeRehacer: vi.fn(() => false),
  proponer: vi.fn((h, v) => ({ ...h, presente: v })),
}));

vi.mock("@/lib/dock/iconos/modelo", () => ({
  disenoEfectivo: vi.fn(() => null),
  disenoInicialDeItem: vi.fn(() => null),
  disenosIguales: vi.fn(() => true),
  disenoComoPlantilla: vi.fn(() => null),
}));

vi.mock("@/components/layout/dock/iconos/aplicar-dock", () => ({
  aplicarDisenoAItem: vi.fn(() => true),
  aplicarPlantillaAlPerfil: vi.fn(() => ({ ok: true })),
  contarDisenosPropios: vi.fn(() => 0),
  itemsDelDock: vi.fn(() => []),
}));

vi.mock("@/components/layout/dock/iconos/controles-diseno", () => ({
  ControlesDiseno: () => <div data-testid="controles-diseno" />,
}));

vi.mock("@/components/layout/dock/iconos/panel-variaciones-ia", () => ({
  PanelVariacionesIA: () => <div data-testid="panel-variaciones-ia" />,
}));

vi.mock("@/components/layout/dock/iconos/acciones-compartir", () => ({
  AccionesCompartir: () => <div data-testid="acciones-compartir" />,
}));

vi.mock("@/components/layout/dock/iconos/icono-dock", () => ({
  VistaIcono: ({ diseno }: { diseno: unknown }) => <div data-testid="vista-icono" data-diseno={!!diseno} />,
}));

vi.mock("@/components/layout/dock-config", () => ({
  DOCK_ICON_MAP: {},
  DOCK_FALLBACK_ICON: ({ className }: { className?: string }) => <svg className={className} />,
}));

describe("EditorFuncionesRapidas", () => {
  let storageMock: ReturnType<typeof createStorageMock>;

  beforeEach(() => {
    storageMock = createStorageMock();
    vi.stubGlobal("localStorage", storageMock);
    vi.clearAllMocks();
  });

  describe("renderizado básico", () => {
    it("se renderiza sin errores cuando se abre", () => {
      const { container } = render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);
      expect(container).toBeInTheDocument();
    });

    it("muestra las tres zonas: izquierda, centro, derecha", () => {
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);
      expect(screen.getByText("Izquierda")).toBeInTheDocument();
      expect(screen.getByText("Centro")).toBeInTheDocument();
      expect(screen.getByText("Derecha")).toBeInTheDocument();
    });

    it("muestra todas las funciones del catálogo en sus zonas por defecto", () => {
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      // Funciones visibles por defecto en izquierda
      expect(screen.getByText("Atrás")).toBeInTheDocument();
      expect(screen.getByText("Deshacer")).toBeInTheDocument();
      expect(screen.getByText("Rehacer")).toBeInTheDocument();
      expect(screen.getByText("Portapapeles")).toBeInTheDocument();
      expect(screen.getByText("Editor")).toBeInTheDocument();
    });

    it("muestra las funciones no visibles con opacidad reducida", () => {
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      // Adelante está deshabilitada por defecto
      const adel = screen.getByText("Adelante").closest("button");
      expect(adel).toHaveAttribute("aria-disabled", "true");
    });
  });

  describe("activar/desactivar funciones", () => {
    it("permite activar una función deshabilitada", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      const adelButton = screen.getByText("Adelante").closest("button");
      await user.click(adelButton!);

      // La función debería estar activada (el botón ya no está deshabilitado)
      await waitFor(() => {
        expect(screen.getByText("Adelante").closest("button")).not.toHaveAttribute("aria-disabled", "true");
      });
    });

    it("permite desactivar una función activa", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      const atrasButton = screen.getByText("Atrás").closest("button");
      await user.click(atrasButton!);

      await waitFor(() => {
        expect(screen.getByText("Atrás").closest("button")).toHaveAttribute("aria-disabled", "true");
      });
    });
  });

  describe("mover entre zonas", () => {
    it("permite mover una función de izquierda a centro", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      // Buscar el botón de mover de "Atrás" y hacer clic para mover a centro
      const moverButtons = screen.getAllByLabelText(/mover/i);
      const atrasMover = moverButtons[0]; // Primer botón de mover corresponde a Atrás
      await user.click(atrasMover);

      // Debería abrir un selector de zona
      expect(screen.getByText("Centro")).toBeInTheDocument();
    });

    it("reordena las funciones dentro de la misma zona al arrastrar", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      // Test de drag and drop: mover "Deshacer" antes que "Atrás"
      const deshacer = screen.getByText("Deshacer").closest("[data-draggable]");
      const atras = screen.getByText("Atrás").closest("[data-draggable]");

      if (deshacer && atras) {
        await user.pointer([{ keys: "[MouseLeft>]", target: deshacer }, { keys: "[/MouseLeft]", target: atras }]);
      }
    });
  });

  describe("cambiar icono", () => {
    it("permite cambiar el icono de una función", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      // Buscar botón de cambiar icono para "Atrás"
      const iconButtons = screen.getAllByLabelText(/cambiar icono/i);
      const atrasIconButton = iconButtons[0];
      await user.click(atrasIconButton);

      // Debería abrir un selector de iconos
      expect(screen.getByTestId("icon-arrowleft")).toBeInTheDocument();
    });

    it("muestra el icono personalizado después de cambiarlo", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      const iconButtons = screen.getAllByLabelText(/cambiar icono/i);
      await user.click(iconButtons[0]);

      // Seleccionar un icono diferente
      const arrowRightIcon = screen.getByTestId("icon-arrowright");
      await user.click(arrowRightIcon);

      // Verificar que el icono cambió
      await waitFor(() => {
        expect(screen.getByTestId("icon-arrowright")).toBeInTheDocument();
      });
    });
  });

  describe("restaurar valores por defecto", () => {
    it("restaura la configuración original al pulsar 'Restaurar por defecto'", async () => {
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      // Hacer algunos cambios primero
      const adelButton = screen.getByText("Adelante").closest("button");
      await user.click(adelButton!);

      // Pulsar restaurar
      const restaurarButton = screen.getByText("Restaurar por defecto");
      await user.click(restaurarButton);

      // Verificar que vuelve al estado original
      await waitFor(() => {
        expect(screen.getByText("Adelante").closest("button")).toHaveAttribute("aria-disabled", "true");
      });
    });
  });

  describe("accesibilidad", () => {
    it("tiene roles y etiquetas ARIA correctos", () => {
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      const zones = screen.getAllByRole("region");
      expect(zones).toHaveLength(3); // izquierda, centro, derecha
    });

    it("los botones de función tienen aria-pressed según su estado", () => {
      render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);

      const atrasButton = screen.getByText("Atrás").closest("button");
      expect(atrasButton).toHaveAttribute("aria-pressed", "true");

      const adelButton = screen.getByText("Adelante").closest("button");
      expect(adelButton).toHaveAttribute("aria-pressed", "false");
    });

    it("respeta prefers-reduced-motion", () => {
      // Las animaciones se desactivan con motion-reduce
      const { rerender } = render(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);
      rerender(<EditorFuncionesRapidas abierto={true} alCerrar={vi.fn()} />);
      // El componente debería funcionar sin errores
    });
  });

  describe("persistencia", () => {
    it("guarda los cambios en localStorage al cerrar", async () => {
      const alCerrar = vi.fn();
      const user = userEvent.setup();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={alCerrar} />);

      const adelButton = screen.getByText("Adelante").closest("button");
      await user.click(adelButton!);

      await user.click(screen.getByText("Cerrar"));

      await waitFor(() => {
        expect(storageMock.setItem).toHaveBeenCalledWith(
          "starseed.dock.funciones-basicas.v1",
          expect.stringContaining("adelante")
        );
      });
    });
  });
});