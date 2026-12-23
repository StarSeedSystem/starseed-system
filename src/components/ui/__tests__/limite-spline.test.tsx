// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { LimiteSpline } from "../limite-spline";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("una escena que no carga deja el resto en pie y vuelve sola al minuto, sin evento «online»", () => {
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
      <LimiteSpline><Escena /></LimiteSpline>
    </div>,
  );
  expect(screen.getByText("sistema")).toBeTruthy();
  expect(screen.queryByText("escena")).toBeNull();
  hayRed = true;
  act(() => { vi.advanceTimersByTime(60_000); });
  expect(screen.getByText("escena")).toBeTruthy();
});
