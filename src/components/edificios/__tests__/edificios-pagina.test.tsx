import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import EdificiosPagina from "../edificios-pagina";
import { CATALOGO_FUENTES, fuentesParaPiso, type DefinicionFuente, type RespuestaFuente } from "@/lib/edificios/fuentes";
import type { Edificio, Piso } from "@/lib/edificios/tipos";

function mockMatchMedia(matches = false) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query) => ({
      matches,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

const renderWithProviders = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

beforeEach(() => {
  mockMatchMedia(false);
});

const AHORA = 1_750_000_000_000;

function setupFakeTimers() {
  vi.useFakeTimers();
  vi.setSystemTime(AHORA);
}

function teardownFakeTimers() {
  vi.useRealTimers();
}

function mockFetch(respuestas: Map<string, RespuestaFuente<unknown>> = new Map()) {
  const defaultRespuestas = new Map<string, RespuestaFuente<unknown>>([
    ["/api/mando/canales", { datos: [], metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/mando/directores", { datos: [], metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/mando/colas", { datos: [], metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/mando/agentes", { datos: [], metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/mando/medios", { datos: [], metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/mando/nodos", { datos: [], metadatos: { medio: "mando", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/neuronas/lista", { datos: [], metadatos: { medio: "neuronas", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/neuronas/detalle", { datos: null, metadatos: { medio: "neuronas", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/cerebros/compartidos", { datos: [], metadatos: { medio: "cerebros", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/cerebros/sincronizacion", { datos: [], metadatos: { medio: "cerebros", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/organos/computo", { datos: [], metadatos: { medio: "organos", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/organos/memoria", { datos: [], metadatos: { medio: "organos", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/organos/comunicacion", { datos: [], metadatos: { medio: "organos", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/telepatia/fusiones", { datos: [], metadatos: { medio: "telepatia", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/telepatia/procesos", { datos: [], metadatos: { medio: "telepatia", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/telepatia/preferencias", { datos: null, metadatos: { medio: "telepatia", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/recursos/presupuestos", { datos: [], metadatos: { medio: "recursos", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/recursos/cuentas", { datos: [], metadatos: { medio: "recursos", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/recursos/creditos", { datos: null, metadatos: { medio: "recursos", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/servidores/backends", { datos: [], metadatos: { medio: "servidores", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/servidores/almacenamiento", { datos: [], metadatos: { medio: "servidores", obtenidoEn: AHORA, error: null, vacio: true } }],
    ["/api/servidores/computo", { datos: null, metadatos: { medio: "servidores", obtenidoEn: AHORA, error: null, vacio: true } }],
  ]);

  const merged = new Map([...defaultRespuestas, ...respuestas]);

  const fetchMock = vi.fn(async (url: string) => {
    const key = url.toString().split("?")[0];
    const respuesta = merged.get(key);
    if (!respuesta) {
      return { ok: false, status: 404, json: async () => ({ error: "Not found" }) };
    }
    return {
      ok: respuesta.metadatos.error === null,
      status: respuesta.metadatos.error === null ? 200 : 500,
      json: async () => respuesta.datos,
    };
  });
  (globalThis as any).fetch = fetchMock;
  return fetchMock;
}

function mockLocalStorage(inicial: Edificio[] = []) {
  const store = new Map<string, string>();
  if (inicial.length > 0) {
    store.set("starseed.edificios.v1", JSON.stringify(inicial));
  }
  vi.spyOn(Storage.prototype, "getItem").mockImplementation((key: string) => store.get(key) ?? null);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation((key: string, value: string) => {
    store.set(key, value);
  });
}

function fuenteConDatos<T>(datos: T, medio: "mando" | "local" = "mando"): DefinicionFuente<T> {
  return {
    id: `test-${medio}`,
    nombre: `Fuente ${medio}`,
    descripcion: "Fuente de prueba",
    medio,
    formatoPorDefecto: "lista",
    fetcher: vi.fn().mockResolvedValue({
      datos,
      metadatos: { medio, obtenidoEn: AHORA, error: null, vacio: false },
    }),
  };
}

function fuenteVacia(medio: "mando" | "local" = "mando"): DefinicionFuente<unknown[]> {
  return {
    id: `test-vacia-${medio}`,
    nombre: `Fuente vacía ${medio}`,
    descripcion: "Sin datos",
    medio,
    formatoPorDefecto: "lista",
    fetcher: vi.fn().mockResolvedValue({
      datos: [],
      metadatos: { medio, obtenidoEn: AHORA, error: null, vacio: true },
    }),
  };
}

function fuenteConError(medio: "mando" | "local" = "mando"): DefinicionFuente<null> {
  return {
    id: `test-error-${medio}`,
    nombre: `Fuente error ${medio}`,
    descripcion: "Con error",
    medio,
    formatoPorDefecto: "lista",
    fetcher: vi.fn().mockResolvedValue({
      datos: null,
      metadatos: { medio, obtenidoEn: AHORA, error: "HTTP 500", vacio: true },
    }),
  };
}

describe("EdificiosPagina — Página principal de Edificios (E2)", () => {
  it("carga los tres edificios por defecto (MetaGenesis, Genesis, PoliGenesis)", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    // Wait for loading to complete
    await waitFor(() => {
      expect(screen.queryByText(/Cargando edificios/)).not.toBeInTheDocument();
    }, { timeout: 10000 });

    // Check buildings appear in the building list (last occurrence of each name)
    const edificiosList = screen.getByText("Tus edificios (3)").closest("div")?.parentElement;
    expect(screen.getAllByText("MetaGenesis").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Genesis").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("PoliGenesis").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Tus edificios (3)")).toBeInTheDocument();
  });

  it("permite crear un nuevo edificio", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("Tus edificios (3)")).toBeInTheDocument());

    const btnNuevo = screen.getByRole("button", { name: /nuevo edificio/i });
    fireEvent.click(btnNuevo);

    const input = screen.getByPlaceholderText("Nombre del nuevo edificio");
    fireEvent.change(input, { target: { value: "Mi Edificio" } });
    fireEvent.click(screen.getByRole("button", { name: /crear/i }));

    await waitFor(() => {
      expect(screen.getAllByText("Mi Edificio").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText("Tus edificios (4)")).toBeInTheDocument();
    });
  });

  it("permite renombrar un edificio", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("Tus edificios (3)")).toBeInTheDocument());

    const btnEditar = screen.getByRole("button", { name: /renombrar/i });
    fireEvent.click(btnEditar);

    const input = screen.getByDisplayValue("MetaGenesis");
    fireEvent.change(input, { target: { value: "MetaGenesis Renovado" } });
    fireEvent.click(screen.getByRole("button", { name: /guardar/i }));

    await waitFor(() => {
      expect(screen.getAllByText("MetaGenesis Renovado").length).toBeGreaterThanOrEqual(1);
      expect(screen.queryByText("MetaGenesis", { exact: true })).not.toBeInTheDocument();
    });
  });

  it("permite añadir un piso al edificio activo", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("Tus edificios (3)")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);

    const inputNombre = screen.getByPlaceholderText("Nombre del piso");
    fireEvent.change(inputNombre, { target: { value: "Piso de Prueba" } });

    const selectFuncion = screen.getByRole("combobox", { name: /función del piso/i });
    fireEvent.change(selectFuncion, { target: { value: "operaciones" } });

    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => {
      expect(screen.getByText("Piso de Prueba")).toBeInTheDocument();
    });
  });

  it("cambia entre vista Grafo y vista Tablero", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("Tus edificios (3)")).toBeInTheDocument());

    expect(screen.getByRole("tab", { name: /grafo de pisos/i })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /tablero 2d/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /tablero 2d/i }));
    // Tablero 2D shows a message when no floor is selected
    expect(screen.getByText(/selecciona un piso en la vista grafo/i)).toBeInTheDocument();
  });
});

describe("PisosGrafo — Grafo de pisos", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("muestra los pisos del edificio como nodos", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);
    const inputNombre = screen.getByPlaceholderText("Nombre del piso");
    fireEvent.change(inputNombre, { target: { value: "Piso A" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Piso A")).toBeInTheDocument());

    fireEvent.click(btnPiso);
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Piso B" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Piso B")).toBeInTheDocument());

    expect(screen.getAllByText(/piso a/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/piso b/i).length).toBeGreaterThan(0);
  });

  it("permite crear un vínculo entre dos pisos", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const crearPiso = async (nombre: string) => {
      const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
      fireEvent.click(btnPiso);
      fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: nombre } });
      fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));
      await waitFor(() => expect(screen.getByText(nombre)).toBeInTheDocument());
    };

    await crearPiso("Piso Origen");
    await crearPiso("Piso Destino");

    const btnOrigen = screen.getByRole("button", { name: /piso origen/i });
    fireEvent.click(btnOrigen);

    const btnDestino = screen.getByRole("button", { name: /piso destino/i });
    fireEvent.click(btnDestino);

    await waitFor(() => {
      expect(screen.getByText(/vínculo.*creado/i)).toBeInTheDocument();
    });
  });

  it("muestra la leyenda de tipos de vínculo", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    expect(screen.getByText("contiene")).toBeInTheDocument();
    expect(screen.getByText("sincroniza")).toBeInTheDocument();
    expect(screen.getByText("alimenta")).toBeInTheDocument();
    expect(screen.getByText("ejecuta")).toBeInTheDocument();
    expect(screen.getByText("refleja")).toBeInTheDocument();
  });
});

