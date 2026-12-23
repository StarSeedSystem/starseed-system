/**
 * Lecturas y escrituras de los presets del final de la guía (PRE1222): los tableros (mismas claves y mismo aviso que
 * `dashboard-layout.tsx`) y el «antes», que permite volver a como estaba todo antes de probar un preset.
 *
 * El «antes» es de este aparato: no viaja con la cuenta. Sin él, volver al diseño actual usa la apariencia de fábrica.
 */
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";
import type { PerfilIconos } from "@/lib/dock/iconos/modelo";
import type { SeleccionEstilos } from "./seleccion";
import type { ConfigPreset, CursorTema } from "./presets-inicio";
import type { TableroDePreset, Tableros } from "./inicio-preset";

const CLAVE_TABLEROS = "starseed_dashboards";
const CLAVE_WIDGETS = "starseed_widgets";
const CLAVE_INICIADOS = "starseed_dashboards_initialized";
export const CLAVE_ANTES = "starseed.estilos.antes.v1";

export interface EstadoAnterior {
  v: 1;
  config: ConfigPreset;
  estilos: SeleccionEstilos;
  /** Modo claro/oscuro que tenía elegido. */
  tema: string;
  /** Tema de catálogo que tenía aplicado, si había. */
  temaCatalogo: { id: string; mode: string } | null;
  iconos: PerfilIconos;
  cursor: CursorTema;
  /** Su Inicio, tal cual (null = aún no había tableros). */
  inicio: { tablero: TableroDePreset; widgets: DashboardWidget[] } | null;
}

function leer(clave: string): unknown {
  try { return JSON.parse(window.localStorage.getItem(clave) ?? "null"); } catch { return null; }
}

export function leerTableros(): Tableros {
  const d = leer(CLAVE_TABLEROS);
  const w = leer(CLAVE_WIDGETS);
  return {
    dashboards: Array.isArray(d) ? (d as TableroDePreset[]) : [],
    widgets: w && typeof w === "object" && !Array.isArray(w) ? (w as Tableros["widgets"]) : {},
  };
}

/** Guarda los tableros y avisa a los que estén abiertos, también en otras pestañas. `false` si no hay sitio. */
export function guardarTableros(t: Tableros): boolean {
  try {
    window.localStorage.setItem(CLAVE_WIDGETS, JSON.stringify(t.widgets));
    window.localStorage.setItem(CLAVE_TABLEROS, JSON.stringify(t.dashboards));
    window.localStorage.setItem(CLAVE_INICIADOS, "true");
  } catch { return false; }
  if (typeof BroadcastChannel !== "undefined") {
    const canal = new BroadcastChannel("starseed-dashboard");
    canal.postMessage({ type: "data:changed", scope: "widgets", at: Date.now() });
    canal.postMessage({ type: "data:changed", scope: "dashboards", at: Date.now() });
    canal.close();
  }
  return true;
}

export function leerAntes(): EstadoAnterior | null {
  const a = leer(CLAVE_ANTES) as EstadoAnterior | null;
  return a?.v === 1 && a.config ? a : null;
}

export function guardarAntes(a: EstadoAnterior | null): void {
  try {
    if (a) window.localStorage.setItem(CLAVE_ANTES, JSON.stringify(a));
    else window.localStorage.removeItem(CLAVE_ANTES);
  } catch { /* sin sitio: se vuelve a la apariencia de fábrica */ }
}
