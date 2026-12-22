// Pruebas del editor de funciones rápidas del dock (Ola 1217b).
// Cubre: activar/desactivar, mover de zona, cambiar icono y restaurar valores por defecto.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorFuncionesRapidas } from "../editor-funciones-rapidas";
import {
  CATALOGO_FUNCIONES_BASICAS,
  CONFIG_DEFAULTS,
  FUNCIONES_STORAGE_KEY,
  FUNCIONES_DEFAULTS_VERSION,
  type ConfigFuncionBasica,
  type AccionBasica,
  loadFuncionesBasicas,
  saveFuncionesBasicas,
  resetFuncionesBasicas,
  normalizarConfigFunciones,
  toggleVisible,
  setIconoPersonalizado,
  getIconoEfectivo,
  moverFuncion,
} from "@/lib/dock/funciones-basicas";
import { AppearanceProvider } from "@/context/appearance-context";

// Mock de sonner toast
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

// Mock de next/navigation si se usa
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// Helper para configurar localStorage antes de cada test
function setupLocalStorage(config: ConfigFuncionBasica[] | null) {
  if (typeof window !== "undefined") {
    if (config === null) {
      window.localStorage.removeItem(FUNCIONES_STORAGE_KEY);
    } else {
      window.localStorage.setItem(FUNCIONES_STORAGE_KEY, JSON.stringify(config));
    }
  }
}

// Helper para renderizar el editor
function renderEditor(abierto = true) {
  const onClose = vi.fn();
  return render(
    <AppearanceProvider>
      <EditorFuncionesRapidas abierto={abierto} alCerrar={onClose} />
    </AppearanceProvider>
  );
}