describe("PisoTablero — Tablero 2D con fuentes inyectadas", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("pinta datos de una fuente cuando hay datos", async () => {
    const datosMock = [
      { id: "1", nombre: "Canal Alpha", estado: "activo", mensajes: 42 },
      { id: "2", nombre: "Canal Beta", estado: "inactivo", mensajes: 7 },
    ];

    const fuente = fuenteConDatos(datosMock, "mando");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => datosMock,
    });
    (globalThis as any).fetch = fetchMock;

    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Operaciones" } });
    const selectFuncion = screen.getByRole("combobox", { name: /función del piso/i });
    fireEvent.change(selectFuncion, { target: { value: "operaciones" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Operaciones")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("tab", { name: /grafo de pisos/i }));
    const btnPisoCreado = screen.getByRole("button", { name: /operaciones/i });
    fireEvent.click(btnPisoCreado);

    fireEvent.click(screen.getByRole("tab", { name: /tablero 2d/i }));

    await waitFor(() => {
      expect(screen.getByText("Canal Alpha")).toBeInTheDocument();
      expect(screen.getByText("Canal Beta")).toBeInTheDocument();
      expect(screen.getByText("42")).toBeInTheDocument();
    });
  });

  it("indica 'Sin datos' cuando la fuente responde vacía", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [],
    });
    (globalThis as any).fetch = fetchMock;

    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Piso Vacío" } });
    const selectFuncion = screen.getByRole("combobox", { name: /función del piso/i });
    fireEvent.change(selectFuncion, { target: { value: "operaciones" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Piso Vacío")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("tab", { name: /grafo de pisos/i }));
    fireEvent.click(screen.getByRole("button", { name: /piso vacío/i }));

    fireEvent.click(screen.getByRole("tab", { name: /tablero 2d/i }));

    await waitFor(() => {
      expect(screen.getByText(/sin datos/i)).toBeInTheDocument();
    });
  });

  it("indica error cuando la fuente falla", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: "Internal Server Error" }),
    });
    (globalThis as any).fetch = fetchMock;

    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Piso Error" } });
    const selectFuncion = screen.getByRole("combobox", { name: /función del piso/i });
    fireEvent.change(selectFuncion, { target: { value: "operaciones" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Piso Error")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("tab", { name: /grafo de pisos/i }));
    fireEvent.click(screen.getByRole("button", { name: /piso error/i }));

    fireEvent.click(screen.getByRole("tab", { name: /tablero 2d/i }));

    await waitFor(() => {
      expect(screen.getByText(/error/i)).toBeInTheDocument();
    });
  });

  it("permite cambiar el formato de vista (tabla, grilla, lista, etc.)", async () => {
    const datosMock = [{ id: "1", nombre: "Item 1" }, { id: "2", nombre: "Item 2" }];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => datosMock,
    });
    (globalThis as any).fetch = fetchMock;

    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Test Formato" } });
    const selectFuncion = screen.getByRole("combobox", { name: /función del piso/i });
    fireEvent.change(selectFuncion, { target: { value: "operaciones" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Test Formato")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("tab", { name: /grafo de pisos/i }));
    fireEvent.click(screen.getByRole("button", { name: /test formato/i }));

    fireEvent.click(screen.getByRole("tab", { name: /tablero 2d/i }));

    await waitFor(() => {
      const selectFormato = screen.getByRole("combobox", { name: /formato de vista/i });
      expect(selectFormato).toBeInTheDocument();

      fireEvent.change(selectFormato, { target: { value: "grilla" } });
      expect(screen.getByText("Item 1")).toBeInTheDocument();
    });
  });

  it("permite añadir una carpeta dinámica conectando una fuente", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [{ id: "1", nombre: "Doc 1" }],
    });
    (globalThis as any).fetch = fetchMock;

    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    fireEvent.click(btnPiso);
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Contenidos" } });
    const selectFuncion = screen.getByRole("combobox", { name: /función del piso/i });
    fireEvent.change(selectFuncion, { target: { value: "contenidos" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => expect(screen.getByText("Contenidos")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("tab", { name: /grafo de pisos/i }));
    fireEvent.click(screen.getByRole("button", { name: /contenidos/i }));

    fireEvent.click(screen.getByRole("tab", { name: /tablero 2d/i }));

    await waitFor(() => {
      const btnAgregar = screen.getByRole("button", { name: /añadir carpeta/i });
      fireEvent.click(btnAgregar);

      const inputCarpeta = screen.getByPlaceholderText("Nombre de la carpeta");
      fireEvent.change(inputCarpeta, { target: { value: "Mis Documentos" } });

      const selectFuente = screen.getByRole("combobox", { name: /fuente de datos/i });
      fireEvent.change(selectFuente, { target: { value: "local-documentos" } });

      fireEvent.click(screen.getByRole("button", { name: /crear/i }));

      expect(screen.getByText("Mis Documentos")).toBeInTheDocument();
    });
  });
});

