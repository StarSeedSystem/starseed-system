import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { RejillaPilares, PILARES, vistasDePilar, type Pilar } from "@/components/cerebro/pilares";

expect.extend(matchers);
afterEach(cleanup);

const RESUMEN = { total: 3, enLinea: 2, aparatos: 3 };

function montar(activo: Pilar = "neuronas") {
  const onElegir = vi.fn();
  render(
    <RejillaPilares
      activo={activo}
      onElegir={onElegir}
      hayCerebro
      resumenNeuronas={RESUMEN}
    />,
  );
  return { onElegir };
}

function botonDe(pilar: Pilar): HTMLElement {
  return screen.getByRole("button", { name: new RegExp(PILARES.find((p) => p.id === pilar)!.etiqueta) });
}

describe("pilares de Cerebros · CER1128B", () => {
  it("pinta los siete pilares, sin huérfanos", () => {
    montar();
    expect(screen.getAllByRole("button")).toHaveLength(7);
    for (const p of PILARES) {
      expect(screen.getByRole("button", { name: new RegExp(p.etiqueta) })).toBeInTheDocument();
    }
  });

  it("Neuronas es el primero y el seleccionado por defecto", () => {
    montar("neuronas");
    const botones = screen.getAllByRole("button");
    expect(botones[0]).toHaveAttribute("data-pilar", "neuronas");
    expect(botones[0]).toHaveAttribute("aria-current", "page");
    expect(botones[0]).toHaveAttribute("tabindex", "0");
    expect(botonDe("memoria")).not.toHaveAttribute("aria-current");
  });

  it("solo el pilar activo lleva aria-current y tabindex 0", () => {
    montar("contexto");
    expect(botonDe("contexto")).toHaveAttribute("aria-current", "page");
    expect(botonDe("contexto")).toHaveAttribute("tabindex", "0");
    for (const p of PILARES.filter((x) => x.id !== "contexto")) {
      expect(botonDe(p.id)).not.toHaveAttribute("aria-current");
      expect(botonDe(p.id)).toHaveAttribute("tabindex", "-1");
    }
  });

  it("la flecha derecha mueve el foco y elige el siguiente pilar", () => {
    const { onElegir } = montar("neuronas");
    const neuronas = botonDe("neuronas");
    neuronas.focus();
    expect(document.activeElement).toBe(neuronas);
    fireEvent.keyDown(neuronas, { key: "ArrowRight" });
    expect(document.activeElement).toBe(botonDe("memoria"));
    expect(onElegir).toHaveBeenCalledWith("memoria");
  });

  it("Inicio y Fin llevan el foco a los extremos", () => {
    montar("memoria");
    const memoria = botonDe("memoria");
    memoria.focus();
    fireEvent.keyDown(memoria, { key: "End" });
    expect(document.activeElement).toBe(botonDe("procesos"));
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Home" });
    expect(document.activeElement).toBe(botonDe("neuronas"));
  });

  it("ninguna descripción se corta con truncate ni line-clamp", () => {
    montar();
    for (const p of PILARES) {
      const nodo = screen.getByText(p.descripcion);
      expect(nodo.textContent).toBe(p.descripcion);
      expect(nodo.className).not.toMatch(/truncate|line-clamp/);
    }
  });

  it("el pilar principal es más ancho y muestra el resumen real", () => {
    montar("neuronas");
    const neuronas = botonDe("neuronas");
    expect(neuronas.className).toContain("sm:col-span-2");
    expect(neuronas.className).toContain("lg:col-span-3");
    expect(neuronas).toHaveTextContent("3 neuronas");
    expect(neuronas).toHaveTextContent("2 en línea");
    expect(neuronas).toHaveTextContent("3 aparatos");
  });

  it("vistasDePilar da las vistas reales de Memoria y una sola para el resto", () => {
    expect(vistasDePilar("memoria").map((v) => v.id)).toEqual(["lista", "2d", "3d", "4d", "fuentes"]);
    expect(vistasDePilar("neuronas")).toEqual([{ id: "resumen", label: "Resumen" }]);
  });
});
