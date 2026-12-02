import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MediosCanalPanel, MediosCanalLista, type CanalMediosData } from "@/components/chats-genesis/medios-canal";

const MOCK_CANAL_PRINCIPAL: CanalMediosData = {
  canal: "principal",
  nombre: "Principal",
  medios: {
    telegram: {
      id: "telegram",
      nombre: "Telegram",
      activo: true,
      recibe: true,
      envia: true,
      ultimaSenal: "2026-12-01T12:00:00Z",
      nodos: ["mac"],
      capacidades: ["texto", "archivos", "fotos"],
      antena: "wifi directo",
    },
    hermes: {
      id: "hermes",
      nombre: "Hermes",
      activo: true,
      recibe: true,
      envia: true,
      ultimaSenal: "2026-12-01T11:58:00Z",
      nodos: ["mac"],
      capacidades: ["texto", "ordenes"],
      antena: "wifi",
    },
    antigravity_cli: {
      id: "antigravity_cli",
      nombre: "Antigravity CLI",
      activo: true,
      recibe: true,
      envia: true,
      ultimaSenal: "2026-12-01T11:55:00Z",
      nodos: ["mac"],
      capacidades: ["texto", "codigo"],
      antena: "internet",
    },
    jsonl: {
      id: "jsonl",
      nombre: "Espejo JSONL",
      activo: true,
      recibe: true,
      envia: false,
      ultimaSenal: "2026-12-01T12:00:00Z",
      nodos: ["mac"],
      capacidades: ["archivo"],
      antena: "archivo",
    },
  },
  nodos: [
    { id: "mac", papel: "cartero, sincronizador, espejo", capacidades: ["todos"], antenas: ["wifi directo", "bluetooth", "router"] },
    { id: "a1_oracle", papel: "nube; escritura de peticiones", capacidades: ["procesamiento"], antenas: ["internet"] },
    { id: "maggabox", papel: "nodo Linux, respaldo P2P", capacidades: ["almacenamiento"], antenas: ["malla p2p", "router"] },
  ],
};

const MOCK_CANAL_CAIDO: CanalMediosData = {
  canal: "general",
  nombre: "General",
  medios: {
    telegram: {
      id: "telegram",
      nombre: "Telegram",
      activo: false,
      recibe: false,
      envia: false,
      ultimaSenal: "2026-11-20T10:00:00Z",
      nodos: [],
      capacidades: [],
      antena: "wifi",
    },
    hermes: {
      id: "hermes",
      nombre: "Hermes",
      activo: true,
      recibe: true,
      envia: true,
      ultimaSenal: "2026-12-01T11:58:00Z",
      nodos: ["mac"],
      capacidades: ["texto"],
      antena: "wifi",
    },
  },
  nodos: [],
};

