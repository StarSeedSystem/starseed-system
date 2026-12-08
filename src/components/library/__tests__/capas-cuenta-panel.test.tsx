import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import type React from "react";
import { CapasCuentaPanel } from "../capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";
import { fetchCapasCuenta, type CapaCuenta } from "@/lib/library/capas-cuenta";

vi.mock("@/lib/library/capas-cuenta", () => ({
  fetchCapasCuenta: vi.fn(),
  agregarCapa: vi.fn(),
  eliminarCapa: vi.fn(),
  actualizarUltimaSinc: vi.fn(),
  obtenerEstadoCapa: vi.fn().mockResolvedValue({ conectado: true, fuente: "maggabox", error: undefined }),
  escalaIdentidad: vi.fn((tipo: "maggabox" | "drive" | "ambas") => {
    if (tipo === "maggabox") return "Maggabox · en línea";
    if (tipo === "drive") return "Drive · sincronizado";
    if (tipo === "ambas") return "Maggabox · Drive · en línea";
    return "sin conexión";
  }),
  obtenerIconoSegunEstado: vi.fn((conectado: boolean, error?: string) => {
    if (error) return "❌";
    if (conectado) return "✅";
    return "⏳";
  }),
}));

const renderWithAppearance = (ui: React.ReactElement) => {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
};

describe("CapasCuentaPanel", () => {
  beforeEach(() => {
    vi.mocked(fetchCapasCuenta).mockResolvedValue([]);
  });

  it("muestra título del panel", () => {
    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    expect(screen.getByText("Capas de mi cuenta")).toBeInTheDocument();
  });

  it("muestra mensaje cuando no hay capas", async () => {
    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    expect(await screen.findByText(/No hay capas registradas/)).toBeInTheDocument();
  });

  it("muestra lista de capas cuando hay capas registradas", async () => {
    const mockCapas: CapaCuenta[] = [
      { id: "capa-1", nombre: "Proyecto Principal", manifiestoUrl: "", tipo: "maggabox", ultimaSinc: "2024-12-08T10:00:00.000Z" },
    ];

    vi.mocked(fetchCapasCuenta).mockResolvedValue(mockCapas);

    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    expect(await screen.findByText("Proyecto Principal")).toBeInTheDocument();
  });

  it("muestra estado conectado para capas en línea", async () => {
    const mockCapas: CapaCuenta[] = [
      { id: "capa-1", nombre: "Capa en Línea", manifiestoUrl: "", tipo: "maggabox", ultimaSinc: "2024-12-08T10:00:00.000Z" },
    ];

    vi.mocked(fetchCapasCuenta).mockResolvedValue(mockCapas);

    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    expect(await screen.findByText("✅")).toBeInTheDocument();
  });

  it("muestra estado con error cuando la capa tiene problemas", async () => {
    const mockCapas: CapaCuenta[] = [
      { id: "capa-1", nombre: "Capa con Error", manifiestoUrl: "", tipo: "drive", ultimaSinc: "2024-12-08T10:00:00.000Z" },
    ];

    vi.mocked(fetchCapasCuenta).mockResolvedValue(mockCapas);

    renderWithAppearance(<CapasCuentaPanel uid="user-123" />);

    await screen.findByText("Capa con Error");
  });
});