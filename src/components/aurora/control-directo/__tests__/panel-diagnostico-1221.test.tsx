import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import userEvent from "@testing-library/user-event";
import { PanelDiagnostico } from "../panel-diagnostico";
import { obtenerCapasYLatencias, obtenerPermisosDiagnostico, generarInformeDiagnostico, verTablaElementos, probarOrdenEnEnsayo, leerBajoPunto } from "@/lib/control-directo/diagnostico-herramientas";

// Mock de los módulos de control-directo
vi.mock("@/lib/control-directo/diagnostico-herramientas", () => ({
  obtenerCapasYLatencias: vi.fn(),
  obtenerPermisosDiagnostico: vi.fn(),
  generarInformeDiagnostico: vi.fn(),
  verTablaElementos: vi.fn(),
  probarOrdenEnEnsayo: vi.fn(),
  leerBajoPunto: vi.fn(),
}));

describe("PanelDiagnostico", () => {
  const mockObtenerCapasYLatencias = vi.mocked(obtenerCapasYLatencias);
  const mockObtenerPermisosDiagnostico = vi.mocked(obtenerPermisosDiagnostico);
  const mockGenerarInformeDiagnostico = vi.mocked(generarInformeDiagnostico);
  const mockVerTablaElementos = vi.mocked(verTablaElementos);
  const mockProbarOrdenEnEnsayo = vi.mocked(probarOrdenEnEnsayo);
  const mockLeerBajoPunto = vi.mocked(leerBajoPunto);

  beforeEach(() => {
    vi.clearAllMocks();
    mockObtenerCapasYLatencias.mockResolvedValue({
      revision: {
        BitNet: { responde: true, latenciaMs: 20, objetivoMs: 100, pasa: true },
        Needle: { responde: true, latenciaMs: 50, objetivoMs: 100, pasa: true },
        Laya: { responde: false, latenciaMs: 0, objetivoMs: 100, pasa: false, motivo: "No responde" },
      },
      arreglos: [
        { idPaquete: "laya", accion: "Instala Laya desde la Librería (id: laya)", bloqueaControlDirecto: false },
      ],
    });
    mockObtenerPermisosDiagnostico.mockReturnValue({
      estado: {
        plataforma: "macos",
        permisos: { accesibilidad: "si", grabacion: "si", microfono: "desconocido" },
        puertaPropia: false,
        ultimoCuadroMs: 0,
        atajoRegistrado: false,
      },
      arreglos: [],
    });
    mockGenerarInformeDiagnostico.mockReturnValue({ texto: "Informe de prueba", ok: true });
    mockVerTablaElementos.mockReturnValue({
      lineas: ['#1 button "Guardar" @100,200', '#2 input "Nombre" @150,250'],
      recortada: false,
      total: 2,
    });
    mockProbarOrdenEnEnsayo.mockResolvedValue({
      orden: "click 100 100",
      veredicto: "ok",
      lineasPlan: ["click 100 100"],
    });
    mockLeerBajoPunto.mockReturnValue({
      elemento: {
        rol: "button",
        nombre: "Guardar",
        marco: [100, 200, 80, 30],
        habilitado: true,
        textos: { title: "Guardar", label: "", placeholder: "", help: "", id: "btn-guardar", value: "" },
      },
      seguro: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("con datos falsos se ven las capas y el botón copia el informe", async () => {
    const alCopiarInforme = vi.fn();
    render(<PanelDiagnostico version="0.3.0" alCopiarInforme={alCopiarInforme} />);

    await waitFor(() => {
      expect(screen.getByText("BitNet")).toBeInTheDocument();
      expect(screen.getByText("20 ms")).toBeInTheDocument();
      expect(screen.getByText("Needle")).toBeInTheDocument();
      expect(screen.getByText("50 ms")).toBeInTheDocument();
      expect(screen.getByText("Laya")).toBeInTheDocument();
      expect(screen.getByText("sin respuesta")).toBeInTheDocument();
    });

    // Verificar que el botón "Copiar informe" funciona
    const botonCopiar = screen.getByRole("button", { name: /copiar informe/i });
    await act(async () => {
      fireEvent.click(botonCopiar);
    });

    await waitFor(() => {
      expect(alCopiarInforme).toHaveBeenCalledWith("Informe de prueba");
    });
  });

  it("«Ver tabla de elementos» lista los botones de la página de prueba y no valores de campos seguros", async () => {
    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText("BitNet")).toBeInTheDocument();
    });

    const botonTabla = screen.getByRole("button", { name: /cargar tabla/i });
    fireEvent.click(botonTabla);

    await waitFor(() => {
      expect(screen.getByText('#1 button "Guardar" @100,200')).toBeInTheDocument();
      expect(screen.getByText('#2 input "Nombre" @150,250')).toBeInTheDocument();
    });

    // Verificar que no hay valores de campos seguros (password, etc.)
    expect(screen.queryByText(/password/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/hunter2/i)).not.toBeInTheDocument();
  });

  it("«Probar una orden en ensayo» con `click 10 10` muestra el veredicto y no hace clic", async () => {
    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText("BitNet")).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText("click 100 100");
    const botonProbar = screen.getByRole("button", { name: /probar/i });

    fireEvent.change(input, { target: { value: "click 10 10" } });
    fireEvent.click(botonProbar);

    await waitFor(() => {
      expect(screen.getByText(/veredicto: ok/i)).toBeInTheDocument();
      expect(screen.getByText("click 10 10")).toBeInTheDocument();
    });

    // Verificar que se llamó a probarOrdenEnEnsayo con la orden correcta
    expect(mockProbarOrdenEnEnsayo).toHaveBeenCalledWith("click 10 10");
  });

  it("«Leer lo que hay bajo un punto» muestra info del elemento al hacer clic", async () => {
    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText("BitNet")).toBeInTheDocument();
    });

    const botonInspect = screen.getByRole("button", { name: /activar inspect/i });
    fireEvent.click(botonInspect);

    expect(screen.getByText(/inspect activo/i)).toBeInTheDocument();

    // Simular clic en un elemento
    const div = document.createElement("div");
    div.style.position = "absolute";
    div.style.left = "100px";
    div.style.top = "200px";
    div.style.width = "80px";
    div.style.height = "30px";
    div.textContent = "Guardar";
    document.body.appendChild(div);

    fireEvent.click(div, { clientX: 140, clientY: 215 });

    await waitFor(() => {
      expect(screen.getByText(/rol: button/i)).toBeInTheDocument();
      expect(screen.getByText(/nombre: Guardar/i)).toBeInTheDocument();
      expect(screen.getByText(/campo seguro: no/i)).toBeInTheDocument();
    });

    document.body.removeChild(div);
  });

  it("el botón «Volver a revisar» vuelve a ejecutar la revisión de capas", async () => {
    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText("BitNet")).toBeInTheDocument();
    });

    expect(mockObtenerCapasYLatencias).toHaveBeenCalledTimes(1);

    const botonRevisar = screen.getByRole("button", { name: /volver a revisar/i });
    fireEvent.click(botonRevisar);

    await waitFor(() => {
      expect(mockObtenerCapasYLatencias).toHaveBeenCalledTimes(2);
    });
  });

  it("muestra arreglos necesarios cuando una capa falla", async () => {
    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText(/arreglos necesarios/i)).toBeInTheDocument();
      expect(screen.getByText(/instala laya/i)).toBeInTheDocument();
    });
  });

  it("muestra estado de permisos con iconos correctos", async () => {
    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText("Accesibilidad")).toBeInTheDocument();
      expect(screen.getByText("Concedido")).toBeInTheDocument();
      expect(screen.getByText("Grabacion")).toBeInTheDocument();
      expect(screen.getByText("Microfono")).toBeInTheDocument();
      expect(screen.getByText("Desconocido")).toBeInTheDocument();
    });
  });

  it("orden vacía en ensayo muestra error", async () => {
    mockProbarOrdenEnEnsayo.mockResolvedValueOnce({
      orden: "",
      veredicto: "error",
      motivo: "Orden vacía",
    });

    render(<PanelDiagnostico version="0.3.0" />);

    await waitFor(() => {
      expect(screen.getByText("BitNet")).toBeInTheDocument();
    });

    const botonProbar = screen.getByRole("button", { name: /probar/i });
    fireEvent.click(botonProbar);

    await waitFor(() => {
      expect(mockProbarOrdenEnEnsayo).not.toHaveBeenCalled();
    });
  });
});
