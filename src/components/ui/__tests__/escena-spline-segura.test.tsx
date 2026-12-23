// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EscenaSplineSegura } from "../escena-spline-segura";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("una escena que no carga deja el resto en pie y vuelve sola cuando hay red", () => {
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  let hayRed = false;
  const Escena = () => {
    if (!hayRed) throw new TypeError("Failed to fetch");
    return <p>escena</p>;
  };
  render(
    <div>
      <p>sistema</p>
      <EscenaSplineSegura respaldo={<p>fondo</p>}><Escena /></EscenaSplineSegura>
    </div>,
  );
  expect(screen.getByText("sistema")).toBeTruthy();
  expect(screen.getByText("fondo")).toBeTruthy();
  hayRed = true;
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(screen.getByText("escena")).toBeTruthy();
});
