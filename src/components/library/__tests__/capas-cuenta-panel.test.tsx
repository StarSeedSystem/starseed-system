import "@testing-library/jest-dom/vitest";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { CapasCuentaPanel } from "../capas-cuenta-panel";
import * as capasCuenta from "@/lib/library/capas-cuenta";
import * as bibliotecas from "@/lib/library/entity-library";
import * as profiles from "@/lib/profiles/profiles";
import { Brain } from "lucide-react";

vi.mock("@/lib/library/capas-cuenta", () => ({
  useCapasCuenta: vi.fn(),
  CapaIdentidad: vi.fn(() => <div data-testid="capa-item">Capa</div>),
}));

vi.mock("@/lib/library/entity-library", () => ({
  useMyLibraryDestinations: vi.fn(() => ({ destinations: [], loading: false })),
  libraryRef: vi.fn((kind: string, id: string) => ({ ref: { kind, id } })),
}));

vi.mock("@/lib/profiles/profiles", () => ({
  useActiveProfile: vi.fn(() => ({ profile: null, profiles: [], loading: false })),
}));

vi.mock("@/utils/supabase/client", () => ({
  createClient: vi.fn(() => ({
    auth: { getUser: vi.fn(() => Promise.resolve({ data: { user: { id: "user-123" } } })) },
  })),
}));

vi.mock("@/lib/sync/entity-state", () => ({
  currentUserRef: vi.fn(() => Promise.resolve({ kind: "user", id: "user-123" })),
  getEntityState: vi.fn(),
  setEntityState: vi.fn(),
  subscribeEntityState: vi.fn(),
}));

describe("CapasCuentaPanel", () => {
  const mockUserRef = { ref: { kind: "user" as const, id: "user-123" } };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(bibliotecas.useMyLibraryDestinations).mockReturnValue({
      destinations: [],
      loading: false,
    });
    vi.mocked(bibliotecas.libraryRef).mockReturnValue(mockUserRef);
    vi.mocked(profiles.useActiveProfile).mockReturnValue({
      profile: { id: "profile-1", name: "Perfil 1", isDefault: true } as any,
      profiles: [],
      loading: false,
    });
  });

  it("muestra mensaje cuando no hay capas registradas", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [],
      loading: false,
      error: null,
      nodeOnline: true,
    });

    render(<CapasCuentaPanel />);

    expect(screen.getByText(/tu cuenta aún no tiene capas sincronizadas/i)).toBeInTheDocument();
  });

  it("muestra mensaje cuando el nodo está fuera de línea", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [],
      loading: false,
      error: null,
      nodeOnline: false,
    });

    render(<CapasCuentaPanel />);

    expect(screen.getByText(/sin nodo en línea/i)).toBeInTheDocument();
  });

  it("muestra capas con sus insignias correctas", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [
        {
          id: "capa-1",
          nombre: "Producción StarSeed",
          nodo: "maggabox",
          nodoOnline: true,
          origen: "maggabox",
          ruta: "capas_privadas/maggasukha/produccion-starseed",
          canales: ["Producción audiovisual"],
          driveFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
          estado: "online",
        },
        {
          id: "capa-2",
          nombre: "Identidad del proyecto",
          nodo: "maggabox",
          nodoOnline: true,
          origen: "drive",
          ruta: "identidad",
          canales: [],
          driveFolderId: "1ABC123",
          estado: "online",
        },
      ],
      loading: false,
      error: null,
      nodeOnline: true,
    });

    render(<CapasCuentaPanel />);

    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
    expect(screen.getByText("Identidad del proyecto")).toBeInTheDocument();
  });

  it("muestra la insignia de Maggabox cuando está online", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [
        {
          id: "capa-1",
          nombre: "Producción StarSeed",
          nodo: "maggabox",
          nodoOnline: true,
          origen: "maggabox",
          ruta: "produccion",
          canales: [],
          driveFolderId: "123",
          estado: "online",
        },
      ],
      loading: false,
      error: null,
      nodeOnline: true,
    });

    render(<CapasCuentaPanel />);

    const maggaboxBadges = screen.getAllByText("Maggabox");
    expect(maggaboxBadges.length).toBeGreaterThan(0);
  });

  it("muestra la insignia de Drive cuando está disponible", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [
        {
          id: "capa-1",
          nombre: "Producción StarSeed",
          nodo: "maggabox",
          nodoOnline: true,
          origen: "drive",
          ruta: "produccion",
          canales: ["audio"],
          driveFolderId: "123",
          estado: "online",
        },
      ],
      loading: false,
      error: null,
      nodeOnline: true,
    });

    render(<CapasCuentaPanel />);

    expect(screen.getByText("Drive")).toBeInTheDocument();
  });

  it("muestra mensaje de error cuando hay falla", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [],
      loading: false,
      error: "Error al cargar las capas",
      nodeOnline: false,
    });

    render(<CapasCuentaPanel />);

    const errorElements = screen.getAllByText("Error al cargar las capas");
    expect(errorElements.length).toBeGreaterThan(0);
    expect(errorElements[0]).toBeInTheDocument();
  });

  it("muestra estado de carga", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [],
      loading: true,
      error: null,
      nodeOnline: false,
    });

    render(<CapasCuentaPanel />);

    expect(screen.getByText(/cargando/i)).toBeInTheDocument();
  });

  it("muestra los canales de MetaGenesis", async () => {
    vi.mocked(capasCuenta.useCapasCuenta).mockReturnValue({
      capas: [
        {
          id: "capa-1",
          nombre: "Producción StarSeed",
          nodo: "maggabox",
          nodoOnline: true,
          origen: "maggabox",
          ruta: "produccion",
          canales: ["Producción audiovisual · diseño"],
          driveFolderId: "123",
          estado: "online",
        },
      ],
      loading: false,
      error: null,
      nodeOnline: true,
    });

    render(<CapasCuentaPanel />);

    expect(screen.getByText(/Producción audiovisual · diseño/)).toBeInTheDocument();
  });
});