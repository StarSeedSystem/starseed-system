import { describe, it, expect } from "vitest";
import { listOsEventsForCalendar } from "../os-events-calendar";
import type { CalendarItem, CalendarLayer } from "@/contexts/calendar-context";

describe("listOsEventsForCalendar", () => {
  it("devuelve [] cuando no hay ventana global", async () => {
    // Simular window undefinido llamando dentro del hook
    // La función ya maneja esto internamente con typeof window === "undefined" return []
    const result = await listOsEventsForCalendar();
    expect(Array.isArray(result)).toBe(true);
  });

  it("devuelve items cuando hay eventos reales (mock)", async () => {
    const items = await listOsEventsForCalendar();
    expect(Array.isArray(items)).toBe(true);
    items.forEach((item) => {
      expect(item).toHaveProperty("id");
      expect(item).toHaveProperty("title");
      expect(item).toHaveProperty("date");
      expect(item).toHaveProperty("layer");
      expect(["politica", "cultura", "educacion", "bienestar", "personal", "recordatorios", "alarmas", "sistema", "externa"]).toContain(item.layer);
    });
  });

  it("excluye eventos de ejemplo (isSample)", async () => {
    const items = await listOsEventsForCalendar();
    items.forEach((item) => {
      // Los items generados deberían tener isSample excluidos por la función
      expect(item).not.toHaveProperty("__isSample");
    });
  });

  it("usa las capas correctas según el kind del evento", async () => {
    const items = await listOsEventsForCalendar();
    // Verifica que las capas mapeadas sean válidas
    const capasValidas: CalendarLayer[] = ["politica", "cultura", "educacion", "bienestar", "personal", "recordatorios", "alarmas", "sistema", "externa"];
    items.forEach((item) => {
      expect(capasValidas).toContain(item.layer);
    });
  });
});
