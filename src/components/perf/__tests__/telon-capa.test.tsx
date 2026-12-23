// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({ background: {} as Record<string, unknown> }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: estado }) }));

import { PerfStaticBackdrop } from "@/components/perf/perf-gate";

const telones = (background: Record<string, unknown>) => {
  estado.background = background;
  const { container } = render(<PerfStaticBackdrop />);
  return [...container.querySelectorAll<HTMLElement>("[data-telon]")].map((e) => [e.dataset.telon, e.style.opacity]);
};

afterEach(cleanup);

describe("capa delante del fondo", () => {
  it("el diseño actual no cambia si nadie toca el nivelador", () => {
    expect(telones({ type: "spline" })).toEqual([["base", "1"]]);
  });

  it("al bajarla deja ver la escena y conserva un respaldo detrás", () => {
    expect(telones({ type: "spline", capa: { opacidad: 0.4 } })).toEqual([["fondo", ""], ["base", "0.4"]]);
  });

  it("los demás fondos solo llevan velo y textura si se piden", () => {
    expect(telones({ type: "living" })).toEqual([["detras", ""]]);
    expect(telones({ type: "gradient", value: "red", capa: { velo: 0.3, textura: "lino", texturaFuerza: 1 } }))
      .toEqual([["elegido", ""], ["velo", "0.3"], ["textura", "0.5"]]);
  });
});
