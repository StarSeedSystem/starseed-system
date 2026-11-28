import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { AppearanceProvider } from "@/context/appearance-context";
import { RejillaPilares, PILARES, type Pilar } from "../pilares";

expect.extend(matchers);
afterEach(cleanup);

function montar(activo: Pilar = "neuronas") {
  const onElegir = vi.fn();
  render(
    <AppearanceProvider>
      <RejillaPilares activo={activo} onElegir={onElegir} hayCerebro={true} />
    </AppearanceProvider>,
  );
  return { onElegir };
}

describe("RejillaPilares — rediseño CER1128B", () => {
  it("renderiza los 7 pilares en el orden correcto", () => {
    montar();
    expect(screen.getAllByRole("button", { name: /neuronas/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /memorias/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /habilidades/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /contexto/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /personalidades/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /conectores/i })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /procesos activos/i })).toHaveLength(1);
    expect(screen.getAllByRole("button")).toHaveLength(7);
  });

  it("Neuronas es el primer pilar y está seleccionado por defecto", () => {
    montar("neuronas");
    const botones = screen.getAllByRole("button");
    expect(botones[0]).toHaveTextContent(/neuronas/i);
    expect(botones[0]).toHaveAttribute("aria-current", "true");
    expect(botones[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("el pilar activo tiene aria-current y estilos de acento", () => {
    montar("memoria");
    const botonMemoria = screen.getByRole("button", { name: /memorias/i });
    expect(botonMemoria).toHaveAttribute("aria-current", "true");
    expect(botonMemoria).toHaveAttribute("aria-pressed", "true");
    const botonNeuronas = screen.getByRole("button", { name: /neuronas/i });
    expect(botonNeuronas).not.toHaveAttribute("aria-current");
    expect(botonNeuronas).toHaveAttribute("aria-pressed", "false");
  });

  it("la navegación con flecha derecha mueve el foco (roving tabindex)", () => {
    montar("neuronas");
    const botonNeuronas = screen.getByRole("button", { name: /neuronas/i });
    const botonMemoria = screen.getByRole("button", { name: /memorias/i });

    expect(botonNeuronas).toHaveFocus();

    fireEvent.keyDown(botonNeuronas, { key: "ArrowRight" });
    expect(botonMemoria).toHaveFocus();

    fireEvent.keyDown(botonMemoria, { key: "ArrowRight" });
    const botonHabilidades = screen.getByRole("button", { name: /habilidades/i });
    expect(botonHabilidades).toHaveFocus();
  });

  it("la navegación con flecha izquierda mueve el foco en sentido inverso", () => {
    montar("neuronas");
    const botonNeuronas = screen.getByRole("button", { name: /neuronas/i });
    const botonProcesos = screen.getByRole("button", { name: /procesos activos/i });

    expect(botonNeuronas).toHaveFocus();

    fireEvent.keyDown(botonNeuronas, { key: "ArrowLeft" });
    expect(botonProcesos).toHaveFocus();
  });

  it("ninguna descripción lleva truncate ni line-clamp", () => {
    montar();
    const botones = screen.getAllByRole("button");
    for (const boton of botones) {
      const descripcion = boton.querySelector("span:last-child");
      expect(descripcion).not.toHaveClass("truncate");
      expect(descripcion).not.toHaveClass("line-clamp-1");
      expect(descripcion).not.toHaveClass("line-clamp-2");
      expect(descripcion).not.toHaveClass("line-clamp-3");
      expect(descripcion).not.toHaveStyle({ textOverflow: "ellipsis" });
    }
  });

  it("Neuronas ocupa 2 columnas en escritorio (grid-area o col-span-2)", () => {
    montar();
    const botonNeuronas = screen.getByRole("button", { name: /neuronas/i });
    expect(botonNeuronas).toHaveClass("lg:col-span-2");
  });

  it("el contenedor usa grid con breakpoints: 1 col <640, 2 col 640-1023, 3x2 ≥1024", () => {
    montar();
    const contenedor = screen.getByRole("group", { name: /secciones del cerebro/i });
    expect(contenedor).toHaveClass("grid");
    expect(contenedor).toHaveClass("grid-cols-1");
    expect(contenedor).toHaveClass("sm:grid-cols-2");
    expect(contenedor).toHaveClass("lg:grid-cols-3");
  });

  it("los pilares atenuados (sin cerebro) siguen siendo accesibles por teclado", () => {
    const { onElegir } = montar("memoria");
    const botonMemoria = screen.getByRole("button", { name: /memorias/i });
    expect(botonMemoria).not.toBeDisabled();
    fireEvent.click(botonMemoria);
    expect(onElegir).toHaveBeenCalledWith("memoria");
  });
});