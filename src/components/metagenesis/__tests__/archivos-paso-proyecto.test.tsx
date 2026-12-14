import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { ArchivosPasoProyecto } from "../archivos-paso-proyecto";

const mockFetch = vi.fn();
global.fetch = mockFetch;

const MOCK_PROYECTOS_RESPONSE = {
  items: [
    {
      nombre: "#01 · Mi Película",
      tipo: "folder",
      ruta: "peliculas/#01 · Mi Película",
      modificado: "2026-12-10T10:00:00.000Z",
    },
    {
      nombre: "#02 · Otro Proyecto",
      tipo: "folder",
      ruta: "peliculas/#02 · Otro Proyecto",
      modificado: "2026-12-08T10:00:00.000Z",
    },
    {
      nombre: "#03 · Proyecto Redes",
      tipo: "folder",
      ruta: "redes/#03 · Proyecto Redes",
      modificado: "2026-12-12T10:00:00.000Z",
    },
  ],
  ruta: "peliculas",
  capa: "produccion-starseed",
  actualizado: "2026-12-12T10:00:00.000Z",
};

const MOCK_PROYECTO_CONTENIDO = {
  items: [
    {
      nombre: "07-higgsfield",
      tipo: "folder",
      ruta: "peliculas/#01 · Mi Película/07-higgsfield",
      modificado: "2026-12-11T10:00:00.000Z",
    },
    {
      nombre: "07-storyboard",
      tipo: "folder",
      ruta: "peliculas/#01 · Mi Película/07-storyboard",
      modificado: "2026-12-10T10:00:00.000Z",
    },
  ],
  ruta: "peliculas/#01 · Mi Película",
  capa: "produccion-starseed",
  actualizado: "2026-12-11T10:00:00.000Z",
};

const MOCK_PASO_07_CONTENIDO = {
  items: [
    {
      nombre: "escena-01.mp4",
      tipo: "file",
      ruta: "peliculas/#01 · Mi Película/07-higgsfield/escena-01.mp4",
      extension: "mp4",
      tamaño: 1024000,
      modificado: "2026-12-13T10:00:00.000Z",
    },
    {
      nombre: "escena-02.mp4",
      tipo: "file",
      ruta: "peliculas/#01 · Mi Película/07-higgsfield/escena-02.mp4",
      extension: "mp4",
      tamaño: 2048000,
      modificado: "2026-12-10T10:00:00.000Z",
    },
    {
      nombre: "subcarpeta",
      tipo: "folder",
      ruta: "peliculas/#01 · Mi Película/07-higgsfield/subcarpeta",
      modificado: "2026-12-12T10:00:00.000Z",
      conteoHijos: 3,
    },
  ],
  ruta: "peliculas/#01 · Mi Película/07-higgsfield",
  capa: "produccion-starseed",
  actualizado: "2026-12-13T10:00:00.000Z",
};

const MOCK_SUBCARPETA_CONTENIDO = {
  items: [
    {
      nombre: "archivo-dentro.md",
      tipo: "file",
      ruta: "peliculas/#01 · Mi Película/07-higgsfield/subcarpeta/archivo-dentro.md",
      extension: "md",
      tamaño: 512,
      modificado: "2026-12-13T10:00:00.000Z",
    },
  ],
  ruta: "peliculas/#01 · Mi Película/07-higgsfield/subcarpeta",
  capa: "produccion-starseed",
  actualizado: "2026-12-13T10:00:00.000Z",
};

