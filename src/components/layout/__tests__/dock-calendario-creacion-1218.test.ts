// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { DOCK_PRESETS, loadDockConfig } from "../dock-config";
import { DOCK_STORAGE_KEY, DOCK_DEFAULTS_VERSION, parseDockPayload } from "@/lib/dock/dock-defaults";

describe("dock · calendario y creación", () => {
  beforeEach(() => window.localStorage.clear());

  it("el preset 'sincrometro' ha sido renombrado a 'calendario' con path '/calendario' y enabled: true", () => {
    const calendario = DOCK_PRESETS.find((p) => p.id === "calendario");
    expect(calendario).toBeDefined();
    expect(calendario?.label).toBe("Calendario");
    expect(calendario?.path).toBe("/calendario");
    expect(calendario?.enabled).toBe(true);
  });

  it("el preset 'creacion' Centro de Creación está presente con path '/crear' y enabled: true", () => {
    const creacion = DOCK_PRESETS.find((p) => p.id === "creacion");
    expect(creacion).toBeDefined();
    expect(creacion?.label).toBe("Centro de Creación");
    expect(creacion?.path).toBe("/crear");
    expect(creacion?.enabled).toBe(true);
    expect(creacion?.iconKey).toBe("Sparkles");
  });

  it("dock guardado con sincrometro antiguo lo renombra a calendario al cargar", () => {
    const sincrometro = { id: "sincrometro", label: "Sincrómetro", iconKey: "CalendarClock", path: "/hub?tab=calendar", color: "amber", enabled: false, origin: "preset" };
    window.localStorage.clear();
    window.localStorage.setItem(DOCK_STORAGE_KEY, JSON.stringify([sincrometro]));
    const cargado = loadDockConfig();
    expect(cargado.some((i) => i.id === "calendario" && i.enabled)).toBe(true);
    expect(cargado.some((i) => i.id === "sincrometro")).toBe(false);
    const { items } = parseDockPayload(window.localStorage.getItem(DOCK_STORAGE_KEY));
    expect(items).not.toBeNull();
    expect(items!.some((i) => i.id === "calendario")).toBe(true);
  });

  it("sin dock guardado calendario y creacion aparecen por defecto", () => {
    const cargado = loadDockConfig();
    expect(cargado.some((i) => i.id === "calendario" && i.enabled)).toBe(true);
    expect(cargado.some((i) => i.id === "creacion" && i.enabled)).toBe(true);
  });
});