/** FON1129 · Las miniaturas de «Elige tu fondo» ya no salen vacías: cada opción trae un degradado real y distinto, sin medida 0×0. */
import { describe, expect, it } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import ElegirFondoInicial, { CATALOGO_FONDOS, FONDOS_OFICIALES } from "@/components/onboarding/elegir-fondo-inicial";
import { MiniaturaFondo } from "@/components/onboarding/miniatura-fondo";
import { degradadoDeSet, DEGRADADO_FONDO_ACTUAL } from "@/components/onboarding/degradado-fondo";

afterEach(cleanup);

describe("vista previa de fondos", () => {
  it("cada set oficial y cada efecto tiene un degradado propio (ninguno repetido ni vacío)", () => {
    const todos = [...FONDOS_OFICIALES, ...CATALOGO_FONDOS].map((o) => degradadoDeSet(o.set));
    expect(todos.every((g) => g.length > 20)).toBe(true);
    const oficiales = FONDOS_OFICIALES.map((o) => degradadoDeSet(o.set));
    expect(new Set(oficiales).size).toBe(oficiales.length);
    expect(new Set(todos).size).toBe(todos.length);
    expect(degradadoDeSet(undefined)).toBe(DEGRADADO_FONDO_ACTUAL);
  });

  it("sin `size` la miniatura rellena a su contenedor: NO lleva width/height 0 en línea (causa del recuadro vacío)", () => {
    render(<MiniaturaFondo set={FONDOS_OFICIALES[0].set} modo="imagen" className="absolute inset-0" ariaLabel="x" />);
    const el = screen.getByRole("img", { name: "x" });
    expect(el.style.width).toBe("");
    expect(el.style.height).toBe("");
    expect(el.style.backgroundImage).toContain("gradient");
  });

  it("un tamaño 0×0 heredado tampoco colapsa la vista previa", () => {
    render(<MiniaturaFondo set={FONDOS_OFICIALES[1].set} size={{ w: 0, h: 0 }} modo="imagen" ariaLabel="y" />);
    expect(screen.getByRole("img", { name: "y" }).style.width).toBe("");
  });

  it("la rejilla pinta una vista previa por opción más la grande, con el elegido marcado", () => {
    render(<ElegirFondoInicial />);
    const total = 1 + FONDOS_OFICIALES.length + CATALOGO_FONDOS.length;
    expect(document.querySelectorAll("[data-vista-previa='fondo']").length).toBe(total + 1);
    expect(screen.getByRole("button", { name: "Fondo actual, elegido" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText(/Spline|motor base/i)).toBeNull();
  });
});
