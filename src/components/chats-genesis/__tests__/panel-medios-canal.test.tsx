import { describe, expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

import { PanelMediosCanal } from "../panel-medios-canal";

describe("PanelMediosCanal", () => {
  const medios = {
    telegram: {
      nombre: "Telegram",
      vivo: true,
      ultimaSeñal: "2026-12-01T10:00:00Z",
      recibe: true,
      envia: true,
      nodos: ["Mac", "A1"],
      transmision: "Internet (router)",
    },
    hermes: {
      nombre: "Hermes",
      vivo: true,
      ultimaSeñal: "2026-12-01T09:55:00Z",
      recibe: true,
      envia: true,
      nodos: ["Mac"],
      transmision: "Directo (sesión fijada)",
    },
    antigravity_cli: {
      nombre: "Antigravity CLI",
      vivo: false,
      ultimaSeñal: null,
      recibe: false,
      envia: false,
      nodos: [],
      transmision: "—",
    },
    astraura: {
      nombre: "Astraura › Genesis",
      vivo: true,
      ultimaSeñal: "2026-12-01T09:30:00Z",
      recibe: true,
      envia: true,
      nodos: ["Mac", "A1", "Maggabox"],
      transmision: "Malla P2P + túnel",
    },
  };

  it("renderiza el nombre del canal y se abre al click", () => {
    render(<PanelMediosCanal canal="principal" medios={medios} />);
    expect(screen.getByText("Medios del canal: principal")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Medios del canal: principal"));
    expect(screen.getByText("Telegram")).toBeInTheDocument();
    expect(screen.getByText("Hermes")).toBeInTheDocument();
    expect(screen.getByText("Antigravity CLI")).toBeInTheDocument();
    expect(screen.getByText("Astraura › Genesis")).toBeInTheDocument();
  });

  it("muestra estado vivo/caído con indicador visual", () => {
    render(<PanelMediosCanal canal="principal" medios={medios} />);
    fireEvent.click(screen.getByText("Medios del canal: principal"));

    const telegram = screen.getByText("Telegram").closest("li");
    const antigravity = screen.getByText("Antigravity CLI").closest("li");

    expect(telegram).toHaveClass("bg-white/[0.03]");
    expect(antigravity).toHaveClass("bg-white/[0.03]");
  });

  it("muestra nodos, transmisión y capacidades", () => {
    render(<PanelMediosCanal canal="principal" medios={medios} />);
    fireEvent.click(screen.getByText("Medios del canal: principal"));

    const textos = screen.getAllByText(/Recibe: Sí/);
    expect(textos.length).toBe(3); // telegram, hermes, astraura

    const nodos = screen.getAllByText(/Nodos:/);
    expect(nodos.length).toBeGreaterThanOrEqual(2); // at least telegram and astraura have nodes

    expect(screen.getByText("Transmisión: Internet (router)")).toBeInTheDocument();
  });

  it("cierra el panel al hacer click de nuevo", () => {
    render(<PanelMediosCanal canal="principal" medios={medios} />);
    const btn = screen.getByText("Medios del canal: principal");

    fireEvent.click(btn);
    expect(screen.getByText("Telegram")).toBeInTheDocument();

    fireEvent.click(btn);
    expect(screen.queryByText("Telegram")).not.toBeInTheDocument();
  });
});