import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { ResenasResumen } from "../package-store";
import { RATINGS_KEY } from "@/lib/library/ratings";

describe("ResenasResumen", () => {
  beforeEach(() => window.localStorage.clear());

  it("dice «Sin reseñas» si no hay ninguna", () => {
    render(<ResenasResumen pkgId="x" version="1.0.0" />);
    expect(screen.getByText("Sin reseñas")).toBeTruthy();
  });

  it("muestra la media de la versión", () => {
    window.localStorage.setItem(
      RATINGS_KEY,
      JSON.stringify({ x: { stars: 4, ratedAt: 1, version: "1.0.0" } }),
    );
    render(<ResenasResumen pkgId="x" version="1.0.0" />);
    expect(screen.getByTestId("resenas-resumen").textContent).toContain("Versión 1.0.0: 4/5");
  });
});
