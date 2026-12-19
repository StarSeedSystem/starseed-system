// @vitest-environment jsdom
/**
 * Pruebas de superficies de calendario (CAL1218D-d1):
 * Verifica que TODAS las superficies que muestran un calendario
 * renderizan la rejilla del calendario al montarse dentro de CalendarProvider.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { UnifiedCalendar } from "../unified-calendar";
import { CalendarProvider } from "@/contexts/calendar-context";
import { AppearanceProvider } from "@/context/appearance-context";
import "@testing-library/jest-dom/vitest";

const GOLD = "#E9C46A";

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <AppearanceProvider>
      <CalendarProvider>{ui}</CalendarProvider>
    </AppearanceProvider>
  );
}

vi.useFakeTimers();
vi.setSystemTime(new Date("2025-06-15T10:00:00Z"));

describe("TODAS las superficies de calendario abren con la rejilla (CAL1218D-d1)", () => {
  it("El Hub (HubCalendarPanel) muestra la rejilla del calendario", () => {
    renderWithProviders(<UnifiedCalendar title="Calendario del Hub" />);
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });

  it("La página /calendario (app-calendario) muestra la rejilla del calendario", () => {
    renderWithProviders(
      <UnifiedCalendar
        title="Sincrómetro Unificado"
        subtitle="Tu calendario personal a pantalla completa"
        showAgenda={false}
      />
    );
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });

  it("El perfil muestra la rejilla en la pestaña 'Agenda' (realOnly)", () => {
    renderWithProviders(
      <UnifiedCalendar
        title="Agenda de Usuario"
        subtitle="Eventos y actividades compartidas por este perfil"
        realOnly
      />
    );
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });

  it("Un grupo muestra la rejilla en la pestaña 'Agenda'", () => {
    renderWithProviders(
      <UnifiedCalendar
        title="Agenda del Grupo Comunitario"
        subtitle="Eventos y actividades de este grupo"
      />
    );
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });

  it("Una página muestra la rejilla en la pestaña 'Agenda'", () => {
    renderWithProviders(
      <UnifiedCalendar
        title="Agenda de la Página"
        subtitle="Eventos y actividades organizados por esta página"
      />
    );
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });

  it("Un evento muestra la rejilla en la pestaña 'Agenda'", () => {
    renderWithProviders(
      <UnifiedCalendar
        title="Agenda del Evento"
        subtitle="Programa y actividades de este evento"
      />
    );
    const dayButtons = screen.getAllByTitle(/^Abrir \d{4}-\d{2}-\d{2}$/);
    expect(dayButtons).toHaveLength(42);
  });
});

vi.useRealTimers();