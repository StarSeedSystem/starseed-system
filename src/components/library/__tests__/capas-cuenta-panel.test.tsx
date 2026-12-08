import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { CapasCuentaPanel } from "@/components/library/capas-cuenta-panel";
import type { CapaCuenta } from "@/lib/library/capas-cuenta";

/*
 * Contrato asumido de la Parte 1 (según architecture/biblioteca-capas-cuenta-1201.md §3 BIB1201B):
 *  - `CapasCuentaPanel({ capa }: { capa: CapaCuenta })` renderiza el árbol
 *    categorías → proyectos → etapas → archivos del manifiesto.json de la capa.
 *  - Insignias por archivo: "Maggabox" | "Drive" | "en ambos" | "difiere" | "fuera de línea".
 *  - Nunca finge lista vacía: si el nodo está fuera de línea o la sesión de Drive caducó,
 *    dice qué falta.
 *  - `CapaCuenta` proviene de src/lib/library/capas-cuenta.ts (Parte 1).
 */

const renderPanel = (ui: React.ReactElement) => render(<AppearanceProvider>{ui}</AppearanceProvider>);

const CAPA: CapaCuenta = {
  id: "produccion-starseed",
  nombre: "Producción StarSeed",
  maggabox_ruta: "capas_privadas/maggasukha/produccion-starseed",
  drive_ruta: "Pláticas y videos/Producción StarSeed",
  estado: "activa",
  drive_id_raiz: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
  canal_metagenesis: "Producción audiovisual · diseño",
  actualizado: "2026-12-01T00:00:00Z",
};

const MANIFIESTO = {
  version: 1,
  capa_id: "produccion-starseed",
  capa_nombre: "Producción StarSeed",
  actualizado: "2026-12-01T00:00:00Z",
  entradas: [
    {
      nombre: "escena-1.md",
      ruta_relativa: "proyecto-alfa/01-guion/escena-1.md",
      drive_id: "d1",
      sha256: "aaa",
      size_bytes: 120,
      mtime: "2026-11-01T00:00:00Z",
      origen: "ambos",
      tipo: "archivo",
    },
    {
      nombre: "plan.md",
      ruta_relativa: "proyecto-alfa/02-storyboard/plan.md",
      drive_id: null,
      sha256: "bbb",
      size_bytes: 80,
      mtime: "2026-11-02T00:00:00Z",
      origen: "miggabox",
      tipo: "archivo",
    },
    {
      nombre: "guion.md",
      ruta_relativa: "proyecto-beta/01-guion/guion.md",
      drive_id: "d2",
      sha256: "ccc",
      size_bytes: 200,
      mtime: "2026-11-03T00:00:00Z",
      origen: "drive",
      tipo: "archivo",
    },
    {
      nombre: "conflicto.md",
      ruta_relativa: "proyecto-gamma/01-guion/conflicto.md",
      drive_id: "d3",
      sha256: "ddd",
      size_bytes: 50,
      mtime: "2026-11-04T00:00:00Z",
      origen: "difiere",
      tipo: "archivo",
      variacion: 1,
    },
    {
      nombre: "ausente.md",
      ruta_relativa: "proyecto-delta/01-guion/ausente.md",
      drive_id: null,
      sha256: "",
      size_bytes: 0,
      mtime: "2026-11-01T00:00:00Z",
      origen: "ausente",
      tipo: "archivo",
      ausente_desde: "2026-11-05T00:00:00Z",
    },
  ],
};

function manifiestoOk() {
  return Promise.resolve(
    { ok: true, status: 200, json: async () => MANIFIESTO } as unknown as Response,
  );
}

function fallaRed() {
  return Promise.reject(new Error("no hay conexión")) as unknown as Promise<Response>;
}

afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

describe("CapasCuentaPanel", () => {
  it("renderiza el encabezado y la capa semilla Producción StarSeed", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: RequestInfo | URL) => {
      const s = String(input);
      return s.includes("manifiesto.json") ? manifiestoOk() : fallaRed();
    });
    renderPanel(<CapasCuentaPanel capa={CAPA} />);
    await waitFor(() => expect(screen.getByText(/capas de mi cuenta/i)).toBeInTheDocument());
    expect(screen.getByText("Producción StarSeed")).toBeInTheDocument();
  });

  it("muestra el árbol de archivos con las cinco insignias de origen", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: RequestInfo | URL) => {
      const s = String(input);
      return s.includes("manifiesto.json") ? manifiestoOk() : fallaRed();
    });
    renderPanel(<CapasCuentaPanel capa={CAPA} />);
    await waitFor(() => expect(screen.getByText("en ambos")).toBeInTheDocument());
    expect(screen.getByText("Maggabox")).toBeInTheDocument();
    expect(screen.getByText("Drive")).toBeInTheDocument();
    expect(screen.getByText("difiere")).toBeInTheDocument();
    expect(screen.getByText(/fuera de línea/)).toBeInTheDocument();
  });

  it("abre un archivo: enlace de Doc de Drive cuando tiene drive_id", async () => {
    vi.spyOn(global, "fetch").mockImplementation((input: RequestInfo | URL) => {
      const s = String(input);
      return s.includes("manifiesto.json") ? manifiestoOk() : fallaRed();
    });
    renderPanel(<CapasCuentaPanel capa={CAPA} />);
    await waitFor(() => expect(screen.getByText("en ambos")).toBeInTheDocument());
    const enlace = screen.getByRole("link", { name: /escena-1/i });
    expect(enlace).toHaveAttribute("href", expect.stringContaining("drive.google.com"));
  });

  it("no finge lista vacía: sin manifiesto dice qué falta (nodo fuera de línea / sesión caducada)", async () => {
    vi.spyOn(global, "fetch").mockRejectedValue(new Error("no hay conexión"));
    renderPanel(<CapasCuentaPanel capa={CAPA} />);
    await waitFor(() =>
      expect(screen.getByText(/fuera de línea|sesión caducada|no se pudo leer/i)).toBeInTheDocument(),
    );
  });
});
