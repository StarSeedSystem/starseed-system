import { render, screen, cleanup } from "@testing-library/react";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import "@testing-library/jest-dom/vitest";
import { PackageReviews } from "@/components/library/package-store";
import { RATINGS_KEY, AUTOR_LOCAL } from "@/lib/library/ratings";

const INSTALLED_KEY = "starseed.library.installed.v1";

function guardarValoracion(version: string, stars: number, texto: string): void {
  window.localStorage.setItem(INSTALLED_KEY, JSON.stringify({ p1: { installedAt: 1, version, kind: "app" } }));
  window.localStorage.setItem(
    RATINGS_KEY,
    JSON.stringify({ p1: { stars, ratedAt: 1000, texto, autor: AUTOR_LOCAL } }),
  );
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("PackageReviews · reseñas por versión", () => {
  it("sin reseñas lo dice tal cual, sin inventar media", () => {
    render(<PackageReviews pkgId="p1" version="1.0.0" />);
    expect(screen.getByText("sin reseñas")).toBeInTheDocument();
    expect(screen.getByText("sin reseñas en total")).toBeInTheDocument();
  });

  it("muestra tu reseña de la versión instalada y su media", () => {
    guardarValoracion("1.0.0", 4, "Va bien");
    render(<PackageReviews pkgId="p1" version="1.0.0" versionInstalada="1.0.0" />);
    expect(screen.getByText("4.0/5 · 1")).toBeInTheDocument();
    expect(screen.getByText("Tú")).toBeInTheDocument();
    expect(screen.getByText("Va bien")).toBeInTheDocument();
  });

  it("avisa cuando tu reseña es de otra versión instalada", () => {
    guardarValoracion("1.0.0", 5, "La que tengo");
    render(<PackageReviews pkgId="p1" version="2.0.0" versionInstalada="1.0.0" />);
    expect(screen.getByText(/versión instalada v1.0.0/)).toBeInTheDocument();
  });
});
