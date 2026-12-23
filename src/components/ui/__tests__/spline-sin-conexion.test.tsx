// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const red = vi.hoisted(() => ({ caida: true }));
vi.mock("@splinetool/react-spline", () => ({
  default: () => {
    if (red.caida) throw new TypeError("Failed to fetch");
    return <div data-testid="escena" />;
  },
}));

import { SplineBackground } from "@/components/ui/SplineBackground";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("fondo Spline sin conexión", () => {
  it("no tumba el resto del OS y vuelve al recuperar internet", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(<><SplineBackground url="https://ejemplo.test/escena" /><p>Inicio</p></>);
    expect(screen.getByText("Inicio")).toBeTruthy();
    expect(screen.queryByTestId("escena")).toBeNull();

    red.caida = false;
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(screen.getByTestId("escena")).toBeTruthy();
  });
});