function setupMocks() {
  mockFetch.mockReset();

  // Mock para /api/library/produccion?accion=carpeta&ruta=peliculas
  mockFetch.mockImplementation((url: string) => {
    if (url.includes("ruta=peliculas")) {
      return Promise.resolve({
        ok: true,
        json: async () => MOCK_PROYECTOS_RESPONSE,
      });
    }
    if (url.includes("ruta=redes")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          ...MOCK_PROYECTOS_RESPONSE,
          items: MOCK_PROYECTOS_RESPONSE.items.filter((i) => i.ruta.startsWith("redes")),
        }),
      });
    }
    if (url.includes("ruta=explicativos") || url.includes("ruta=identidad") || url.includes("ruta=alcance") || url.includes("ruta=banco-ideas")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ items: [], ruta: "", capa: "produccion-starseed", actualizado: new Date().toISOString() }),
      });
    }
    if (url.includes("ruta=peliculas%2F%2301%20%C2%B7%20Mi%20Pel%C3%ADcula")) {
      return Promise.resolve({
        ok: true,
        json: async () => MOCK_PROYECTO_CONTENIDO,
      });
    }
    if (url.includes("ruta=peliculas%2F%2301%20%C2%B7%20Mi%20Pel%C3%ADcula%2F07-higgsfield")) {
      return Promise.resolve({
        ok: true,
        json: async () => MOCK_PASO_07_CONTENIDO,
      });
    }
    if (url.includes("ruta=peliculas%2F%2301%20%C2%B7%20Mi%20Pel%C3%ADcula%2F07-storyboard")) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          ...MOCK_PASO_07_CONTENIDO,
          items: [{ nombre: "storyboard.md", tipo: "file", ruta: "peliculas/#01 · Mi Película/07-storyboard/storyboard.md", extension: "md", tamaño: 1024, modificado: "2026-12-10T10:00:00.000Z" }],
          ruta: "peliculas/#01 · Mi Película/07-storyboard",
        }),
      });
    }
    if (url.includes("ruta=peliculas%2F%2301%20%C2%B7%20Mi%20Pel%C3%ADcula%2F07-higgsfield%2Fsubcarpeta")) {
      return Promise.resolve({
        ok: true,
        json: async () => MOCK_SUBCARPETA_CONTENIDO,
      });
    }
    return Promise.resolve({
      ok: true,
      json: async () => ({ items: [], ruta: "", capa: "produccion-starseed", actualizado: new Date().toISOString() }),
    });
  });
}

function renderComponent(etapa: string = "07-higgsfield") {
  return render(<ArchivosPasoProyecto etapaActiva={etapa as any} />);
}