describe("Accesos rápidos y navegación", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tiene botones de acceso a MetaGenesis, Genesis, PoliGenesis y Cerebros", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    expect(screen.getByRole("button", { name: /metagenesis/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /genesis/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /poligenesis/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /cerebros/i })).toBeInTheDocument();
  });

  it("tiene modo eco (prefers-reduced-motion)", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    expect(screen.getByRole("checkbox", { name: /modo eco/i })).toBeInTheDocument();
  });
});

describe("Persistencia en localStorage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("guarda los cambios en localStorage al crear edificio", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /nuevo edificio/i }));
    fireEvent.change(screen.getByPlaceholderText("Nombre del nuevo edificio"), { target: { value: "Persistente" } });
    fireEvent.click(screen.getByRole("button", { name: /crear/i }));

    await waitFor(() => {
      expect(setItemSpy).toHaveBeenCalledWith(
        "starseed.edificios.v1",
        expect.stringContaining("Persistente")
      );
    });
  });

  it("guarda los cambios en localStorage al añadir piso", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /añadir piso/i }));
    fireEvent.change(screen.getByPlaceholderText("Nombre del piso"), { target: { value: "Piso Guardado" } });
    fireEvent.click(screen.getByRole("button", { name: /crear piso/i }));

    await waitFor(() => {
      expect(setItemSpy).toHaveBeenCalledWith(
        "starseed.edificios.v1",
        expect.stringContaining("Piso Guardado")
      );
    });
  });
});

