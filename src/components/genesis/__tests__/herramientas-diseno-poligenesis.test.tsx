import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import * as React from "react";

vi.mock("@/components/ui/button", () => ({
  Button: (p: { onClick?: () => void; disabled?: boolean; children?: React.ReactNode; variant?: string; size?: string; className?: string }) => (
    <button type="button" disabled={p.disabled} onClick={p.onClick} className={p.className}>{p.children}</button>
  ),
}));

import { HerramientasDisenoPoliGenesis } from "@/components/genesis/herramientas-diseno-poligenesis";
import { herramientasParaSuperficie } from "@/lib/library/puente-herramientas-creativas";

vi.mock("@/lib/library/puente-herramientas-creativas");

describe("HerramientasDisenoPoliGenesis", () => {
  afterEach(() => {
    vi.resetAllMocks();
    cleanup();
  });

  it("renderiza las herramientas disponibles para poligenesis", async () => {
    const herramientasMock = [
      { id: "penpot", nombre: "Penpot", formatos: ["vector", "pizarra"], superficies: ["poligenesis"] },
      { id: "excalidraw", nombre: "Excalidraw", formatos: ["pizarra"], superficies: ["poligenesis"] },
      { id: "tldraw", nombre: "tldraw", formatos: ["pizarra"], superficies: ["poligenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<HerramientasDisenoPoliGenesis />);

    await waitFor(() => {
      expect(screen.getByText(/Penpot/i)).toBeInTheDocument();
      expect(screen.getByText(/Excalidraw/i)).toBeInTheDocument();
      expect(screen.getByText(/tldraw/i)).toBeInTheDocument();
    });
  });

  it("muestra los formatos soportados por cada herramienta", async () => {
    const herramientasMock = [
      { id: "penpot", nombre: "Penpot", formatos: ["vector", "pizarra"], superficies: ["poligenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<HerramientasDisenoPoliGenesis />);

    await waitFor(() => {
      expect(screen.getByText(/vector/i)).toBeInTheDocument();
      expect(screen.getByText(/pizarra/i)).toBeInTheDocument();
    });
  });

  it("renderiza estado vacío cuando no hay herramientas", async () => {
    vi.mocked(herramientasParaSuperficie).mockReturnValue([]);

    render(<HerramientasDisenoPoliGenesis />);

    await waitFor(() => {
      expect(screen.getByText(/no hay kits de diseño disponibles/i)).toBeInTheDocument();
    });
  });

  it("aplica cursor-pointer a los elementos interactivos", async () => {
    const herramientasMock = [
      { id: "penpot", nombre: "Penpot", formatos: ["vector", "pizarra"], superficies: ["poligenesis"] },
    ];
    vi.mocked(herramientasParaSuperficie).mockReturnValue(herramientasMock as any);

    render(<HerramientasDisenoPoliGenesis />);

    const penpotCard = await screen.findByText(/Penpot/i);
    expect(penpotCard.closest("[class*='cursor-pointer']")).toBeInTheDocument();
  });
});
