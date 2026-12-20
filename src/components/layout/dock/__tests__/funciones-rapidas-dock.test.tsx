/**
 * DCK1220A · Funciones rápidas del dock: glifos sin círculo, separador visible, icono propio y
 * estado honesto (desactivada con su motivo, nunca un botón mudo).
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GrupoFuncionesRapidas, SeparadorDock } from "../funciones-rapidas-dock";
import { CONFIG_DEFAULTS, getFuncionesZona, type ContextoFunciones } from "@/lib/dock/funciones-basicas";

afterEach(cleanup);

const CTX: ContextoFunciones = {
  puedeAtras: true,
  puedeAdelante: true,
  deshacer: { posible: true, donde: "Documento" },
  rehacer: { posible: false, motivo: "No hay nada que rehacer" },
  portapapeles: true,
};

describe("GrupoFuncionesRapidas (DCK1220A)", () => {
  const izquierda = getFuncionesZona(CONFIG_DEFAULTS, "izquierda");

  it("pinta las funciones por defecto como glifos sueltos, sin círculo ni fondo", () => {
    const { container } = render(<GrupoFuncionesRapidas funciones={izquierda} contexto={CTX} alPulsar={() => {}} />);
    const botones = container.querySelectorAll("[data-funcion-rapida]");
    expect(Array.from(botones).map((b) => b.getAttribute("data-funcion-rapida"))).toEqual(["editor", "portapapeles", "atras", "deshacer", "rehacer"]); // DCK1220B
    for (const b of Array.from(botones)) {
      expect(b.className).not.toMatch(/rounded-full|ring-1|bg-gradient/);
      expect(b.className).toMatch(/bg-transparent/);
      expect(b.className).toMatch(/min-w-11/); // ≥ 44 px de área de toque
      expect(b.querySelector("svg")).not.toBeNull();
    }
  });

  it("cada función lleva su propio icono (ya no el de rejilla repetido)", () => {
    const { container } = render(<GrupoFuncionesRapidas funciones={izquierda} contexto={CTX} alPulsar={() => {}} />);
    const clases = Array.from(container.querySelectorAll("[data-funcion-rapida] svg")).map((s) => s.getAttribute("class") ?? "");
    expect(clases.some((c) => /layout-grid/.test(c))).toBe(false);
    expect(new Set(clases.map((c) => c.split(" ").find((x) => x.startsWith("lucide-") && x !== "lucide-icon"))).size).toBe(izquierda.length);
  });

  it("una función sin nada que hacer queda desactivada con su motivo y no dispara", () => {
    const alPulsar = vi.fn();
    render(<GrupoFuncionesRapidas funciones={izquierda} contexto={CTX} alPulsar={alPulsar} />);
    const rehacer = screen.getByRole("button", { name: /Rehacer: no hay nada que rehacer/i });
    expect(rehacer.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(rehacer);
    expect(alPulsar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Deshacer · Documento/ }));
    expect(alPulsar).toHaveBeenCalledWith("deshacer");
  });
});

describe("GrupoFuncionesRapidas · tamaño (DCK1220B)", () => {
  it("cada botón ocupa la misma caja que el círculo de una app y el glifo es más grande", () => {
    const izquierda = getFuncionesZona(CONFIG_DEFAULTS, "izquierda");
    const { container } = render(<GrupoFuncionesRapidas funciones={izquierda} contexto={CTX} alPulsar={() => {}} />);
    for (const b of Array.from(container.querySelectorAll("[data-funcion-rapida]"))) {
      expect(b.className).toMatch(/\bh-12\b/);
      expect(b.className).toMatch(/\bw-12\b/);
      expect(b.className).toMatch(/lg:w-16/);
      expect(b.querySelector("svg")!.getAttribute("class")).toMatch(/\bw-7\b.*lg:w-9|lg:w-9.*\bw-7\b/);
    }
  });
});

describe("SeparadorDock (DCK1220A)", () => {
  it("es un separador vertical accesible", () => {
    render(<SeparadorDock />);
    const sep = screen.getByRole("separator");
    expect(sep.getAttribute("aria-orientation")).toBe("vertical");
  });
});
