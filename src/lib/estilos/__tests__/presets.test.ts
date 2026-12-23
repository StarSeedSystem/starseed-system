import { describe, expect, it } from "vitest";
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";
import { DEFAULT_DASHBOARD_TEMPLATES } from "@/components/dashboard/dashboard-defaults";
import { WIDGET_MANIFEST } from "@/components/dashboard/widget-manifest";
import { localizarPredeterminada } from "@/components/dashboard/pestanas/migracion";
import { plantillaDeSerie } from "@/lib/dock/iconos/plantillas-serie";
import { conInicio, inicioIntacto, type Tableros } from "../inicio-preset";
import { PRESETS_INICIO, presetPorId } from "../presets-inicio";
import { estiloDeFabrica } from "@/lib/widgets/estilos/catalogo";
import { estiloMenuDeSerie } from "../menus/catalogo";
import { resolverTono, resolverTransparencia } from "../material/material";
import { normalizarSeleccion, parcheSeleccion } from "../seleccion";

const base = DEFAULT_DASHBOARD_TEMPLATES.find((t) => t.isDefault) ?? DEFAULT_DASHBOARD_TEMPLATES[0];
let n = 0;
const deps = { uuid: () => `id-${++n}`, ahora: "2026-12-22T00:00:00.000Z" };
const inicioDe = (t: Tableros) => {
  const d = localizarPredeterminada(t.dashboards, base) as Tableros["dashboards"][number] | undefined;
  if (!d) throw new Error("sin Inicio");
  return { d, w: t.widgets[d.id] };
};
const tipos = (w: DashboardWidget[]) => w.map((x) => x.widget_type);
const calma = presetPorId("calma")!;
const neon = presetPorId("neon")!;
const rutas = (o: unknown, p = ""): string[] => (o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => rutas(v, `${p}.${k}`)) : [p]);

describe("presets de la guía", () => {
  it("son cinco, distintos entre sí, y todos rellenan los mismos campos", () => {
    expect(PRESETS_INICIO).toHaveLength(5);
    for (const campo of ["id", "nombre", "para"] as const) expect(new Set(PRESETS_INICIO.map((p) => p[campo])).size).toBe(5);
    for (const p of PRESETS_INICIO) expect(rutas(p.config).sort()).toEqual(rutas(calma.config).sort());
  });

  it("sus ids de estilo son válidos y siempre hay una plantilla de iconos instalada", () => {
    for (const p of PRESETS_INICIO) {
      expect(normalizarSeleccion(p.estilos)).toEqual(p.estilos);
      expect(plantillaDeSerie(p.iconos.plantilla) ?? plantillaDeSerie(p.iconos.respaldo)).toBeTruthy();
      for (const tipo of Object.keys(p.estilos.widgets?.porTipo ?? {})) expect(p.inicio.map((w) => w.type)).toContain(tipo);
    }
  });

  it.each(PRESETS_INICIO.map((p) => [p.id, p] as const))("el Inicio de %s llena las 12 columnas sin solaparse y respeta los mínimos", (_id, p) => {
    const celdas = new Set<string>();
    for (const w of p.inicio) {
      const m = WIDGET_MANIFEST[w.type];
      expect(m, w.type).toBeTruthy();
      expect(w.w, w.type).toBeGreaterThanOrEqual(m!.minW);
      expect(w.h, w.type).toBeGreaterThanOrEqual(m!.minH);
      for (let x = w.x; x < w.x + w.w; x++) for (let y = w.y; y < w.y + w.h; y++) {
        expect(celdas.has(`${x},${y}`), `${w.type} en ${x},${y}`).toBe(false);
        celdas.add(`${x},${y}`);
      }
    }
    expect(celdas.size).toBe(12 * Math.max(...p.inicio.map((w) => w.y + w.h)));
  });
});

describe("Inicio de un preset", () => {
  const nueva = conInicio({ dashboards: [], widgets: {} }, calma, deps);

  it("una cuenta nueva recibe todas las pestañas, con el Inicio del preset", () => {
    expect(nueva.aplicado).toBe(true);
    expect(nueva.dashboards.length).toBe(DEFAULT_DASHBOARD_TEMPLATES.length);
    expect(tipos(inicioDe(nueva).w)).toEqual(calma.inicio.map((w) => w.type));
  });

  it("un Inicio sin tocar pasa de un preset a otro y vuelve al de fábrica", () => {
    const otra = conInicio(nueva, neon, deps);
    expect(tipos(inicioDe(otra).w)).toEqual(neon.inicio.map((w) => w.type));
    const { d, w } = inicioDe(conInicio(otra, null, deps));
    expect(tipos(w)).toEqual(base.widgets.map((x) => x.type));
    expect(d.preset).toBeUndefined();
    expect(inicioIntacto(d, w)).toBe(true);
  });

  it("un Inicio que la persona cambió se conserva, salvo que pida los widgets del preset", () => {
    const { d, w } = inicioDe(nueva);
    const editada: Tableros = { ...nueva, widgets: { ...nueva.widgets, [d.id]: w.slice(1) } };
    const r = conInicio(editada, neon, deps);
    expect(r.aplicado).toBe(false);
    expect(r.widgets).toEqual(editada.widgets);
    expect(tipos(inicioDe(conInicio(editada, neon, deps, true)).w)).toEqual(neon.inicio.map((x) => x.type));
  });

  it("no resucita el Inicio que la persona borró", () => {
    const { d } = inicioDe(nueva);
    const sin: Tableros = { dashboards: nueva.dashboards.filter((x) => x.id !== d.id), widgets: nueva.widgets };
    expect(conInicio(sin, neon, deps).aplicado).toBe(false);
    expect(conInicio(sin, neon, deps, true).aplicado).toBe(true);
  });
});

it("cada estilo que nombra un preset existe en el catálogo de su área", () => {
  for (const p of PRESETS_INICIO) {
    const { widgets, menus, material } = p.estilos;
    for (const id of [widgets?.porDefecto, ...Object.values(widgets?.porTipo ?? {})]) if (id) expect(estiloDeFabrica(id), `${p.id}: widget ${id}`).toBeTruthy();
    for (const id of [menus?.todos, ...Object.values(menus?.porOrilla ?? {})]) if (id) expect(estiloMenuDeSerie(id), `${p.id}: menú ${id}`).toBeTruthy();
    const [transparencia, oscuro, claro] = (material ?? "").split(":");
    expect(resolverTransparencia(transparencia), `${p.id}: ${transparencia}`).toBeTruthy();
    expect(resolverTono("oscuro", oscuro), `${p.id}: ${oscuro}`).toBeTruthy();
    expect(resolverTono("claro", claro), `${p.id}: ${claro}`).toBeTruthy();
    expect(plantillaDeSerie(p.iconos.plantilla), `${p.id}: iconos`).toBeTruthy();
  }
});

it("cambiar de preset apaga los estilos por tipo del anterior", () => {
  const p = parcheSeleccion(calma.estilos, neon.estilos) as { widgets: { porTipo: Record<string, unknown> }; menus: Record<string, unknown> };
  expect(p.widgets.porTipo).toMatchObject({ WELLNESS: undefined, MUSIC_PLAYER: "synthwave" });
  expect("WELLNESS" in p.widgets.porTipo).toBe(true);
  expect(p.menus.todos).toBe("menu-neon");
});
