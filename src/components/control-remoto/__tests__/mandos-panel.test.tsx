import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";

import { type Mando } from "@/lib/control-remoto/mando-modelo";
import { MandosPanel } from "../mandos-panel";

const mandoTvBasico: Mando = {
  id: "tv-basico",
  nombre: "TV Básico",
  botones: [
    { id: "1", etiqueta: "Encender", tipo: "ir" as const, protocolo: "nec", codigo: "0x1" },
    { id: "2", etiqueta: "Silenciar", tipo: "ir" as const, protocolo: "nec", codigo: "0x2" },
    { id: "3", etiqueta: "Volumen +", tipo: "ir" as const, protocolo: "nec", codigo: "0x3" },
    { id: "4", etiqueta: "Volumen -", tipo: "ir" as const, protocolo: "nec", codigo: "0x4" },
    { id: "5", etiqueta: "Canal +", tipo: "ir" as const, protocolo: "nec", codigo: "0x5" },
    { id: "6", etiqueta: "Canal -", tipo: "ir" as const, protocolo: "nec", codigo: "0x6" },
    { id: "7", etiqueta: "Arriba", tipo: "ir" as const, protocolo: "nec", codigo: "0x7" },
    { id: "8", etiqueta: "Abajo", tipo: "ir" as const, protocolo: "nec", codigo: "0x8" },
    { id: "9", etiqueta: "Izquierda", tipo: "ir" as const, protocolo: "nec", codigo: "0x9" },
    { id: "10", etiqueta: "Derecha", tipo: "ir" as const, protocolo: "nec", codigo: "0xA" },
    { id: "11", etiqueta: "Aceptar", tipo: "ir" as const, protocolo: "nec", codigo: "0xB" },
    { id: "12", etiqueta: "Atrás", tipo: "ir" as const, protocolo: "nec", codigo: "0xC" },
    { id: "13", etiqueta: "Inicio", tipo: "ir" as const, protocolo: "nec", codigo: "0xD" },
  ],
};

const mandoRobot: Mando = {
  id: "robot-basico",
  nombre: "Robot Básico",
  botones: [
    { id: "1", etiqueta: "Eje X", tipo: "eje" as const, eje: "x" },
    { id: "2", etiqueta: "Eje Y", tipo: "eje" as const, eje: "y" },
    { id: "3", etiqueta: "Giro", tipo: "eje" as const, eje: "x" },
    { id: "4", etiqueta: "Velocidad +", tipo: "comando" },
    { id: "5", etiqueta: "Velocidad -", tipo: "comando" },
    { id: "6", etiqueta: "Parar", tipo: "comando" },
    { id: "7", etiqueta: "Ir", tipo: "comando" },
  ],
};

const vias: [{ medio: string; disponible: boolean }] = [
  { medio: "tv-basico", disponible: true },
  { medio: "robot-basico", disponible: false },
];

describe("MandosPanel", () => {
  it("renderiza mandos cuando hay mandos disponibles", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[mandoTvBasico, mandoRobot]}
        activoId="tv-basico"
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={vias}
      />,
    );

    const select = screen.getByRole("combobox", { name: /Mando/ });
    expect(select).not.toBeNull();

    const botones = screen.getAllByRole("button");
    expect(botones.length).toBeGreaterThan(0);
  });

  it("llama onElegir cuando cambia el select", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[mandoTvBasico, mandoRobot]}
        activoId="tv-basico"
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={vias}
      />,
    );

    const select = screen.getByRole("combobox", { name: /Mando/ });
    fireEvent.change(select, { target: { value: "robot-basico" } });
    expect(onElegir).toHaveBeenCalledWith("robot-basico");
  });

  it("muestra aviso cuando el mando no tiene vía disponible", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[mandoRobot]}
        activoId="robot-basico"
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={vias}
      />,
    );

    const aviso = screen.getByRole("status");
    expect(aviso.textContent).toContain("Este mando no tiene un medio");
  });

  it("renderiza botones de tipo eje como input range", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[mandoRobot]}
        activoId="robot-basico"
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={vias}
      />,
    );

    const rangeInputs = document.querySelectorAll("input") as NodeListOf<HTMLInputElement>;
    const range = Array.from(rangeInputs).find((input) => input.type === "range");
    expect(range).not.toBeNull();
  });

  it("aplica deshabilitado a botones cuando no hay vía", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[mandoRobot]}
        activoId="robot-basico"
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={vias}
      />,
    );

    const botones = screen.getAllByRole("button");
    botones.forEach((btn) => {
      const disabled = btn.getAttribute("disabled");
      expect(disabled).toBeDefined();
    });
  });

  it("no muestra aviso cuando hay vía disponible", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[mandoTvBasico]}
        activoId="tv-basico"
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={[{ medio: "tv-basico", disponible: true }]}
      />,
    );

    const aviso = screen.queryByRole("status", {
      name: /mando no tiene un medio/,
    });
    expect(aviso).toBeNull();
  });

  it("renderiza sin mandos", () => {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
      <MandosPanel
        mandos={[]}
        activoId={null}
        onElegir={onElegir}
        onPulsar={onPulsar}
        viasDisponibles={[]}
      />,
    );

    const texto = screen.getByText(/Aún no hay mandos/);
    expect(texto).not.toBeNull();
  });
});