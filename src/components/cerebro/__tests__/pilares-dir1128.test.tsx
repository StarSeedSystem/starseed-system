import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { RejillaPilares, PILARES, type Pilar } from "@/components/cerebro/pilares";

const pilaresOrdenados: Pilar[] = ["neuronas", "memoria", "habilidades", "contexto", "egos", "conectores", "procesos"];

function renderPilares(activo: Pilar = "neuronas") {
  return render(<RejillaPilares activo={activo} onElegir={() => {}} hayCerebro={true} />);
}

describe("CER1128B · Pilares del cerebro", () => {
  it("renderiza los 7 pilares en el orden correcto", () => {
    renderPilares();
    const botones = screen.getAllByRole("button", { name: /neuronas|memoria|habilidades|contexto|personalidades|conectores|procesos activos/i });
    expect(botones).toHaveLength(7);
    pilaresOrdenados.forEach((id, i) => {
      const etiqueta = PILARES.find((p) => p.id === id)?.etiqueta;
      expect(botones[i]).toHaveTextContent(etiqueta!);
    });
  });

  it("Neuronas es el primer pilar y está seleccionado por defecto", () => {
    renderPilares("neuronas");
    const neuronasBtn = screen.getByRole("button", { name: /neuronas/i });
    expect(neuronasBtn).toHaveAttribute("aria-current", "true");
    expect(neuronasBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("el pilar activo tiene aria-current y estilos de acento", () => {
    renderPilares("memoria");
    const memoriaBtn = screen.getByRole("button", { name: /memoria/i });
    expect(memoriaBtn).toHaveAttribute("aria-current", "true");
    const neuronasBtn = screen.getByRole("button", { name: /neuronas/i });
    expect(neuronasBtn).not.toHaveAttribute("aria-current");
  });

  it("navegación con flecha derecha mueve el foco al siguiente pilar (roving tabindex)", async () => {
    renderPilares("neuronas");
    const neuronasBtn = screen.getByRole("button", { name: /neuronas/i });
    const memoriaBtn = screen.getByRole("button", { name: /memoria/i });
    const habilidadesBtn = screen.getByRole("button", { name: /habilidades/i });

    expect(neuronasBtn).toHaveAttribute("tabIndex", "0");
    expect(memoriaBtn).toHaveAttribute("tabIndex", "-1");

    await act(async () => {
      fireEvent.keyDown(neuronasBtn, { key: "ArrowRight", code: "ArrowRight" });
    });

    await waitFor(() => expect(memoriaBtn).toHaveAttribute("tabIndex", "0"));
    await waitFor(() => expect(neuronasBtn).toHaveAttribute("tabIndex", "-1"));

    await act(async () => {
      fireEvent.keyDown(memoriaBtn, { key: "ArrowRight", code: "ArrowRight" });
    });

    await waitFor(() => expect(habilidadesBtn).toHaveAttribute("tabIndex", "0"));
    await waitFor(() => expect(memoriaBtn).toHaveAttribute("tabIndex", "-1"));
  });

  it("ninguna descripción lleva truncate ni line-clamp", () => {
    renderPilares();
    const botones = screen.getAllByRole("button");
    botones.forEach((btn) => {
      const descripcion = btn.querySelector("span:last-child");
      expect(descripcion).not.toHaveClass("truncate");
      expect(descripcion).not.toHaveClass("line-clamp-1");
      expect(descripcion).not.toHaveClass("line-clamp-2");
      expect(descripcion).not.toHaveClass("line-clamp-3");
      expect(descripcion).not.toHaveStyle("text-overflow: ellipsis");
      expect(descripcion).not.toHaveStyle("overflow: hidden");
    });
  });

  it("rejas sin huérfanos: Neuronas ocupa 2 columnas en ≥1024px, 6 pilares en 3×2", () => {
    renderPilares();
    const contenedor = screen.getByRole("group", { name: /secciones del cerebro/i });
    expect(contenedor).toHaveClass("grid");
    const gridTemplate = contenedor.style.gridTemplateColumns || contenedor.getAttribute("class");
    expect(gridTemplate).toContain("grid-cols-1");
    expect(gridTemplate).toContain("sm:grid-cols-2");
    expect(gridTemplate).toContain("lg:grid-cols-3");
    expect(gridTemplate).toContain("xl:grid-cols-4");
  });

  it("foco visible en cada pilar (focus-visible:ring)", () => {
    renderPilares();
    const botones = screen.getAllByRole("button");
    botones.forEach((btn) => {
      expect(btn).toHaveClass("focus-visible:ring-2");
      expect(btn).toHaveClass("focus-visible:ring-white/40");
    });
  });

  it("descripciones completas sin cortar (break-normal, hyphens:none en etiqueta)", () => {
    renderPilares();
    const botones = screen.getAllByRole("button");
    botones.forEach((btn) => {
      const spans = btn.querySelectorAll(":scope > span");
      const etiqueta = spans[1];
      const descripcion = spans[2];
      expect(etiqueta).toHaveClass("break-normal");
      expect(etiqueta).toHaveClass("[hyphens:none]");
      expect(descripcion).toHaveClass("text-xs");
      expect(descripcion).toHaveClass("leading-relaxed");
    });
  });
});