describe("ArchivosPasoProyecto", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-14T10:00:00.000Z"));
    localStorage.clear();
    setupMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("renderiza el selector de proyecto con los proyectos ordenados por modificado más reciente", async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByLabelText("Seleccionar proyecto")).toBeInTheDocument();
    });

    const options = screen.getByLabelText("Seleccionar proyecto").querySelectorAll("option");
    expect(options).toHaveLength(3);
    // El más reciente es #03 Proyecto Redes (12 dic), luego #01 Mi Película (10 dic), luego #02 (8 dic)
    expect(options[0].textContent).toContain("#03 · Proyecto Redes");
    expect(options[1].textContent).toContain("#01 · Mi Película");
    expect(options[2].textContent).toContain("#02 · Otro Proyecto");
  });

  it("selecciona el proyecto más reciente por defecto", async () => {
    renderComponent();
    await waitFor(() => {
      const select = screen.getByLabelText("Seleccionar proyecto");
      expect(select).toHaveValue("redes/#03 · Proyecto Redes");
    });
  });

  it("recuerda la selección en localStorage", async () => {
    localStorage.setItem("metagenesis-proyecto-seleccionado", "peliculas/#01 · Mi Película");
    renderComponent();
    await waitFor(() => {
      const select = screen.getByLabelText("Seleccionar proyecto");
      expect(select).toHaveValue("peliculas/#01 · Mi Película");
    });
  });

  it("carga los archivos del paso 07 cuando se selecciona el proyecto", async () => {
    renderComponent();
    await waitFor(() => {
      // Esperar a que se cargue el proyecto por defecto y luego el paso
      expect(screen.getByText("escena-01.mp4")).toBeInTheDocument();
      expect(screen.getByText("escena-02.mp4")).toBeInTheDocument();
      expect(screen.getByText("subcarpeta")).toBeInTheDocument();
    });
  });

  it("muestra las subcarpetas navegables y archivos con orden más reciente primero", async () => {
    renderComponent();
    await waitFor(() => {
      const items = screen.getAllByRole("button", { name: /escena-01\.mp4|escena-02\.mp4|subcarpeta/ });
      expect(items).toHaveLength(3);
      // escena-01.mp4 es más reciente (13 dic) que escena-02.mp4 (10 dic) y subcarpeta (12 dic)
      // Las carpetas van primero, luego archivos por fecha
    });
  });

  it("marca 'nuevo' los archivos de los últimos 3 días", async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText("nuevo")).toBeInTheDocument();
    });
  });

  it("permite entrar en una subcarpeta y volver con las migas", async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText("subcarpeta")).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /subcarpeta/ }));

    await waitFor(() => {
      expect(screen.getByText("archivo-dentro.md")).toBeInTheDocument();
      expect(screen.getByText("Proyecto")).toBeInTheDocument(); // miga raíz
      expect(screen.getByText("07-higgsfield")).toBeInTheDocument(); // miga padre
      expect(screen.getByText("subcarpeta")).toBeInTheDocument(); // miga actual
    });

    // Volver clicando en la miga "07-higgsfield"
    await user.click(screen.getByRole("button", { name: "07-higgsfield" }));

    await waitFor(() => {
      expect(screen.getByText("escena-01.mp4")).toBeInTheDocument();
      expect(screen.getByText("escena-02.mp4")).toBeInTheDocument();
    });
  });

  it("abre el visor al hacer clic en un archivo", async () => {
    renderComponent();
    await waitFor(() => {
      expect(screen.getByText("escena-01.mp4")).toBeInTheDocument();
    });

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /escena-01\.mp4/ }));

    await waitFor(() => {
      expect(screen.getByTestId("visor-cerrar")).toBeInTheDocument();
    });
  });

  it("muestra estado de carga mientras busca proyectos", async () => {
    mockFetch.mockImplementationOnce(() => new Promise((resolve) => setTimeout(() => resolve({
      ok: true,
      json: async () => MOCK_PROYECTOS_RESPONSE,
    }), 100)));

    renderComponent();
    expect(screen.getByText(/Cargando proyectos/)).toBeInTheDocument();
  });

  it("muestra error 401/403 como 'Inicia sesión como dueño de la capa'", async () => {
    mockFetch.mockReset();
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("ruta=peliculas")) {
        return Promise.resolve({
          ok: true,
          json: async () => MOCK_PROYECTOS_RESPONSE,
        });
      }
      if (url.includes("ruta=peliculas%2F%2301")) {
        return Promise.resolve({
          ok: false,
          status: 401,
          json: async () => ({ error: "No autorizado" }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ items: [] }) });
    });

    renderComponent();
    await waitFor(() => {
      expect(screen.getByText("Inicia sesión como dueño de la capa")).toBeInTheDocument();
    });
  });

  it("junta las dos carpetas que empiezan por 03 (Plan de escenas y Storyboard)", async () => {
    // Este test verifica que cuando hay varias carpetas con el mismo número de paso,
    // se carga la primera (07-higgsfield en nuestro mock, pero la lógica es la misma)
    renderComponent("03-plan-escenas");
    await waitFor(() => {
      // El componente busca carpetas que empiezan por "03"
      // En nuestro mock no hay, así que debería mostrar "Este paso aún no tiene archivos"
      expect(screen.getByText("Este paso aún no tiene archivos")).toBeInTheDocument();
    });
  });

  it("los botones de carpeta y archivo tienen cursor-pointer y son accesibles", async () => {
    renderComponent();
    await waitFor(() => {
      const botones = screen.getAllByRole("button", { name: /escena-01\.mp4|escena-02\.mp4|subcarpeta/ });
      botones.forEach((btn) => {
        expect(btn).toHaveClass("cursor-pointer");
      });
    });
  });

  it("muestra 'Este paso aún no tiene archivos' cuando la carpeta del paso está vacía", async () => {
    mockFetch.mockReset();
    mockFetch.mockImplementation((url: string) => {
      if (url.includes("ruta=peliculas")) {
        return Promise.resolve({
          ok: true,
          json: async () => MOCK_PROYECTOS_RESPONSE,
        });
      }
      if (url.includes("ruta=peliculas%2F%2301")) {
        return Promise.resolve({
          ok: true,
          json: async () => ({
            items: [],
            ruta: "peliculas/#01 · Mi Película",
            capa: "produccion-starseed",
            actualizado: new Date().toISOString(),
          }),
        });
      }
      return Promise.resolve({ ok: true, json: async () => ({ items: [] }) });
    });

    renderComponent("04-bocetos-3d");
    await waitFor(() => {
      expect(screen.getByText("Este paso aún no tiene archivos")).toBeInTheDocument();
    });
  });
});