describe("MediosCanalPanel", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("renderiza el nombre del canal y el contador de medios activos", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} />);
    expect(screen.getByText("Principal")).toBeInTheDocument();
    expect(screen.getByText("3 / 4 activos")).toBeInTheDocument();
  });

  it("muestra el badge de problemas cuando hay medios caídos", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_CAIDO} />);
    expect(screen.getByText("Problemas")).toBeInTheDocument();
    expect(screen.getByTestId("medios-canal-general")).toHaveAttribute("aria-labelledby");
  });

  it("se expande al hacer clic en la cabecera", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} />);
    const boton = screen.getByRole("button", { name: /principal/i });
    expect(screen.queryByRole("region", { name: /medios de sincronización/i })).not.toBeVisible();

    fireEvent.click(boton);
    expect(screen.getByRole("region", { name: /medios de sincronización/i })).toBeVisible();
  });

  it("muestra cada medio con su estado, antena y capacidades", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} />);
    const boton = screen.getByRole("button", { name: /principal/i });
    fireEvent.click(boton);

    expect(screen.getByTestId("medio-telegram")).toBeInTheDocument();
    expect(screen.getByTestId("medio-hermes")).toBeInTheDocument();
    expect(screen.getByTestId("medio-antigravity_cli")).toBeInTheDocument();
    expect(screen.getByTestId("medio-jsonl")).toBeInTheDocument();

    // Verificar antenas
    expect(screen.getByText("wifi directo")).toBeInTheDocument();
    expect(screen.getByText("wifi")).toBeInTheDocument();
    expect(screen.getByText("internet")).toBeInTheDocument();
    expect(screen.getByText("archivo")).toBeInTheDocument();

    // Verificar capacidades
    expect(screen.getByText("texto")).toBeInTheDocument();
    expect(screen.getByText("archivos")).toBeInTheDocument();
    expect(screen.getByText("ordenes")).toBeInTheDocument();
  });

  it("marca medios caídos con XCircle y estilo rojo", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_CAIDO} />);
    const boton = screen.getByRole("button", { name: /general/i });
    fireEvent.click(boton);

    const medioCaido = screen.getByTestId("medio-telegram");
    expect(medioCaido).toHaveClass("border-rose-400/30");
    expect(medioCaido).toHaveClass("bg-rose-500/05");
  });

  it("muestra nodos que sostienen el canal con sus antenas y capacidades", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} />);
    const boton = screen.getByRole("button", { name: /principal/i });
    fireEvent.click(boton);

    expect(screen.getByText("Mac (cartero, sincronizador, espejo)")).toBeInTheDocument();
    expect(screen.getByText("A1 Oracle (nube; escritura de peticiones)")).toBeInTheDocument();
    expect(screen.getByText("Maggabox (nodo Linux, respaldo P2P)")).toBeInTheDocument();

    // Verificar antenas de nodos
    expect(screen.getByText("wifi directo")).toBeInTheDocument();
    expect(screen.getByText("bluetooth")).toBeInTheDocument();
    expect(screen.getByText("malla p2p")).toBeInTheDocument();
  });

  it("muestra el principio 'directo primero' en el pie", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} />);
    const boton = screen.getByRole("button", { name: /principal/i });
    fireEvent.click(boton);

    expect(screen.getByText(/Principio «directo primero»/i)).toBeInTheDocument();
    expect(screen.getByText(/malla P2P|WiFi directo|Bluetooth/i)).toBeInTheDocument();
  });

  it("avisa cuando el nombre en el medio no coincide con el canónico", () => {
    const canalConNombreDistinto: CanalMediosData = {
      ...MOCK_CANAL_PRINCIPAL,
      medios: {
        ...MOCK_CANAL_PRINCIPAL.medios,
        telegram: {
          ...MOCK_CANAL_PRINCIPAL.medios.telegram,
          nombreEnMedio: "Nombre Incorrecto",
        },
      },
    };

    render(<MediosCanalPanel data={canalConNombreDistinto} />);
    const boton = screen.getByRole("button", { name: /principal/i });
    fireEvent.click(boton);

    expect(screen.getByText("Nombre distinto")).toBeInTheDocument();
    expect(screen.getByText(/Nombre en este medio: «Nombre Incorrecto»/i)).toBeInTheDocument();
  });

  it("llama a onToggle cuando se hace clic y onToggle está provisto", () => {
    const onToggle = vi.fn();
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} onToggle={onToggle} />);
    const boton = screen.getByRole("button", { name: /principal/i });
    fireEvent.click(boton);
    expect(onToggle).toHaveBeenCalledWith(true);
    fireEvent.click(boton);
    expect(onToggle).toHaveBeenCalledWith(false);
  });

  it("usa el estado controlado cuando se pasa 'abierto'", () => {
    const { rerender } = render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} abierto={true} />);
    expect(screen.getByRole("region", { name: /medios de sincronización/i })).toBeVisible();

    rerender(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} abierto={false} />);
    expect(screen.queryByRole("region", { name: /medios de sincronización/i })).not.toBeVisible();
  });

  it("tiene data-testid correcto para testing", () => {
    render(<MediosCanalPanel data={MOCK_CANAL_PRINCIPAL} />);
    expect(screen.getByTestId("medios-canal-principal")).toBeInTheDocument();
  });
});

describe("MediosCanalLista", () => {
  it("renderiza una lista de paneles de medios por canal", () => {
    render(<MediosCanalLista canales={[MOCK_CANAL_PRINCIPAL, MOCK_CANAL_CAIDO]} />);
    expect(screen.getByTestId("medios-canal-lista")).toBeInTheDocument();
    expect(screen.getByTestId("medios-canal-principal")).toBeInTheDocument();
    expect(screen.getByTestId("medios-canal-general")).toBeInTheDocument();
  });
});
