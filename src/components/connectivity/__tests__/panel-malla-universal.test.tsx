import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PanelMallaUniversal } from "../panel-malla-universal";

vi.mock("@/lib/malla/conectores/protocolos-universales", async () => {
  const actual = await vi.importActual<typeof import("@/lib/malla/conectores/protocolos-universales")>("@/lib/malla/conectores/protocolos-universales");
  return {
    ...actual,
    leerConfigUniversal: vi.fn(() => actual.configUniversalPorDefecto()),
    guardarConfigUniversal: vi.fn((cfg) => cfg),
    EVENTO_PROTOCOLOS_UNIVERSALES: "starseed:malla-protocolos-cambio",
  };
});

vi.mock("@/lib/malla/reticulum/servicio", () => ({
  iniciarServicioReticulum: vi.fn(() => ({
    aplicar: vi.fn(),
    apagar: vi.fn().mockResolvedValue(undefined),
    conector: () => ({
      id: "reticulum",
      direccion: () => "abcdef1234567890abcdef1234567890",
      medios: () => [
        { url: "wss://nodo1.ejemplo.com", conectado: true, fallos: 0 },
        { url: "wss://nodo2.ejemplo.com", conectado: false, fallos: 1, apagadoPor: null },
        { url: "wss://nodo3.ejemplo.com", conectado: false, fallos: 3, apagadoPor: "falló 3 veces seguidas (timeout)" },
      ],
    }),
    fallo: () => null,
  })),
  CLAVE_AJUSTES_RETICULUM: "starseed.malla.reticulum.ajustes.v1",
}));

vi.mock("@/lib/malla/reticulum/vinculos", () => ({
  textoQrReticulum: vi.fn((dir) => `starseed-rns:1:${dir}`),
}));

vi.mock("@/lib/malla/reticulum/ajustes", () => ({
  leerAjustesReticulum: vi.fn(() => ({ encendida: true, nodos: ["wss://nodo1.ejemplo.com", "wss://nodo2.ejemplo.com", "wss://nodo3.ejemplo.com"] })),
  guardarAjustesReticulum: vi.fn((a) => a),
  CLAVE_AJUSTES_RETICULUM: "starseed.malla.reticulum.ajustes.v1",
  AJUSTES_FABRICA: { encendida: false, nodos: [] },
}));

describe("PanelMallaUniversal - Tarjeta Red Reticulum", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("muestra la tarjeta Red Reticulum al expandir el protocolo", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    expect(btnReticulum).toBeInTheDocument();

    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      expect(screen.getByText("Red Reticulum")).toBeInTheDocument();
    });
  });

  it("muestra interruptor para encender/apagar la red Reticulum", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      const switchLabel = screen.getByText(/^Red Reticulum$/);
      expect(switchLabel).toBeInTheDocument();
      const switchInput = switchLabel.closest("label")?.querySelector('button[role="switch"]');
      expect(switchInput).toBeInTheDocument();
    });
  });

  it("muestra campo para añadir un nodo", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/wss:\/\/nodo\.ejemplo\.com/i)).toBeInTheDocument();
    });
  });

  it("muestra tu dirección con código QR", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      expect(screen.getByText(/Tu dirección Reticulum/i)).toBeInTheDocument();
      expect(screen.getByAltText(/Código QR para/i)).toBeInTheDocument();
    });
  });

  it("lista los nodos con su estado: conectado, intentando, apagado con motivo", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      expect(screen.getByText(/nodo1\.ejemplo\.com/i)).toBeInTheDocument();
      expect(screen.getByText(/conectado/i)).toBeInTheDocument();
      expect(screen.getByText(/nodo2\.ejemplo\.com/i)).toBeInTheDocument();
      expect(screen.getByText(/intentando/i)).toBeInTheDocument();
      expect(screen.getByText(/nodo3\.ejemplo\.com/i)).toBeInTheDocument();
      expect(screen.getByText(/apagado/i)).toBeInTheDocument();
      expect(screen.getByText(/falló 3 veces seguidas/i)).toBeInTheDocument();
    });
  });

  it("muestra botón 'Volver a probar' en nodos apagados", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      expect(screen.getByLabelText(/Volver a probar/i)).toBeInTheDocument();
    });
  });

  it("explica en una frase qué es la Red Reticulum", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      const explicacion = screen.getByText(/malla cifrada de punta a punta/i);
      expect(explicacion).toBeInTheDocument();
    });
  });

  it("usa iconos de lucide y cursor-pointer, sin emojis", async () => {
    render(<PanelMallaUniversal />);

    const btnReticulum = screen.getByTestId("panel-malla-universal").querySelector('button[aria-label="Ajustar Reticulum (RNS · LXMF · RNode)"]');
    fireEvent.click(btnReticulum!);

    await waitFor(() => {
      const buttons = screen.getAllByRole("button");
      buttons.forEach((btn) => {
        expect(btn).toHaveClass("cursor-pointer");
        expect(btn.textContent).not.toMatch(/[\u{1F300}-\u{1FAFF}]/u);
      });
    });
  });
});