describe("Accesibilidad", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("los botones y enlaces tienen cursor-pointer y nombres accesibles", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const btnNuevo = screen.getByRole("button", { name: /nuevo edificio/i });
    expect(btnNuevo).toHaveAttribute("type", "button");
    expect(btnNuevo).toHaveClass("cursor-pointer");

    const btnPiso = screen.getByRole("button", { name: /añadir piso/i });
    expect(btnPiso).toHaveAttribute("type", "button");

    const linkCerebros = screen.getByRole("link", { name: /cerebros/i });
    expect(linkCerebros).toHaveAttribute("href", "/cerebros");
  });

  it("el selector de edificio tiene aria-label", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const select = screen.getByRole("combobox", { name: /seleccionar edificio/i });
    expect(select).toBeInTheDocument();
  });

  it("el grafo tiene role=graphics-document y aria-label", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const grafo = screen.getByRole("graphics-document");
    expect(grafo).toHaveAttribute("aria-label");
  });
});

describe("Identidad Trinity Liquid Crystal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("usa colores cyan/fuchsia/emerald del tema Trinity", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    const header = screen.getByText("Edificio activo").closest("div");
    expect(header).toHaveClass("border-cyan-500/20");
    expect(header).toHaveClass("bg-cyan-950/20");
  });

  it("los badges de ámbito usan gradientes distintivos", async () => {
    mockFetch(new Map());
    mockLocalStorage([]);

    renderWithProviders(<EdificiosPagina />);

    await waitFor(() => expect(screen.getByText("MetaGenesis")).toBeInTheDocument());

    expect(screen.getByText("metagenesis")).toHaveClass("border-fuchsia-500/30");
    expect(screen.getByText("genesis")).toHaveClass("border-cyan-500/30");
    expect(screen.getByText("poligenesis")).toHaveClass("border-amber-500/30");
  });
});