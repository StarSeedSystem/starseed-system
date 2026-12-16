import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { PLANTILLAS } from "@/lib/control-remoto/mando-catalogo";
import { type Mando, type Via, type Boton } from "@/lib/control-remoto/mando-modelo";
import { MandosPanel } from "../mandos-panel";

const tvBasico = PLANTILLAS.find((p) => p.id === "tv-basico")!;
const robotBasico = PLANTILLAS.find((p) => p.id === "robot-basico")!;

function renderPanel(props: {
  mandos?: Mando[];
  activoId?: string | null;
  viasDisponibles?: Via[];
  vibrar?: boolean;
}) {
  const onElegir = vi.fn();
  const onPulsar = vi.fn();
  return {
    ...render(<MandosPanel mandos={props.mandos ?? [tvBasico]} activoId={props.activoId ?? "tv-basico"} onElegir={onElegir} onPulsar={onPulsar} viasDisponibles={props.viasDisponibles ?? ["infrarrojo"]} vibrar={props.vibrar} />),
    onElegir,
    onPulsar,
  };
}

describe("CRU1214F · MandosPanel", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renderiza el mando activo como cuadrícula de botones con etiqueta visible y aria-label correcto", async () => {
    const { onPulsar } = renderPanel({});
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    expect(botonPower).toBeInTheDocument();
    expect(botonPower).toHaveAttribute("data-boton-id", "tv-power");
    await userEvent.click(botonPower);
    expect(onPulsar).toHaveBeenCalledWith("tv-basico", "tv-power");
  });

  it("muestra un select con los mandos y cambio llama a onElegir", async () => {
    const { onElegir } = renderPanel({ mandos: [tvBasico, robotBasico], activoId: "tv-basico" });
    const select = screen.getByRole("combobox", { name: /Mando/i });
    expect(select).toHaveValue("tv-basico");
    await userEvent.selectOptions(select, "robot-basico");
    expect(onElegir).toHaveBeenCalledWith("robot-basico");
  });

  it("sin mandos muestra mensaje de crear uno desde plantilla", () => {
    renderPanel({ mandos: [], activoId: null });
    expect(screen.getByText(/Aún no hay mandos\. Crea uno desde una plantilla\./i)).toBeInTheDocument();
  });

  it("botones de tipo eje se renderizan como input type=range con min/max de la acción", () => {
    renderPanel({ mandos: [robotBasico], activoId: "robot-basico" });
    const ejeX = screen.getByRole("slider", { name: /Eje X/i });
    expect(ejeX).toBeInTheDocument();
    expect(ejeX).toHaveAttribute("type", "range");
    expect(ejeX).toHaveAttribute("min", "-100");
    expect(ejeX).toHaveAttribute("max", "100");
    expect(ejeX).toHaveAttribute("data-boton-id", "robot-x");
  });

  it("cambio en input range llama a onPulsar con el id del botón", async () => {
    const { onPulsar } = renderPanel({ mandos: [robotBasico], activoId: "robot-basico" });
    const ejeX = screen.getByRole("slider", { name: /Eje X/i });
    fireEvent.change(ejeX, { target: { value: "50" } });
    expect(onPulsar).toHaveBeenCalledWith("robot-basico", "robot-x");
  });

  it("si el mando no tiene vía en viasDisponibles muestra aviso y botones desactivados", () => {
    renderPanel({ viasDisponibles: ["bluetooth-hid"] });
    expect(screen.getByRole("status", { name: /Este mando no tiene un medio disponible ahora\./i })).toBeInTheDocument();
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    expect(botonPower).toBeDisabled();
  });

  it("botones de eje también se desactivan sin vía disponible", () => {
    renderPanel({ mandos: [robotBasico], activoId: "robot-basico", viasDisponibles: ["infrarrojo"] });
    const ejeX = screen.getByRole("slider", { name: /Eje X/i });
    expect(ejeX).toBeDisabled();
  });

  it("vibra 10 ms al pulsar botón si vibrar=true y navigator.vibrate existe", async () => {
    const vibrateSpy = vi.fn();
    vi.stubGlobal("navigator", { vibrate: vibrateSpy });
    const { onPulsar } = renderPanel({ vibrar: true });
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    await userEvent.click(botonPower);
    expect(onPulsar).toHaveBeenCalledWith("tv-basico", "tv-power");
    expect(vibrateSpy).toHaveBeenCalledWith(10);
  });

  it("no vibra si navigator.vibrate no existe", async () => {
    vi.stubGlobal("navigator", {});
    const { onPulsar } = renderPanel({ vibrar: true });
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    await userEvent.click(botonPower);
    expect(onPulsar).toHaveBeenCalledWith("tv-basico", "tv-power");
  });

  it("objetivos táctiles ≥ 44px (clase min-h-11 min-w-11 en botones)", () => {
    renderPanel({});
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    expect(botonPower).toHaveClass("min-h-11");
    expect(botonPower).toHaveClass("min-w-11");
  });

  it("botones tienen cursor-pointer", () => {
    renderPanel({});
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    expect(botonPower).toHaveClass("cursor-pointer");
  });

  it("foco visible en botones e inputs range", () => {
    renderPanel({});
    const botonPower = screen.getByRole("button", { name: /Encender en TV Básico/i });
    expect(botonPower).toHaveClass("focus-visible:outline-none");
    expect(botonPower).toHaveClass("focus-visible:ring-2");
  });
});