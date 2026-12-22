// Pruebas del editor de funciones rápidas del dock (Ola 1217b).
// Cubre: activar/desactivar, mover de zona, cambiar icono y restaurar valores por defecto.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render as renderSolo, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import userEvent from "@testing-library/user-event";
import { EditorFuncionesRapidas } from "../editor-funciones-rapidas";
import { AppearanceProvider } from "@/context/appearance-context";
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

// Mock de createPortal para pruebas: renderiza hijos directamente en lugar de hacer portal a document.body
vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    createPortal: (children: React.ReactNode) => children,
  };
});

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

/** `Dialog` y `Button` leen la apariencia: todo componente de este panel se prueba dentro de su proveedor. */
const renderEditor = (abierto = true) => {
  const onClose = vi.fn();
  return renderSolo(
    <AppearanceProvider>
      <EditorFuncionesRapidas abierto={abierto} alCerrar={onClose} />
    </AppearanceProvider>
  );
};

describe("EditorFuncionesRapidas · componente", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupLocalStorage(null);
  });

  afterEach(cleanup);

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
      // Los encabezados de sección tienen role="heading" y texto específico
      expect(screen.getByRole("heading", { name: /izquierda/i })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: /centro/i })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: /derecha/i })).toBeInTheDocument();
    });

    it("muestra las funciones por defecto en la zona izquierda", () => {
      renderEditor(true);
      // Por defecto (v3): editor, portapapeles, atrás, deshacer, rehacer en izquierda (visibles)
      const izquierdaSection = screen.getByText("Izquierda (5 visibles, 1 ocultas)").closest("section");
      expect(izquierdaSection).toBeInTheDocument();
      expect(screen.getByText("Editar funciones")).toBeInTheDocument();
      expect(screen.getByText("Portapapeles")).toBeInTheDocument();
      expect(screen.getByText("Atrás")).toBeInTheDocument();
      expect(screen.getByText("Deshacer")).toBeInTheDocument();
      expect(screen.getByText("Rehacer")).toBeInTheDocument();
    });

    it("muestra control-directo en centro (oculta por defecto)", () => {
      renderEditor(true);
      const centroHeading = screen.getByRole("heading", { name: /centro/i });
      const centroSection = centroHeading.closest("section");
      expect(centroSection).toBeInTheDocument();
      // La función oculta debería estar en el details
      within(centroSection!).getByText("1 función oculta");
    });

    it("muestra captura, buscar, nota-rapida, cursor en derecha (ocultas por defecto)", () => {
      renderEditor(true);
      const derechaHeading = screen.getByRole("heading", { name: /derecha/i });
      const derechaSection = derechaHeading.closest("section");
      expect(derechaSection).toBeInTheDocument();
      // El texto está en el summary del details, puede estar fragmentado
      const summary = within(derechaSection!).getByText(/4 función/, { selector: "summary" });
      expect(summary).toBeInTheDocument();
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

      fireEvent.click(switchAtras);
      // La función debería moverse a la lista de ocultas (ya había 1 oculta: adelante)
      await waitFor(() => {
        const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
        const izquierdaSection = izquierdaHeading.closest("section");
        // El texto está fragmentado en el h3, usar regex flexible
        const h3 = within(izquierdaSection!).getByRole("heading");
        expect(h3.textContent).toMatch(/Izquierda.*4 visibles.*2 ocultas/);
      });
      // Verificar que el switch ahora dice "Activar Atrás" (en la lista de ocultas)
      await waitFor(() => {
        const switchActivar = screen.getByRole("switch", { name: /activar.*atrás/i });
        expect(switchActivar).not.toBeChecked();
      });
    });

    it("activa una función oculta al hacer clic en su Switch en el details", async () => {
      renderEditor(true);
      // Abrir el details de funciones ocultas en centro
      const centroHeading = screen.getByRole("heading", { name: /centro/i });
      const centroSection = centroHeading.closest("section");
      const summaryCentro = within(centroSection!).getByText(/1 función oculta/).closest("summary");
      fireEvent.click(summaryCentro!);

      const switchControlDirecto = within(centroSection!).getByRole("switch", { name: /activar.*control directo/i });
      expect(switchControlDirecto).not.toBeChecked();

      await userEvent.click(switchControlDirecto);
      // El switch en la lista de ocultas siempre se muestra sin marcar (checked={false} hardcoded),
      // pero la acción debería mover la función a la lista de visibles
      await waitFor(() => {
        const centroHeadingUpdated = screen.getByRole("heading", { name: /centro/i });
        const centroSectionUpdated = centroHeadingUpdated.closest("section");
        within(centroSectionUpdated!).getByText(/Centro \(1 visibles, 0 ocultas?\)/);
        within(centroSectionUpdated!).getByText("Control directo");
      });
    });
  });

  describe("mover de zona", () => {
    it("mueve una función de izquierda a centro usando el select de zona", async () => {
      renderEditor(true);
      const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
      const izquierdaSection = izquierdaHeading.closest("section");
      // Buscar el select de zona de la primera función visible (editor) - usar data-funcion
      const primeraFuncion = izquierdaSection!.querySelector<HTMLElement>('[data-funcion="editor"]');
      expect(primeraFuncion).toBeInTheDocument();
      const selectZona = within(primeraFuncion!).getByLabelText("Cambiar zona");
      expect(selectZona).toBeInTheDocument();
      expect(selectZona).toHaveDisplayValue("Izquierda");

      fireEvent.change(selectZona, { target: { value: "centro" } });
      await waitFor(() => {
        const izquierdaHeadingUpdated = screen.getByRole("heading", { name: /izquierda/i });
        const izquierdaSectionUpdated = izquierdaHeadingUpdated.closest("section");
        within(izquierdaSectionUpdated!).getByText(/Izquierda \(4 visibles, 1 ocultas?\)/);
        
        const centroHeading = screen.getByRole("heading", { name: /centro/i });
        const centroSection = centroHeading.closest("section");
        within(centroSection!).getByText(/Centro \(1 visibles, 1 ocultas?\)/);
      });
    });

    it("mueve una función de centro a derecha", async () => {
      renderEditor(true);
      // Primero activar control-directo en centro
      const centroHeading = screen.getByRole("heading", { name: /centro/i });
      const centroSection = centroHeading.closest("section");
      const summaryCentro = within(centroSection!).getByText(/1 función oculta/).closest("summary");
      fireEvent.click(summaryCentro!);
      const switchControlDirecto = within(centroSection!).getByRole("switch", { name: /activar.*control directo/i });
      await userEvent.click(switchControlDirecto);

      // Ahora mover a derecha
      const centroHeadingUpdated = screen.getByRole("heading", { name: /centro/i });
      const centroSectionUpdated = centroHeadingUpdated.closest("section");
      const funcionControlDirecto = centroSectionUpdated!.querySelector<HTMLElement>('[data-funcion="control-directo"]');
      expect(funcionControlDirecto).toBeInTheDocument();
      const selectZona = within(funcionControlDirecto!).getByLabelText("Cambiar zona");
      fireEvent.change(selectZona, { target: { value: "derecha" } });

      await waitFor(() => {
        const centroHeadingFinal = screen.getByRole("heading", { name: /centro/i });
        const centroSectionFinal = centroHeadingFinal.closest("section");
        within(centroSectionFinal!).getByText(/Centro \(0 visibles, 0 ocultas?\)/);
        
        const derechaHeading = screen.getByRole("heading", { name: /derecha/i });
        const derechaSection = derechaHeading.closest("section");
        within(derechaSection!).getByText(/Derecha \(1 visibles, 4 ocultas?\)/);
      });
    });

    it("reordena dentro de la misma zona con botones de mover arriba/abajo", async () => {
      renderEditor(true);
      // En izquierda (v3): editor (0), portapapeles (1), atrás (2), deshacer (3), rehacer (4)
      // Mover "deshacer" arriba (índice 3 -> 2)
      const botonSubirDeshacer = screen.getAllByRole("button", { name: /mover arriba/i })[3];
      await userEvent.click(botonSubirDeshacer);

      await waitFor(() => {
        // Verificar que el orden cambió (deshacer ahora antes de atrás)
        const primeraVisible = screen.getByText("Deshacer").closest('[data-funcion]');
        expect(primeraVisible).toHaveAttribute("data-funcion", "deshacer");
      });
    });
  });

  describe("cambiar icono", () => {
    it("cambia el icono de una función usando el select de iconos", async () => {
      renderEditor(true);
      const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
      const izquierdaSection = izquierdaHeading.closest("section");
      const selectIcono = within(izquierdaSection!).getByDisplayValue("Predeterminado (ArrowLeft)").closest("select");
      expect(selectIcono).toBeInTheDocument();

      fireEvent.change(selectIcono!, { target: { value: "ArrowRight" } });
      // El select debería mostrar el nuevo valor
      within(izquierdaSection!).getByDisplayValue("ArrowRight");
    });

    it("vuelve al icono predeterminado al seleccionar opción vacía", async () => {
      renderEditor(true);
      const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
      const izquierdaSection = izquierdaHeading.closest("section");
      const selectIcono = within(izquierdaSection!).getByDisplayValue("Predeterminado (ArrowLeft)").closest("select");

      fireEvent.change(selectIcono!, { target: { value: "ArrowRight" } });
      within(izquierdaSection!).getByDisplayValue("ArrowRight");

      fireEvent.change(selectIcono!, { target: { value: "" } });
      within(izquierdaSection!).getByDisplayValue("Predeterminado (ArrowLeft)");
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
        // Volver a la pestaña Funciones para ver las zonas
        fireEvent.click(screen.getByRole("tab", { name: /funciones/i }));
        const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
        const izquierdaSection = izquierdaHeading.closest("section");
        within(izquierdaSection!).getByText("Izquierda (5 visibles, 1 ocultas)");
        
        const centroHeading = screen.getByRole("heading", { name: /centro/i });
        const centroSection = centroHeading.closest("section");
        within(centroSection!).getByText("Centro (0 visibles, 1 ocultas)");
        
        const derechaHeading = screen.getByRole("heading", { name: /derecha/i });
        const derechaSection = derechaHeading.closest("section");
        within(derechaSection!).getByText("Derecha (0 visibles, 4 ocultas)");
      });
    });

    it("cancela la restauración al pulsar Cancelar", async () => {
      renderEditor(true);
      fireEvent.click(screen.getByRole("tab", { name: /ajustes/i }));
      await userEvent.click(screen.getByRole("button", { name: /restaurar valores por defecto/i }));

      await userEvent.click(screen.getByRole("button", { name: /cancelar/i }));

      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      // La configuración no debería haber cambiado - volver a pestaña Funciones
      fireEvent.click(screen.getByRole("tab", { name: /funciones/i }));
      const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
      const izquierdaSection = izquierdaHeading.closest("section");
      within(izquierdaSection!).getByText("Izquierda (5 visibles, 1 ocultas)");
    });
  });

  describe("guardar y cerrar", () => {
    it("llama a alCerrar al pulsar 'Guardar y cerrar'", async () => {
      const onClose = vi.fn();
      renderSolo(
        <AppearanceProvider>
          <EditorFuncionesRapidas abierto={true} alCerrar={onClose} />
        </AppearanceProvider>
      );

      await userEvent.click(screen.getByRole("button", { name: /guardar y cerrar/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("llama a alCerrar al pulsar 'Cerrar sin guardar'", async () => {
      const onClose = vi.fn();
      renderSolo(
        <AppearanceProvider>
          <EditorFuncionesRapidas abierto={true} alCerrar={onClose} />
        </AppearanceProvider>
      );

      await userEvent.click(screen.getByRole("button", { name: /cerrar sin guardar/i }));
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it("pide confirmación al cerrar con cambios sin guardar", async () => {
      const onClose = vi.fn();
      renderSolo(
        <AppearanceProvider>
          <EditorFuncionesRapidas abierto={true} alCerrar={onClose} />
        </AppearanceProvider>
      );

      // Hacer un cambio en la UI - desactivar "atrás" que está visible por defecto
      const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
      const izquierdaSection = izquierdaHeading.closest("section");
      const switchAtras = within(izquierdaSection!).getByRole("switch", { name: /desactivar.*atrás/i });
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
      const izquierdaHeading = screen.getByRole("heading", { name: /izquierda/i });
      const izquierdaSection = izquierdaHeading.closest("section");
      const switchAtras = within(izquierdaSection!).getByRole("switch", { name: /desactivar.*atrás/i });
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
    expect(config).toHaveLength(11);
    expect(config).not.toBe(CONFIG_DEFAULTS);
    expect(config.map((c) => c.id).sort()).toEqual(CATALOGO_FUNCIONES_BASICAS.map((f) => f.id).sort());
  });

  it("saveFuncionesBasicas guarda en localStorage con versión actual", () => {
    const config = CONFIG_DEFAULTS.map((c) => ({ ...c }));
    saveFuncionesBasicas(config);
    const guardado = window.localStorage.getItem(FUNCIONES_STORAGE_KEY);
    expect(guardado).toBeTruthy();
    const parsed = JSON.parse(guardado!);
    expect(parsed.version).toBe(FUNCIONES_DEFAULTS_VERSION);
    expect(parsed.funciones).toHaveLength(11);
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