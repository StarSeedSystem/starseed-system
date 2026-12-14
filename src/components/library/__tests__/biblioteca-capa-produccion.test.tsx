import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { EntityLibraryArea } from "@/app/(app)/library/page";
import "@testing-library/jest-dom/vitest";

const MOCK_DESTINATIONS = [
  { ref: { kind: "user", id: "user-123" }, label: "Mi biblioteca" },
  { ref: { kind: "page", id: "page-456" }, label: "Mi Pagina", hint: "Dueno/a" },
  { ref: { kind: "group", id: "group-789" }, label: "Mi Grupo", hint: "Miembro" },
];

// Usuario simulado de Supabase: null = sin sesión (modo local), objeto = con sesión.
let usuarioSimulado: { id: string } | null = null;

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: vi.fn().mockImplementation(() => Promise.resolve({ data: { user: usuarioSimulado }, error: null })),
    },
  }),
}));

vi.mock("@/lib/library/entity-library", async () => {
  const actual = await vi.importActual<typeof import("@/lib/library/entity-library")>(
    "@/lib/library/entity-library",
  );
  return {
    ...actual,
    useMyLibraryDestinations: vi.fn(() => ({ destinations: MOCK_DESTINATIONS, loading: false })),
    libraryRef: actual.libraryRef,
  };
});

vi.mock("@/components/library/capa-produccion-view", () => ({
  CapaProduccionView: ({ initialRuta, initialArchivo }: { initialRuta?: string; initialArchivo?: string }) => (
    <div data-testid="capa-produccion-view" data-ruta={initialRuta ?? ""} data-archivo={initialArchivo ?? ""}>
      CapaProduccionView
    </div>
  ),
}));

vi.mock("@/components/library/entity-library-panel", () => ({
  EntityLibraryPanel: () => <div data-testid="entity-library-panel">EntityLibraryPanel</div>,
}));

vi.mock("@/components/auth/puerta-sesion", () => ({
  PuertaSesion: ({ vista, nombrePagina }: { vista: string; nombrePagina: string }) => (
    <div data-testid="puerta-sesion">PuertaSesion: {vista} - {nombrePagina}</div>
  ),
}));

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

beforeEach(() => {
  usuarioSimulado = null;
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

const CAPA_LABEL = "Producción StarSeed · capa privada";

describe("EntityLibraryArea - capa Producción StarSeed", () => {
  it("con fetch 200 la entrada aparece PRIMERA y muestra la vista de la capa", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderWithAppearance(<EntityLibraryArea />);

    const entrada = await screen.findByText(CAPA_LABEL);
    const botones = screen.getAllByRole("button");
    expect(botones[0]).toBe(entrada.closest("button"));
    expect(await screen.findByTestId("capa-produccion-view")).toBeInTheDocument();
    expect(screen.queryByTestId("entity-library-panel")).not.toBeInTheDocument();
  });

  it("con 401 la entrada no aparece y se muestra la puerta de sesión", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 401 } as Response);
    renderWithAppearance(<EntityLibraryArea />);

    expect(await screen.findByTestId("puerta-sesion")).toBeInTheDocument();
    expect(screen.queryByText(CAPA_LABEL)).not.toBeInTheDocument();
  });

  it("con 403 y sesión la entrada no aparece y se ve la primera biblioteca normal", async () => {
    usuarioSimulado = { id: "user-123" };
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 403 } as Response);
    renderWithAppearance(<EntityLibraryArea />);

    expect(await screen.findByTestId("entity-library-panel")).toBeInTheDocument();
    expect(screen.queryByText(CAPA_LABEL)).not.toBeInTheDocument();
    expect(screen.queryByTestId("capa-produccion-view")).not.toBeInTheDocument();
  });

  it("el deep link (ruta y archivo) llega a la vista de la capa", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderWithAppearance(<EntityLibraryArea rutaInicial="12 · Proyecto/02 Storyboard" archivoInicial="animatica-v7.mp4" />);

    const vista = await screen.findByTestId("capa-produccion-view");
    expect(vista).toHaveAttribute("data-ruta", "12 · Proyecto/02 Storyboard");
    expect(vista).toHaveAttribute("data-archivo", "animatica-v7.mp4");
  });

  it("pulsar otra biblioteca la deja seleccionada (la capa no se re-selecciona sola)", async () => {
    usuarioSimulado = { id: "user-123" };
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderWithAppearance(<EntityLibraryArea />);

    await screen.findByTestId("capa-produccion-view");
    fireEvent.click(screen.getByText("Mi Pagina").closest("button")!);

    expect(await screen.findByTestId("entity-library-panel")).toBeInTheDocument();
    expect(screen.queryByTestId("capa-produccion-view")).not.toBeInTheDocument();
    // Y se puede volver a la capa.
    fireEvent.click(screen.getByText(CAPA_LABEL).closest("button")!);
    expect(await screen.findByTestId("capa-produccion-view")).toBeInTheDocument();
  });
});

describe("EntityLibraryArea - modo local (200 sin sesión)", () => {
  it("la capa se ve sin puerta de sesión", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderWithAppearance(<EntityLibraryArea />);

    expect(await screen.findByTestId("capa-produccion-view")).toBeInTheDocument();
    expect(screen.queryByTestId("puerta-sesion")).not.toBeInTheDocument();
  });

  it("las demás bibliotecas siguen pidiendo sesión", async () => {
    // Sin sesión las bibliotecas de entidad no llegan del hook real; se simula una elegida a mano.
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
    renderWithAppearance(<EntityLibraryArea />);

    await screen.findByTestId("capa-produccion-view");
    fireEvent.click(screen.getByText("Mi Pagina").closest("button")!);
    expect(await screen.findByTestId("puerta-sesion")).toBeInTheDocument();
  });
});
