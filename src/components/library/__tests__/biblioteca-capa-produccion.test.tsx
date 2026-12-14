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

<<<<<<< HEAD
const CAPA_LABEL = "Producción StarSeed · capa privada";

=======
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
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
  vi.spyOn(global, "fetch").mockResolvedValue({ ok: true } as Response);
});

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe("EntityLibraryArea - Capa Produccion StarSeed", () => {
<<<<<<< HEAD
  it("muestra la capa de producción PRIMERA cuando fetch devuelve 200", async () => {
=======
  it("muestra 'Produccion StarSeed - capa privada' PRIMERA cuando fetch devuelve 200", async () => {
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.getByText(CAPA_LABEL)).toBeInTheDocument();
    }, { timeout: 10000 });

    const label = screen.getByText(/biblioteca de/i);
    expect(label).toBeInTheDocument();

    const firstButton = screen.getByText(CAPA_LABEL).closest("button");
    expect(firstButton).toBeInTheDocument();
  });

  it("NO muestra la capa y muestra PuertaSesion cuando fetch devuelve 401 (sin sesión)", async () => {
=======
      expect(screen.getByText("Produccion StarSeed - capa privada")).toBeInTheDocument();
    }, { timeout: 10000 });

    const buttons = screen.getAllByRole("button", { name: /biblioteca de/i });
    expect(buttons.length).toBeGreaterThan(0);

    const firstButton = screen.getByText("Produccion StarSeed - capa privada").closest("button");
    expect(firstButton).toBeInTheDocument();
  });

  it("NO muestra la capa cuando fetch devuelve 401", async () => {
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 401 } as Response);

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.queryByText(CAPA_LABEL)).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByTestId("puerta-sesion")).toBeInTheDocument();
  });

  it("NO muestra la capa y muestra PuertaSesion cuando fetch devuelve 403 (sin sesión)", async () => {
=======
      expect(screen.queryByText("Produccion StarSeed - capa privada")).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByText("Mi biblioteca")).toBeInTheDocument();
  });

  it("NO muestra la capa cuando fetch devuelve 403", async () => {
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 403 } as Response);

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
<<<<<<< HEAD
      expect(screen.queryByText(CAPA_LABEL)).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByTestId("puerta-sesion")).toBeInTheDocument();
=======
      expect(screen.queryByText("Produccion StarSeed - capa privada")).not.toBeInTheDocument();
    }, { timeout: 10000 });

    expect(screen.getByText("Mi biblioteca")).toBeInTheDocument();
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
  });

  it("selecciona la capa por defecto cuando esta disponible", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);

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
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);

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
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: false, status: 401 } as Response);

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
      expect(screen.getByTestId("puerta-sesion")).toBeInTheDocument();
    }, { timeout: 10000 });
  });
<<<<<<< HEAD

  it("pulsar otra biblioteca la deja seleccionada (no vuelve a la capa)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce({ ok: true } as Response);

    renderWithAppearance(<EntityLibraryArea />);

    await waitFor(() => {
      expect(screen.getByText(CAPA_LABEL)).toBeInTheDocument();
    }, { timeout: 10000 });

    await waitFor(() => {
      const capaButton = screen.getByText(CAPA_LABEL).closest("button");
      expect(capaButton).toHaveClass("border-primary/50");
    }, { timeout: 10000 });

    // Click en "Mi biblioteca"
    const miBibliotecaButton = screen.getByText("Mi biblioteca").closest("button");
    expect(miBibliotecaButton).toBeInTheDocument();
    miBibliotecaButton!.click();

    // Verificar que "Mi biblioteca" queda seleccionada y NO vuelve a la capa
    await waitFor(() => {
      expect(miBibliotecaButton).toHaveClass("border-primary/50");
    }, { timeout: 10000 });

    const capaButton = screen.getByText(CAPA_LABEL).closest("button");
    expect(capaButton).not.toHaveClass("border-primary/50");
  });
});
=======
});
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))
