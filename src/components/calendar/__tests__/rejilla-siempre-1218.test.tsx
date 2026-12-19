// @vitest-environment jsdom
/**
 * Pruebas de robustez del calendario (CAL1218B §1):
 * - Sin proveedor: la rejilla convencional (42 celdas) se dibuja.
 * - Con proveedor de modo raro (simulado): la rejilla convencional se dibuja.
 * - El selector marca como activo el modo normalizado.
 */
import { render, screen, act } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { UnifiedCalendar } from "../unified-calendar";
import { SincrometroModeSwitcher } from "../sincrometro-mode-switcher";
import { CalendarProvider } from "@/contexts/calendar-context";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

// Helper para renderizar con AppearanceProvider
function renderWithProviders(ui: React.ReactElement) {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
}

describe("UnifiedCalendar — rejilla siempre (CAL1218B)", () => {
  it("sin proveedor dibuja 42 botones de día con título 'Abrir AAAA-MM-DD'", () => {
    renderWithProviders(<UnifiedCalendar />);
    // Los botones de día tienen title="Abrir YYYY-MM-DD"
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });

  it("con proveedor sin modo guardado (fallback 'off') dibuja 42 botones de día", () => {
    // El CalendarProvider usa localStorage; sin valor guardado, el modo es 'off'
    // pero la normalización debería mostrar la rejilla convencional
    renderWithProviders(
      <CalendarProvider>
        <UnifiedCalendar />
      </CalendarProvider>
    );
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });
});

describe("SincrometroModeSwitcher — modo activo normalizado (CAL1218B)", () => {
  beforeEach(() => {
    // Limpia localStorage antes de cada test
    vi.spyOn(Storage.prototype, "getItem").mockImplementation((key) => {
      if (key === "starseed.sincrometro.mode.v1") return null;
      return null;
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {});
  });

  it("sin proveedor marca 'Convencional' como activo", () => {
    renderWithProviders(<SincrometroModeSwitcher />);
    const conventionalButton = screen.getByRole("tab", { name: /Convencional/, selected: true });
    expect(conventionalButton).toBeInTheDocument();
  });

  it("con proveedor sin modo guardado marca 'Convencional' como activo", () => {
    renderWithProviders(
      <CalendarProvider>
        <SincrometroModeSwitcher />
      </CalendarProvider>
    );
    const conventionalButton = screen.getByRole("tab", { name: /Convencional/, selected: true });
    expect(conventionalButton).toBeInTheDocument();
  });

  it("con proveedor modo 'astrologico' marca 'Astrológico' como activo", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation((key) => {
      if (key === "starseed.sincrometro.mode.v1") return "astrologico";
      return null;
    });
    renderWithProviders(
      <CalendarProvider>
        <SincrometroModeSwitcher />
      </CalendarProvider>
    );
    const astroButton = screen.getByRole("tab", { name: /Astrológico/, selected: true });
    expect(astroButton).toBeInTheDocument();
  });

  it("con proveedor modo 'lunar' marca 'Lunar' como activo", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation((key) => {
      if (key === "starseed.sincrometro.mode.v1") return "lunar";
      return null;
    });
    renderWithProviders(
      <CalendarProvider>
        <SincrometroModeSwitcher />
      </CalendarProvider>
    );
    const lunarButton = screen.getByRole("tab", { name: /Lunar/, selected: true });
    expect(lunarButton).toBeInTheDocument();
  });
});
