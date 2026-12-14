import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { EntityLibraryArea } from "@/app/(app)/library/page";
import "@testing-library/jest-dom/vitest";

const MOCK_DESTINATIONS = [
  { ref: { kind: "user", id: "user-123" }, label: "Mi biblioteca" },
  { ref: { kind: "page", id: "page-456" }, label: "Mi Pagina", hint: "Dueno/a" },
  { ref: { kind: "group", id: "group-789" }, label: "Mi Grupo", hint: "Miembro" },
];

vi.mock("@/utils/supabase/client", () => ({
  createClient: () => ({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null }),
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
  CapaProduccionView: () => <div data-testid="capa-produccion-view">CapaProduccionView</div>,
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
<<<<<<< HEAD
=======
  vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

<<<<<<< HEAD
const CAPA_LABEL = "Producción StarSeed · capa privada";

describe("EntityLibraryArea - Capa Produccion StarSeed", () => {
  it("muestra la capa de producción PRIMERA cuando fetch devuelve 200", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
=======
describe("EntityLibraryArea - Capa Produccion StarSeed", () => {
  it("muestra 'Produccion StarSeed - capa privada' PRIMERA cuando fetch devuelve 200", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.getByText(CAPA_LABEL)).toBeInTheDocument();
    }, { timeout: 10000 });

    const buttons = screen.getAllByRole("button");
    expect(buttons.length).toBeGreaterThan(0);

    const firstButton = screen.getByText(CAPA_LABEL).closest("button");
    expect(firstButton).toBeInTheDocument();
  });

  it("NO muestra la capa y muestra PuertaSesion cuando fetch devuelve 401 (sin sesión)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 401 } as Response);
=======
      expect(screen.getByText("Produccion StarSeed - capa privada")).toBeInTheDocument();
    }, { timeout: 10000 });

    const buttons = screen.getAllByRole("button", { name: /biblioteca de/i });
    expect(buttons.length).toBeGreaterThan(0);

    const firstButton = screen.getByText("Produccion StarSeed - capa privada").closest("button");
    expect(firstButton).toBeInTheDocument();
  });

  it("NO muestra la capa cuando fetch devuelve 401", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 401 } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.queryByText(CAPA_LABEL)).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByTestId("puerta-sesion")).toBeInTheDocument();
  });

  it("NO muestra la capa y muestra PuertaSesion cuando fetch devuelve 403 (sin sesión)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 403 } as Response);
=======
      expect(screen.queryByText("Produccion StarSeed - capa privada")).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByText("Mi biblioteca")).toBeInTheDocument();
  });

  it("NO muestra la capa cuando fetch devuelve 403", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 403 } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.queryByText(CAPA_LABEL)).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByTestId("puerta-sesion")).toBeInTheDocument();
  });

  it("selecciona la capa por defecto cuando esta disponible", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
=======
      expect(screen.queryByText("Produccion StarSeed - capa privada")).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByText("Mi biblioteca")).toBeInTheDocument();
  });

  it("selecciona la capa por defecto cuando esta disponible", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.getByText(CAPA_LABEL)).toBeInTheDocument();
    }, { timeout: 10000 });

    await waitFor(() => {
      const button = screen.getByText(CAPA_LABEL).closest("button");
      expect(button).toHaveClass("border-primary/50");
      expect(button).toHaveClass("bg-primary/15");
      expect(button).toHaveClass("text-primary");
    }, { timeout: 10000 });
=======
      expect(screen.getByText("Produccion StarSeed - capa privada")).toBeInTheDocument();
    }, { timeout: 10000 });

    const button = screen.getByText("Produccion StarSeed - capa privada").closest("button");
    expect(button).toHaveAttribute("data-active", "true");
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
  });
});

describe("EntityLibraryArea - Modo local (200 sin sesion)", () => {
  it("muestra la capa sin PuertaSesion cuando fetch 200 y no hay sesion", async () => {
<<<<<<< HEAD
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
=======
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.getByText(CAPA_LABEL)).toBeInTheDocument();
=======
      expect(screen.getByText("Produccion StarSeed - capa privada")).toBeInTheDocument();
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
    }, { timeout: 10000 });

    expect(screen.queryByText("Inicia sesion para ver tu Biblioteca")).not.toBeInTheDocument();
    expect(screen.queryByTestId("puerta-sesion")).not.toBeInTheDocument();
  });

  it("otras bibliotecas siguen pidiendo sesion cuando capa no disponible", async () => {
<<<<<<< HEAD
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: false, status: 401 } as Response);
=======
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 401 } as Response);
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
      expect(screen.getByTestId("puerta-sesion")).toBeInTheDocument();
    }, { timeout: 10000 });
  });
});
<<<<<<< HEAD

describe("EntityLibraryArea - Selección de otra biblioteca con capa disponible", () => {
  it("permite elegir otra biblioteca cuando la capa está disponible (fetch 200)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
      expect(screen.getByText(CAPA_LABEL)).toBeInTheDocument();
    }, { timeout: 10000 });

    // La capa de producción está seleccionada por defecto
    await waitFor(() => {
      const capaButton = screen.getByText(CAPA_LABEL).closest("button");
      expect(capaButton).toHaveClass("border-primary/50");
      expect(capaButton).toHaveClass("bg-primary/15");
      expect(capaButton).toHaveClass("text-primary");
    }, { timeout: 10000 });

    // Hacer clic en "Mi biblioteca" (segunda opción)
    const miBibliotecaButton = screen.getByText("Mi biblioteca").closest("button");
    expect(miBibliotecaButton).toBeInTheDocument();
    miBibliotecaButton?.click();

    // Verificar que "Mi biblioteca" queda seleccionada y la capa ya no lo está
    await waitFor(() => {
      const miBibActive = screen.getByText("Mi biblioteca").closest("button");
      expect(miBibActive).toHaveClass("border-primary/50");
      expect(miBibActive).toHaveClass("bg-primary/15");
      expect(miBibActive).toHaveClass("text-primary");
    }, { timeout: 10000 });

    await waitFor(() => {
      const capaButton = screen.getByText(CAPA_LABEL).closest("button");
      expect(capaButton).not.toHaveClass("border-primary/50");
      expect(capaButton).not.toHaveClass("bg-primary/15");
      expect(capaButton).not.toHaveClass("text-primary");
    }, { timeout: 10000 });
  });
});
=======
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
