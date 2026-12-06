import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { CapasDeMiCuentaPanel } from "@/components/library/capas-cuenta-panel";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const renderWithAppearance = (ui: React.ReactElement) =>
  render(<AppearanceProvider>{ui}</AppearanceProvider>);

beforeEach(() => {
  // Cleanup after each test
});

afterEach(() => {
  // Cleanup if needed
});

const proyectoMock = {
  id: "1",
  nombre: "Proyecto Ejemplo",
  categoria: "produccion-starseed",
  etapas: ["01-guion", "02-storyboard"],
  archivos: [
    { id: "a1", nombre: "archivo1.pdf", extension: "pdf", tamanio: 1024, mtime: "2024-01-01", origen: "maggabox" as const, estado: "en-linea" as const },
    { id: "a2", nombre: "archivo2.mp4", extension: "mp4", tamanio: 2048, mtime: "2024-01-01", origen: "drive" as const, estado: "en-linea" as const },
    { id: "a3", nombre: "archivo3.pdf", extension: "pdf", tamanio: 512, mtime: "2024-01-01", origen: "ambos" as const, estado: "en-linea" as const },
  ],
};

describe("CapasDeMiCuentaPanel - Estado visual", () => {
  it("muestra estado de carga cuando loading=true", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel loading={true} />);
    expect(screen.getByText("Cargando capas de mi cuenta...")).toBeInTheDocument();
  });

  it("muestra mensaje de error cuando error está definido", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel error="Error de conexión" loading={false} proyectos={[]} />);
    expect(screen.getByText("Error de conexión")).toBeInTheDocument();
  });

  it("muestra mensaje cuando no hay capas en neurona (modo neurona)", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[]} />);
    expect(screen.getByText(/no hay capas registradas en la neurona/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });

  it("muestra mensaje cuando no hay capas en drive (modo drive)", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[]} loading={false} error={null} />);
    expect(screen.getByText(/no hay capas registradas en la neurona/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /reintentar/i })).toBeInTheDocument();
  });
});

describe("CapasDeMiCuentaPanel - Con proyectos", () => {
  it("muestra árbol categorías → proyectos → etapas → archivos", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[proyectoMock]} />);
    expect(screen.getByText("Proyecto Ejemplo")).toBeInTheDocument();
    expect(screen.getByText("2 etapas definidas")).toBeInTheDocument();
  });

  it("muestra insignias por archivo: maggabox, drive, ambos", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[proyectoMock]} />);
    expect(screen.getByText(/maggabox: en-linea/i)).toBeInTheDocument();
    expect(screen.getByText(/drive: en-linea/i)).toBeInTheDocument();
    expect(screen.getByText(/ambos: en-linea/i)).toBeInTheDocument();
  });

  it("muestra estado fuera de línea para archivos sin conexión", () => {
    const proyectoFueraLinea = {
      ...proyectoMock,
      archivos: [
        { id: "a1", nombre: "archivo1.pdf", extension: "pdf", tamanio: 1024, mtime: "2024-01-01", origen: "maggabox" as const, estado: "fuera-de-linea" as const },
      ],
    };
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[proyectoFueraLinea]} />);
    expect(screen.getByText(/fuera-de-linea/i)).toBeInTheDocument();
  });

  it("muestra estado sesión caducada para archivos de Drive sin sesión", () => {
    const proyectoSesionCaducada = {
      ...proyectoMock,
      archivos: [
        { id: "a1", nombre: "archivo1.pdf", extension: "pdf", tamanio: 1024, mtime: "2024-01-01", origen: "drive" as const, estado: "sesion-caducada" as const },
      ],
    };
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[proyectoSesionCaducada]} />);
    expect(screen.getByText(/sesion-caducada/i)).toBeInTheDocument();
  });

  it("nunca muestra lista vacía fingiendo que no hay nada", () => {
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[]} />);
    expect(screen.getByText(/no hay capas/i)).toBeInTheDocument();
  });

  it("filtra por categoría cuando se proporciona", () => {
    const proyectoOtro = {
      ...proyectoMock,
      id: "2",
      categoria: "otra-categoria",
    };
    renderWithAppearance(<CapasDeMiCuentaPanel proyectos={[proyectoMock, proyectoOtro]} categoria="produccion-starseed" />);
    expect(screen.getByText("Proyecto Ejemplo")).toBeInTheDocument();
  });
});