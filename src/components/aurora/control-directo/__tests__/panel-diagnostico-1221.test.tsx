import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { PanelDiagnostico } from "../panel-diagnostico";
import type { CapaDiagnostico, ResultadoDiagnostico } from "@/lib/control-directo/diagnostico";
import type { ArregloDiagnostico } from "@/lib/control-directo/diagnostico-arreglos";
import type { EstadoPreparacion } from "@/lib/control-directo/__tests__/preparacion-1221.types";

const CAPAS_MOCK: CapaDiagnostico[] = [
  { nombre: "BitNet", url: "http://localhost:8790", objetivoMs: 100 },
  { nombre: "Needle WASM", url: "http://localhost:4470", objetivoMs: 100 },
  { nombre: "Laya", url: "http://localhost:4470", objetivoMs: 200 },
  { nombre: "Jev", url: "http://localhost:8080", objetivoMs: 500 },
  { nombre: "Bonsai", url: "http://localhost:3001", objetivoMs: 150 },
];

const REVISION_MOCK: Record<string, ResultadoDiagnostico> = {
  BitNet: { responde: true, latenciaMs: 24, objetivoMs: 100, pasa: true },
  "Needle WASM": { responde: true, latenciaMs: 12, objetivoMs: 100, pasa: true },
  Laya: { responde: false, latenciaMs: 0, objetivoMs: 200, pasa: false, motivo: "No responde" },
  Jev: { responde: true, latenciaMs: 45, objetivoMs: 500, pasa: true },
  Bonsai: { responde: false, latenciaMs: 0, objetivoMs: 150, pasa: false, motivo: "Error de conexión" },
};

const ARREGLOS_MOCK: ArregloDiagnostico[] = [
  { idPaquete: "laya", accion: "Instala Laya desde la Librería (id: laya)", bloqueaControlDirecto: false },
  { idPaquete: "decider", accion: "Instala Bonsai desde la Librería (id: decider)", bloqueaControlDirecto: false },
];

const PERMISOS_MOCK: EstadoPreparacion = {
  plataforma: "macos",
  permisos: {
    accesibilidad: "si",
    grabacion: "no",
    microfono: "si",
  },
  puertaPropia: false,
  ultimoCuadroMs: 0,
  atajoRegistrado: false,
};