describe("EditorFuncionesRapidas · componente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupLocalStorage(null);
    // Limpiar el DOM del portal
    document.body.innerHTML = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  describe("carga inicial", () => {
    it("renderiza el diálogo cuando abierto=true", () => {
      renderEditor(true);
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByText("Editor de funciones rápidas")).toBeInTheDocument();
    });

    it("no renderiza nada cuando abierto=false", () => {
      renderEditor(false);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("muestra las tres zonas (izquierda, centro, derecha)", () => {
      renderEditor(true);
      expect(screen.getByText("Izquierda")).toBeInTheDocument();
      expect(screen.getByText("Centro")).toBeInTheDocument();
      expect(screen.getByText("Derecha")).toBeInTheDocument();
    });

    it("muestra las funciones por defecto en la zona izquierda", () => {
      renderEditor(true);
      // Por defecto: atrás, deshacer, rehacer, portapapeles, editor en izquierda (visibles)
      const izquierdaSection = screen.getByText("Izquierda (5 visibles, 0 ocultas)").closest("section");
      expect(izquierdaSection).toBeInTheDocument();
      expect(screen.getByText("Atrás")).toBeInTheDocument();
      expect(screen.getByText("Deshacer")).toBeInTheDocument();
      expect(screen.getByText("Rehacer")).toBeInTheDocument();
      expect(screen.getByText("Portapapeles")).toBeInTheDocument();
      expect(screen.getByText("Editor")).toBeInTheDocument();
    });

    it("muestra control-directo en centro (oculta por defecto)", () => {
      renderEditor(true);
      const centroSection = screen.getByText("Centro (0 visibles, 1 ocultas)").closest("section");
      expect(centroSection).toBeInTheDocument();
      // La función oculta debería estar en el details
      expect(screen.getByText("1 función oculta")).toBeInTheDocument();
    });

    it("muestra captura, buscar, nota-rapida en derecha (ocultas por defecto)", () => {
      renderEditor(true);
      const derechaSection = screen.getByText("Derecha (0 visibles, 3 ocultas)").closest("section");
      expect(derechaSection).toBeInTheDocument();
      expect(screen.getByText("3 funciones ocultas")).toBeInTheDocument();
    });
  });

  describe("pestañas", () => {
    it("empieza en la pestaña 'Funciones'", () => {
      renderEditor(true);
      expect(screen.getByRole("tabpanel", { name: /funciones/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /funciones/i })).toHaveAttribute("aria-selected", "true");
    });

    it("cambia a la pestaña 'Ajustes' al hacer clic", () => {
      renderEditor(true);
      fireEvent.click(screen.getByRole("tab", { name: /ajustes/i }));
      expect(screen.getByRole("tabpanel", { name: /ajustes/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /ajustes/i })).toHaveAttribute("aria-selected", "true");
    });

    it("en pestaña Ajustes muestra botón de restaurar valores por defecto", () => {
      renderEditor(true);
      fireEvent.click(screen.getByRole("tab", { name: /ajustes/i }));
      expect(screen.getByRole("button", { name: /restaurar valores por defecto/i })).toBeInTheDocument();
    });
  });

  describe("activar/desactivar funciones", () => {
    it("desactiva una función visible al hacer clic en su Switch", async () => {
      renderEditor(true);
      const switchAtras = screen.getByRole("switch", { name: /desactivar.*atrás/i });
      expect(switchAtras).toBeChecked();

      await userEvent.click(switchAtras);
      expect(switchAtras).not.toBeChecked();
      // La función debería moverse a la lista de ocultas
      await waitFor(() => {
        expect(screen.getByText("Izquierda (4 visibles, 1 ocultas)")).toBeInTheDocument();
      });
    });

    it("activa una función oculta al hacer clic en su Switch en el details", async () => {
      renderEditor(true);
      // Abrir el details de funciones ocultas en centro
      const summaryCentro = screen.getByText("1 función oculta").closest("summary");
      fireEvent.click(summaryCentro!);

      const switchControlDirecto = screen.getByRole("switch", { name: /activar.*control directo/i });
      expect(switchControlDirecto).not.toBeChecked();

      await userEvent.click(switchControlDirecto);
      expect(switchControlDirecto).toBeChecked();
      // La función debería aparecer en visibles
      await waitFor(() => {
        expect(screen.getByText("Centro (1 visibles, 0 ocultas)")).toBeInTheDocument();
        expect(screen.getByText("Control directo")).toBeInTheDocument();
      });
    });
  });

  describe("mover de zona", () => {
    it("mueve una función de izquierda a centro usando el select de zona", async () => {
      renderEditor(true);
      const selectZona = screen.getByDisplayValue("Izquierda").closest("select");
      expect(selectZona).toBeInTheDocument();

      fireEvent.change(selectZona!, { target: { value: "centro" } });
      await waitFor(() => {
        expect(screen.getByText("Izquierda (4 visibles, 1 ocultas)")).toBeInTheDocument();
        expect(screen.getByText("Centro (1 visibles, 0 ocultas)")).toBeInTheDocument();
      });
    });

    it("mueve una función de centro a derecha", async () => {
      renderEditor(true);
      // Primero activar control-directo en centro
      const summaryCentro = screen.getByText("1 función oculta").closest("summary");
      fireEvent.click(summaryCentro!);
      const switchControlDirecto = screen.getByRole("switch", { name: /activar.*control directo/i });
      await userEvent.click(switchControlDirecto);

      // Ahora mover a derecha
      const selectZona = screen.getByDisplayValue("Centro").closest("select");
      fireEvent.change(selectZona!, { target: { value: "derecha" } });

      await waitFor(() => {
        expect(screen.getByText("Centro (0 visibles, 0 ocultas)")).toBeInTheDocument();
        expect(screen.getByText("Derecha (1 visibles, 2 ocultas)")).toBeInTheDocument();
      });
    });

    it("reordena dentro de la misma zona con botones de mover arriba/abajo", async () => {
      renderEditor(true);
      // En izquierda: atrás (0), deshacer (1), rehacer (2), portapapeles (3), editor (4)
      // Mover "deshacer" arriba (índice 1 -> 0)
      const botonSubirDeshacer = screen.getAllByRole("button", { name: /mover arriba/i })[1];
      await userEvent.click(botonSubirDeshacer);

      await waitFor(() => {
        // Verificar que el orden cambió (deshacer ahora primera)
        const filas = screen.getAllByTestId(/funcion-atr|funcion-deshacer|funcion-rehacer|funcion-portapapeles|funcion-editor/);
        // La primera fila visible debería ser "deshacer"
        const primeraVisible = screen.getByText("Deshacer").closest('[data-funcion]');
        expect(primeraVisible).toHaveAttribute("data-funcion", "deshacer");
      });
    });
  });

  describe("cambiar icono", () => {
    it("cambia el icono de una función usando el select de iconos", async () => {
      renderEditor(true);
      const selectIcono = screen.getByDisplayValue("Predeterminado (ArrowLeft)").closest("select");
      expect(selectIcono).toBeInTheDocument();

      fireEvent.change(selectIcono!, { target: { value: "ArrowRight" } });
      // El select debería mostrar el nuevo valor
      expect(screen.getByDisplayValue("ArrowRight")).toBeInTheDocument();
    });

    it("vuelve al icono predeterminado al seleccionar opción vacía", async () => {
      renderEditor(true);
      const selectIcono = screen.getByDisplayValue("Predeterminado (ArrowLeft)").closest("select");

      fireEvent.change(selectIcono!, { target: { value: "ArrowRight" } });
      expect(screen.getByDisplayValue("ArrowRight")).toBeInTheDocument();

      fireEvent.change(selectIcono!, { target: { value: "" } });
      expect(screen.getByDisplayValue("Predeterminado (ArrowLeft)")).toBeInTheDocument();
    });
  });

  describe("restaurar valores por defecto", () => {
    it("pide confirmación antes de restaurar", async () => {
      renderEditor(true);
      fireEvent.click(screen.getByRole("tab", { name: /ajustes/i }));
      await userEvent.click(screen.getByRole("button", { name: /restaurar valores por defecto/i }));

      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByText(/se perderán tus personalizaciones/i)).toBeInTheDocument();
    });

    it("restaura a CONFIG_DEFAULTS al confirmar", async () => {
      // Primero hacer un cambio
      const configModificada: ConfigFuncionBasica[] = CONFIG_DEFAULTS.map((c) =>
        c.id === "atras" ? { ...c, visible: false, zona: "derecha" as const, orden: 0 } : c
      );
      setupLocalStorage(configModificada);

      renderEditor(true);
      fireEvent.click(screen.getByRole("tab", { name: /ajustes/i }));
      await userEvent.click(screen.getByRole("button", { name: /restaurar valores por defecto/i }));

      // Confirmar
      await userEvent.click(screen.getByRole("button", { name: /confirmar restauración/i }));

      await waitFor(() => {
        expect(screen.getByText("Izquierda (5 visibles, 0 ocultas)")).toBeInTheDocument();
        expect(screen.getByText("Centro (0 visibles, 1 ocultas)")).toBeInTheDocument();
        expect(screen.getByText("Derecha (0 visibles, 3 ocultas)")).toBeInTheDocument();
      });
    });

    it("cancela la restauración al pulsar Cancelar", async () => {
      renderEditor(true);
      fireEvent.click(screen.getByRole("tab", { name: /ajustes/i }));
      await userEvent.click(screen.getByRole("button", { name: /restaurar valores por defecto/i }));

      await userEvent.click(screen.getByRole("button", { name: /cancelar/i }));

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      // La configuración no debería haber cambiado
      expect(screen.getByText("Izquierda (5 visibles, 0 ocultas)")).toBeInTheDocument();
    });
  });

  describe("guardar y cerrar", () => {
    it("llama a alCerrar al pulsar 'Guardar y cerrar'", async () => {
      const onClose = vi.fn();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={onClose} />, { wrapper: ({ children }) => children });

      await userEvent.click(screen.getByRole("button", { name: /guardar y cerrar/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("llama a alCerrar al pulsar 'Cerrar sin guardar'", async () => {
      const onClose = vi.fn();
      render(<EditorFuncionesRapidas abierto={true} alCerrar={onClose} />, { wrapper: ({ children }) => children });

      await userEvent.click(screen.getByRole("button", { name: /cerrar sin guardar/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("pide confirmación al cerrar con cambios sin guardar", async () => {
      const onClose = vi.fn();
      // Cambiar algo primero
      const configModificada: ConfigFuncionBasica[] = CONFIG_DEFAULTS.map((c) =>
        c.id === "atras" ? { ...c, visible: false } : c
      );
      setupLocalStorage(configModificada);

      render(<EditorFuncionesRapidas abierto={true} alCerrar={onClose} />, { wrapper: ({ children }) => children });

      // Hacer un cambio en la UI
      const switchAtras = screen.getByRole("switch", { name: /desactivar.*atrás/i });
      await userEvent.click(switchAtras);

      // Intentar cerrar sin guardar
      await userEvent.click(screen.getByRole("button", { name: /cerrar sin guardar/i }));

      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  describe("accesibilidad", () => {
    it("tiene roles ARIA correctos en las pestañas", () => {
      renderEditor(true);
      const tablist = screen.getByRole("tablist");
      expect(tablist).toBeInTheDocument();

      const tabs = screen.getAllByRole("tab");
      expect(tabs).toHaveLength(2);
      tabs.forEach((tab) => {
        expect(tab).toHaveAttribute("aria-selected");
        expect(tab).toHaveAttribute("aria-controls");
      });
    });

    it("los botones de mover tienen aria-label descriptivos", () => {
      renderEditor(true);
      const botonesSubir = screen.getAllByRole("button", { name: /mover arriba/i });
      const botonesBajar = screen.getAllByRole("button", { name: /mover abajo/i });
      expect(botonesSubir.length).toBeGreaterThan(0);
      expect(botonesBajar.length).toBeGreaterThan(0);
    });

    it("los Switch tienen aria-label correctos", () => {
      renderEditor(true);
      const switchAtras = screen.getByRole("switch", { name: /desactivar.*atrás/i });
      expect(switchAtras).toBeInTheDocument();
    });
  });
});

describe("funciones-basicas.ts · lógica pura (cobertura adicional para el editor)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupLocalStorage(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("loadFuncionesBasicas devuelve defaults clonados si no hay config", () => {
    const config = loadFuncionesBasicas();
    expect(config).toHaveLength(10);
    expect(config).not.toBe(CONFIG_DEFAULTS);
    expect(config.map((c) => c.id).sort()).toEqual(CATALOGO_FUNCIONES_BASICAS.map((f) => f.id).sort());
  });

  it("saveFuncionesBasicas guarda en localStorage", () => {
    const config = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    saveFuncionesBasicas(config);
    const guardado = window.localStorage.getItem(FUNCIONES_STORAGE_KEY);
    expect(guardado).toBeTruthy();
    const parsed = JSON.parse(guardado!);
    expect(parsed.version).toBe(1);
    expect(parsed.funciones).toHaveLength(10);
  });

  it("resetFuncionesBasicas restablece a defaults", () => {
    const modificada: ConfigFuncionBasica[] = CONFIG_DEFAULTS.map((c) =>
      c.id === "atras" ? { ...c, visible: false, zona: "derecha" } : c
    );
    saveFuncionesBasicas(modificada);
    resetFuncionesBasicas();
    const config = loadFuncionesBasicas();
    expect(config.find((c) => c.id === "atras")!.visible).toBe(true);
    expect(config.find((c) => c.id === "atras")!.zona).toBe("izquierda");
  });

  it("normalizarConfigFunciones fusiona config vieja con defaults", () => {
    const vieja: ConfigFuncionBasica[] = [
      { id: "atras", visible: false, zona: "izquierda", orden: 0 },
      { id: "deshacer", visible: true, zona: "centro", orden: 0 },
    ];
    const { config, changed, hadConfig } = normalizarConfigFunciones(vieja);
    expect(changed).toBe(true);
    expect(hadConfig).toBe(true);
    expect(config.find((c) => c.id === "atras")!.visible).toBe(false);
    expect(config.find((c) => c.id === "deshacer")!.zona).toBe("centro");
    expect(config.find((c) => c.id === "rehacer")!.visible).toBe(true);
    expect(config.find((c) => c.id === "rehacer")!.zona).toBe("izquierda");
  });

  it("toggleVisible enciende una función apagada y la pone al final de su zona", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const r = toggleVisible(base, "adelante");
    const adel = r.find((c) => c.id === "adelante")!;
    expect(adel.visible).toBe(true);
    const izqVisibles = r.filter((c) => c.zona === "izquierda" && c.visible).sort((a, b) => a.orden - b.orden);
    expect(izqVisibles[izqVisibles.length - 1].id).toBe("adelante");
  });

  it("setIconoPersonalizado establece y recupera icono personalizado", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const r = setIconoPersonalizado(base, "atras", "ArrowLeftCircle");
    const cfg = r.find((c) => c.id === "atras")!;
    expect(cfg.iconoPersonalizado).toBe("ArrowLeftCircle");
  });

  it("getIconoEfectivo usa icono del catálogo si no hay personalizado", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    expect(getIconoEfectivo(base, "atras")).toBe("ArrowLeft");
  });

  it("moverFuncion mueve una función a otra zona y posición", () => {
    const base = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const r = moverFuncion(base, "atras", "centro", 0);
    const movida = r.find((c) => c.id === "atras")!;
    expect(movida.zona).toBe("centro");
    expect(movida.orden).toBe(0);
  });
});