import { describe, expect, it } from "vitest";
import {
  DOCK_DEFAULTS_VERSION,
  DOCK_DEFAULT_ON_IDS,
  normalizeDockState,
} from "@/lib/dock/dock-defaults";
import { accionesRapidasDe, tieneAccionesPropias } from "@/lib/dock/acciones-rapidas";

const viejo = {
  defaultsVersion: 24,
  items: [
    { id: "dashboard", enabled: true },
    { id: "senales", enabled: false },
    { id: "protomolecula", enabled: true },
  ],
};

describe("Multiverso 5D en el dock", () => {
  it("está entre los predeterminados garantizados", () => {
    expect(DOCK_DEFAULT_ON_IDS).toContain("multiverso");
    expect(DOCK_DEFAULTS_VERSION).toBeGreaterThanOrEqual(25);
  });

  it("migra una configuración v24: lo añade al final sin reordenar ni quitar", () => {
    const r = normalizeDockState(viejo);
    expect(r.changed).toBe(true);
    expect(r.payload.defaultsVersion).toBe(DOCK_DEFAULTS_VERSION);
    const ids = r.payload.items.map((i) => i.id);
    expect(ids.slice(0, 3)).toEqual(["dashboard", "senales", "protomolecula"]);
    const m = r.payload.items.find((i) => i.id === "multiverso");
    expect(m).toMatchObject({ enabled: true, path: "/multiverso", label: "Multiverso 5D" });
    expect(ids.filter((i) => i === "multiverso")).toHaveLength(1);
  });

  it("lo enciende si estaba apagado en una versión vieja", () => {
    const r = normalizeDockState({ defaultsVersion: 24, items: [{ id: "multiverso", enabled: false }] });
    expect(r.payload.items.find((i) => i.id === "multiverso")?.enabled).toBe(true);
  });

  it("ya al día: respeta que la persona lo apagara y no vuelve a migrar", () => {
    const hecho = normalizeDockState(viejo).payload;
    const apagado = {
      ...hecho,
      items: hecho.items.map((i) => (i.id === "multiverso" ? { ...i, enabled: false } : i)),
    };
    const r = normalizeDockState(apagado);
    expect(r.changed).toBe(false);
    expect(r.payload.items.find((i) => i.id === "multiverso")?.enabled).toBe(false);
  });

  it("es idempotente", () => {
    const una = normalizeDockState(viejo).payload;
    const dos = normalizeDockState(una);
    expect(dos.changed).toBe(false);
    expect(dos.payload).toEqual(una);
  });
});

describe("acciones rápidas de Multiverso 5D", () => {
  it("tiene catálogo propio con 2–5 acciones, la primera abre /multiverso", () => {
    expect(tieneAccionesPropias("multiverso")).toBe(true);
    const a = accionesRapidasDe("multiverso");
    expect(a.length).toBeGreaterThanOrEqual(2);
    expect(a.length).toBeLessThanOrEqual(5);
    expect(a[0].destino).toEqual({ tipo: "ruta", ruta: "/multiverso" });
  });
});