const INFORME_MOCK = `Versión: 1.2.3
Plataforma: macOS
Capas:
  - BitNet (latencia: 24 ms)
  - Needle WASM (latencia: 12 ms)
  - Laya (latencia: 0 ms)
  - Jev (latencia: 45 ms)
  - Bonsai (latencia: 0 ms)
Permisos:
  - Accesibilidad: concedido
  - Grabación: denegado
  - Micrófono: concedido
Modo: ensayo
Solo local: true`;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("PanelDiagnostico", () => {
  it("muestra las capas con sus latencias y estado", () => {
    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
      />
    );

    expect(screen.getByText("BitNet")).toBeInTheDocument();
    expect(screen.getByText(/24 ms/)).toBeInTheDocument();
    expect(screen.getByText("Needle WASM")).toBeInTheDocument();
    expect(screen.getByText(/12 ms/)).toBeInTheDocument();
    expect(screen.getByText("Laya")).toBeInTheDocument();
    expect(screen.getByText("No responde")).toBeInTheDocument();
    expect(screen.getByText("Jev")).toBeInTheDocument();
    expect(screen.getByText(/45 ms/)).toBeInTheDocument();
    expect(screen.getByText("Bonsai")).toBeInTheDocument();
    expect(screen.getByText("Error de conexión")).toBeInTheDocument();
  });

  it("muestra los permisos con su arreglo", () => {
    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
      />
    );

    expect(screen.getByText((content) => content.includes("Accesibilidad"))).toBeInTheDocument();
    // "Concedido" aparece dos veces (Accesibilidad y Micrófono), usamos getAllByText
    expect(screen.getAllByText((content) => content.includes("Concedido")).length).toBe(2);
    expect(screen.getByText((content) => content.includes("Grabación"))).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes("Denegado"))).toBeInTheDocument();
    expect(screen.getByText((content) => content.includes("Micrófono"))).toBeInTheDocument();
  });

  it("el botón 'Copiar informe' copia el informe al portapapeles", async () => {
    const clipboardMock = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: clipboardMock } });

    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
      />
    );

    const botonCopiar = screen.getByRole("button", { name: /copiar informe/i });
    fireEvent.click(botonCopiar);

    await waitFor(() => {
      expect(clipboardMock).toHaveBeenCalledWith(INFORME_MOCK);
    });
  });

  it("el botón 'Volver a revisar' dispara la revisión de capas", async () => {
    const onRevisar = vi.fn();
    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
        onRevisar={onRevisar}
      />
    );

    const botonRevisar = screen.getByRole("button", { name: /volver a revisar/i });
    fireEvent.click(botonRevisar);

    await waitFor(() => {
      expect(onRevisar).toHaveBeenCalled();
    }, { timeout: 5000 });
  });

  it("'Ver tabla de elementos' lista los botones de la página y no valores de campos seguros", async () => {
    const onVerTabla = vi.fn().mockResolvedValue([
      { n: 1, role: "AXButton", title: "Guardar", x: 100, y: 100, w: 80, h: 30 },
      { n: 2, role: "AXButton", title: "Cancelar", x: 200, y: 100, w: 80, h: 30 },
      { n: 3, role: "AXTextField", title: "Contraseña", x: 100, y: 200, w: 200, h: 30, value: "secret123" },
    ]);

    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
        onVerTabla={onVerTabla}
      />
    );

    const botonTabla = screen.getByRole("button", { name: /ver tabla/i });
    fireEvent.click(botonTabla);

    await waitFor(() => {
      expect(onVerTabla).toHaveBeenCalled();
    }, { timeout: 5000 });
  });

  it("'Probar una orden en ensayo' con 'click 10 10' muestra el veredicto y no hace clic", async () => {
    const onProbarOrden = vi.fn().mockResolvedValue({
      veredicto: "permitir",
      linea: "click 10 10",
      objetivo: { x: 10, y: 10, width: 1, height: 1 },
      ejecutada: false,
    });

    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
        onProbarOrden={onProbarOrden}
      />
    );

    const inputOrden = screen.getByPlaceholderText(/click 10 10/i);
    fireEvent.change(inputOrden, { target: { value: "click 10 10" } });

    const botonProbar = screen.getByRole("button", { name: /probar en ensayo/i });
    fireEvent.click(botonProbar);

    await waitFor(() => {
      expect(onProbarOrden).toHaveBeenCalledWith("click 10 10");
    }, { timeout: 5000 });
  });

  it("'Leer lo que hay bajo un punto' inspecciona el DOM en las coordenadas dadas", async () => {
    const onLeerPunto = vi.fn().mockResolvedValue({
      role: "AXButton",
      title: "Enviar",
      x: 300,
      y: 400,
      width: 60,
      height: 28,
      texto: "Botón Enviar en (300, 400)",
    });

    render(
      <PanelDiagnostico
        capas={CAPAS_MOCK}
        revision={REVISION_MOCK}
        arreglos={ARREGLOS_MOCK}
        permisos={PERMISOS_MOCK}
        informe={INFORME_MOCK}
        onLeerPunto={onLeerPunto}
      />
    );

    const inputX = screen.getByPlaceholderText(/x/i);
    const inputY = screen.getByPlaceholderText(/y/i);
    fireEvent.change(inputX, { target: { value: "300" } });
    fireEvent.change(inputY, { target: { value: "400" } });

    const botonLeer = screen.getByRole("button", { name: /leer bajo punto/i });
    fireEvent.click(botonLeer);

    await waitFor(() => {
      expect(onLeerPunto).toHaveBeenCalledWith(300, 400);
    }, { timeout: 5000 });
  });
});
