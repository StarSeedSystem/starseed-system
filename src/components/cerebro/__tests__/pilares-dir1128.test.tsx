import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { RejillaPilares, PILARES, IDS_PILARES, pilarDesdeUrl, type Pilar } from "../pilares";

expect.extend(matchers);
afterEach(cleanup);

vi.mock("lucide-react", () => ({
  Cpu: (props: any) => <svg data-testid="icon-Cpu" {...props} />,
  FileText: (props: any) => <svg data-testid="icon-FileText" {...props} />,
  Wand2: (props: any) => <svg data-testid="icon-Wand2" {...props} />,
  Sparkles: (props: any) => <svg data-testid="icon-Sparkles" {...props} />,
  Drama: (props: any) => <svg data-testid="icon-Drama" {...props} />,
  Plug: (props: any) => <svg data-testid="icon-Plugin" {...props} />,
  Activity: (props: any) => <svg data-testid="icon-Activity" {...props} />,
  Check: ({ className }: { className?: string }) => (
    <svg data-testid="icon-Check" className={className} />
  ),
}));

describe("PILARES", () => {
  it("existen los 7 pilares en orden correcto", () => {
    expect(PILARES).toHaveLength(7);
    expect(IDS_PILARES).toEqual(["neuronas", "memoria", "habilidades", "contexto", "egos", "conectores", "procesos"]);
  });

  it("el primer pilar es Neuronas", () => {
    expect(PILARES[0].id).toBe("neuronas");
    expect(PILARES[0].etiqueta).toBe("Neuronas");
  });
});

describe("pilarDesdeUrl", () => {
  it("convierte valor válido a Pilar", () => {
    expect(pilarDesdeUrl("neuronas")).toBe("neuronas");
    expect(pilarDesdeUrl("memoria")).toBe("memoria");
    expect(pilarDesdeUrl("procesos")).toBe("procesos");
  });

  it("devuelve null para valores inválidos", () => {
    expect(pilarDesdeUrl("invalido")).toBeNull();
    expect(pilarDesdeUrl("")).toBeNull();
    expect(pilarDesdeUrl(null)).toBeNull();
  });
});

describe("RejillaPilares", () => {
  const mockOnElegir = vi.fn();

  beforeAll(() => {
    vi.clearAllMocks();
  });

  function montar(props: { activo?: Pilar; hayCerebro?: boolean; contadores?: Partial<Record<Pilar, number>> } = {}) {
    return render(
      <RejillaPilares
        activo={props.activo ?? "neuronas"}
        onElegir={mockOnElegir}
        hayCerebro={props.hayCerebro ?? true}
        contadores={props.contadores}
      />,
    );
  }

  it("renderiza los 7 tabs de pilar", () => {
    montar();
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(7);
  });

  it("el pilar seleccionado tiene aria-current", () => {
    montar({ activo: "memoria" });
    const botonMemoria = screen.getByRole("tab", { name: /Memorias/i });
    expect(botonMemoria).toHaveAttribute("aria-current", "page");
    expect(botonMemoria).toHaveAttribute("aria-selected", "true");
  });

  it("foco visible con tabIndex y aria-current en el activo", () => {
    const { container } = montar();
    const primerBoton = screen.getByRole("tab", { name: /Neuronas/i });
    expect(primerBoton).toHaveAttribute("tabIndex", "0");
    expect(primerBoton).toHaveAttribute("aria-current", "page");
  });

  it("muestra contadores reales cuando se proporcionan", () => {
    montar({ contadores: { neuronas: 3, memoria: 2 } });
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });

  it("aplicacion del acento del pilar activo", () => {
    const { container } = montar({ activo: "neuronas" });
    const botonActivo = screen.getByRole("tab", { name: /Neuronas/i });
    expect(botonActivo.className).toContain("border-emerald-400/");
    expect(botonActivo.className).toContain("bg-emerald-500/");
  });

  it("no usa truncate ni line-clamp en descripciones", () => {
    const { container } = montar();
    const descripciones = container.querySelectorAll(".text-xs.leading-relaxed.text-white\\/55");
    expect(descripciones.length).toBeGreaterThan(0);
    descripciones.forEach((el) => {
      expect(el.className).not.toContain("truncate");
      expect(el.className).not.toContain("line-clamp");
    });
  });
});