/** @vitest-environment jsdom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { RegistroDeRutas } from "../registro-de-rutas";

const ruta = vi.hoisted(() => ({ pathname: "/", busqueda: "" }));
vi.mock("next/navigation", () => ({
  usePathname: () => ruta.pathname,
  useSearchParams: () => new URLSearchParams(ruta.busqueda),
}));

describe("RegistroDeRutas (SUP1219E)", () => {
  beforeEach(() => Object.assign(ruta, { pathname: "/", busqueda: "" }));

  it("apunta la primera ruta y cada cambio, también el de la búsqueda, sin repetir", () => {
    const historial = { registrar: vi.fn() };
    const { rerender, container } = render(<RegistroDeRutas historial={historial} />);
    rerender(<RegistroDeRutas historial={historial} />);
    Object.assign(ruta, { pathname: "/hub", busqueda: "tab=calendar" });
    rerender(<RegistroDeRutas historial={historial} />);
    Object.assign(ruta, { busqueda: "tab=notas" });
    rerender(<RegistroDeRutas historial={historial} />);

    expect(historial.registrar.mock.calls.map(([a]) => [a.tipo, a.etiqueta, a.datos.ruta])).toEqual([
      ["ruta", "Inicio", "/"],
      ["ruta", "/hub", "/hub?tab=calendar"],
      ["ruta", "/hub", "/hub?tab=notas"],
    ]);
    expect(container.innerHTML).toBe("");
  });
});
