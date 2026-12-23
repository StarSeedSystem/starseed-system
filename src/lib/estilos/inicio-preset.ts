/**
 * El Inicio de un preset (PRE1222): pone sus widgets en la pestaña «Inicio» sin destruir lo de la persona.
 *
 *  · Cuenta nueva (sin tableros): siembra todas las pestañas de fábrica, con el Inicio del preset.
 *  · Inicio intacto (de fábrica o de otro preset, sin tocar): cambia al del preset.
 *  · Inicio que la persona cambió: se conserva tal cual, salvo que lo pida (`forzar`).
 *
 * La pestaña queda marcada con la huella vacía: las renovaciones de los predeterminados la tratan como editada (la
 * conservan y solo ofrecen el diseño nuevo) y la limpieza de duplicadas nunca la borra.
 */
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";
import { DEFAULT_DASHBOARD_TEMPLATES, type DefaultDashboardTemplate } from "@/components/dashboard/dashboard-defaults";
import {
  VERSION_PREDETERMINADOS, estadoPestana, generarPredeterminados, huellaWidgets, localizarPredeterminada, sembrarPestana, sembrarWidgets,
  type Dependencias, type TableroMarcado,
} from "@/components/dashboard/pestanas/migracion";
import { plantillaInicio, type PresetInicio } from "./presets-inicio";

/** Campo aditivo del tablero: qué preset sembró sus widgets y cómo estaban recién puestos. */
export type TableroDePreset = TableroMarcado & { preset?: { id: string; huella: string } };

export interface Tableros {
  dashboards: TableroDePreset[];
  widgets: Record<string, DashboardWidget[]>;
}

export interface ResultadoInicio extends Tableros {
  /** false = el Inicio lo había cambiado la persona y se conservó. */
  aplicado: boolean;
}

function plantillaBase(): DefaultDashboardTemplate {
  const t = DEFAULT_DASHBOARD_TEMPLATES.find((x) => x.isDefault) ?? DEFAULT_DASHBOARD_TEMPLATES[0];
  if (!t) throw new Error("No hay plantilla de Inicio");
  return t;
}

/** Los widgets siguen como los dejó la fábrica o un preset: cambiarlos no pierde nada de la persona. */
export function inicioIntacto(d: TableroDePreset, widgets: readonly DashboardWidget[]): boolean {
  const huella = huellaWidgets(widgets);
  if (d.preset) return d.preset.huella === huella;
  if (d.plantilla) return d.plantilla.huella === huella;
  return estadoPestana(d, widgets) === "intacta";
}

/** Pone el Inicio del preset (o el de fábrica con `null`). No modifica la entrada. */
export function conInicio(e: Tableros, preset: PresetInicio | null, deps: Dependencias, forzar = false): ResultadoInicio {
  const base = plantillaBase();
  const t = preset ? plantillaInicio(base, preset) : base;
  const vacio = e.dashboards.length === 0;
  const dashboards: TableroDePreset[] = vacio ? [] : e.dashboards.map((d) => ({ ...d }));
  const widgets = { ...e.widgets };
  if (vacio) {
    const g = generarPredeterminados(DEFAULT_DASHBOARD_TEMPLATES, deps);
    dashboards.push(...g.dashboards);
    Object.assign(widgets, g.widgets);
  }
  let d: TableroDePreset | undefined = localizarPredeterminada(dashboards, base);
  if (!d) {
    // Borró su Inicio: solo se vuelve a poner si lo pide.
    if (!forzar) return { ...e, aplicado: false };
    const s = sembrarPestana(base, deps);
    dashboards.unshift(s.dashboard);
    widgets[s.dashboard.id] = s.widgets;
    d = s.dashboard;
  }
  const id = d.id;
  const actuales = widgets[id] ?? [];
  if (!forzar && !inicioIntacto(d, actuales)) return { ...e, aplicado: false };
  const nuevos = sembrarWidgets(t, id, deps, actuales);
  const huella = huellaWidgets(nuevos);
  const { preset: _anterior, ...resto } = d;
  const marcado: TableroDePreset = {
    ...resto,
    updated_at: deps.ahora,
    plantilla: { cat: base.categoryId, v: VERSION_PREDETERMINADOS, huella: preset ? "" : huella },
    ...(preset ? { preset: { id: preset.id, huella } } : {}),
  };
  widgets[id] = nuevos;
  return { dashboards: dashboards.map((x) => (x.id === id ? marcado : x)), widgets, aplicado: true };
}
