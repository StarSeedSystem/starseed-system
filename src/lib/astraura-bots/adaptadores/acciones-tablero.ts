"use client";

/**
 * Bots de Astraura · acciones sobre TABLEROS y ESCRITORIOS (BOT0102 · architecture/astraura-bots.md §6).
 * PRECONDICIÓN: la acción ya pasó `validarAccion` + `decidirAccion` y el bucle. Aquí solo se traduce a los almacenes
 * que ya usa el OS (`puertosDelOs().tableros` y `desktop-store`) y se devuelve el `previo` con el que se deshace.
 * Nada se improvisa: un id que no existe se dice, y si no cambió nada se dice también.
 */
import type { WidgetTablero } from "@/lib/genesis/aplicar";
import { puertosDelOs } from "@/lib/genesis/puertos-os";
import { WIDGETS_VETADOS } from "@/lib/genesis/operaciones";
import {
  autoArrangeIcons, clearTiling, moveIcon, moveIconToPage, readDesktopsSnapshot, renameDesktop, setDesktopView,
  setWindowRect, sortIcons, tileWindows, type DesktopSortMode, type TileMode,
} from "@/components/desktop/desktop-store";
import { resolveWidgetType } from "@/lib/aurora/actions";
import type { AccionBot } from "../acciones";
import type { ResultadoEjecucion } from "./ejecutor-acciones";

const COLUMNAS = 12;
const ALTO_MAX = 40;
const LS_TABLEROS = "starseed_dashboards";

const f = (motivo: string): ResultadoEjecucion => ({ ok: false, previo: {}, motivo });
const objeto = (v: unknown): Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const num = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const acotar = (v: number, min: number, max: number): number => Math.min(Math.max(min, max), Math.max(min, v));

/** Copias exactas de lo que un bot quitó en esta sesión: el deshacer repone el widget tal como estaba. */
const quitados = new Map<string, { tablero: string; widget: WidgetTablero }>();
const MAX_COPIAS = 30;

type Tableros = ReturnType<typeof puertosDelOs>["tableros"];

/** Acepta el id del tablero o «principal» (el que abre el Dashboard). */
function buscarTablero(t: Tableros, pedido: unknown) {
  const lista = t.listar();
  if (pedido === "principal" || pedido === "activo") return lista.find((x) => x.principal) ?? lista[0] ?? null;
  return lista.find((x) => x.id === pedido) ?? null;
}

function buscarWidget(t: Tableros, id: unknown) {
  for (const tablero of t.listar()) {
    const widgets = t.leerWidgets(tablero.id);
    const widget = widgets.find((w) => w.id === id);
    if (widget) return { tablero, widgets, widget };
  }
  return null;
}

/** Caja dentro de la rejilla del tablero, respetando el tamaño mínimo del widget. */
function cajaDe(t: Tableros, w: WidgetTablero, pedido: Record<string, unknown>): WidgetTablero["layout"] {
  const min = t.widgetConocido(w.widget_type);
  const ancho = acotar(Math.round(num(pedido.w) ?? w.layout.w), min?.minW ?? 1, COLUMNAS);
  const alto = acotar(Math.round(num(pedido.h) ?? w.layout.h), min?.minH ?? 1, ALTO_MAX);
  return {
    ...w.layout, w: ancho, h: alto,
    x: acotar(Math.round(num(pedido.x) ?? w.layout.x), 0, COLUMNAS - ancho),
    y: Math.max(0, Math.round(num(pedido.y) ?? w.layout.y)),
  };
}
const soloCaja = (l: WidgetTablero["layout"]) => ({ x: l.x, y: l.y, w: l.w, h: l.h });

export function anadirWidget(args: AccionBot["args"]): ResultadoEjecucion {
  const p = puertosDelOs();
  const ajustes = objeto(args.ajustes);
  const copia = typeof ajustes.restaurar === "string" ? quitados.get(ajustes.restaurar) : undefined;
  if (copia) {
    const actuales = p.tableros.leerWidgets(copia.tablero);
    if (actuales.some((w) => w.id === copia.widget.id)) return f("Ese widget ya está en su tablero.");
    p.tableros.guardarWidgets(copia.tablero, [...actuales, copia.widget]);
    quitados.delete(copia.widget.id);
    return { ok: true, previo: { idCreado: copia.widget.id }, motivo: "Widget repuesto en su sitio." };
  }
  const tipo = resolveWidgetType(String(args.tipo)) ?? String(args.tipo).toUpperCase();
  const conocido = WIDGETS_VETADOS.has(tipo) ? null : p.tableros.widgetConocido(tipo);
  if (!conocido) return f(`No hay ningún widget «${String(args.tipo)}» que un bot pueda añadir.`);
  const tablero = buscarTablero(p.tableros, args.tablero);
  if (!tablero) return f(`No encuentro el tablero «${String(args.tablero)}». Abre el Dashboard una vez si aún no tienes ninguno.`);
  const actuales = p.tableros.leerWidgets(tablero.id);
  const id = p.nuevoId();
  const y = actuales.reduce((m, x) => Math.max(m, (x.layout?.y ?? 0) + (x.layout?.h ?? 0)), 0);
  const nuevo: WidgetTablero = {
    id, dashboard_id: tablero.id, widget_type: tipo,
    layout: { x: 0, y, w: Math.min(COLUMNAS, conocido.w), h: conocido.h, i: id },
    settings: ajustes, created_at: new Date(p.ahora()).toISOString(),
  };
  p.tableros.guardarWidgets(tablero.id, [...actuales, nuevo]);
  return { ok: true, previo: { idCreado: id }, motivo: `${conocido.nombre} añadido a «${tablero.nombre}».` };
}

export function moverWidget(args: AccionBot["args"]): ResultadoEjecucion {
  const t = puertosDelOs().tableros;
  const h = buscarWidget(t, args.id);
  if (!h) return f(`No encuentro el widget «${String(args.id)}» en tus tableros.`);
  const layout = cajaDe(t, h.widget, args);
  const antes = soloCaja(h.widget.layout);
  if (JSON.stringify(soloCaja(layout)) === JSON.stringify(antes)) return f("El widget ya estaba ahí: no cambié nada.");
  t.guardarWidgets(h.tablero.id, h.widgets.map((w) => (w.id === h.widget.id ? { ...w, layout } : w)));
  const nombre = t.widgetConocido(h.widget.widget_type)?.nombre ?? h.widget.widget_type;
  return { ok: true, previo: { valor: antes }, motivo: `${nombre} recolocado en «${h.tablero.nombre}».` };
}

export function quitarWidget(args: AccionBot["args"]): ResultadoEjecucion {
  const t = puertosDelOs().tableros;
  const h = buscarWidget(t, args.id);
  if (!h) return f(`No encuentro el widget «${String(args.id)}» en tus tableros.`);
  quitados.set(h.widget.id, { tablero: h.tablero.id, widget: h.widget });
  if (quitados.size > MAX_COPIAS) quitados.delete(quitados.keys().next().value as string);
  t.guardarWidgets(h.tablero.id, h.widgets.filter((w) => w.id !== h.widget.id));
  const nombre = t.widgetConocido(h.widget.widget_type)?.nombre ?? h.widget.widget_type;
  return {
    ok: true,
    previo: { widget: { tablero: h.tablero.id, tipo: h.widget.widget_type, ajustes: { restaurar: h.widget.id } } },
    motivo: `${nombre} quitado de «${h.tablero.nombre}».`,
  };
}

/** Cambia el nombre en la lista de tableros del aparato y avisa por el canal que escucha el Dashboard. */
function renombrarTablero(id: string, nombre: string): boolean {
  try {
    const lista: unknown = JSON.parse(window.localStorage.getItem(LS_TABLEROS) ?? "[]");
    if (!Array.isArray(lista)) return false;
    window.localStorage.setItem(LS_TABLEROS, JSON.stringify(lista.map((d) => (objeto(d).id === id ? { ...objeto(d), name: nombre } : d))));
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("starseed-dashboard");
      ch.postMessage({ type: "data:changed", scope: "dashboards", at: Date.now() });
      ch.close();
    }
    return true;
  } catch {
    return false;
  }
}

/** Coloca los widgets en filas, en el orden en que se leen, sin huecos ni solapes. */
function enFilas(widgets: readonly WidgetTablero[]): WidgetTablero[] {
  const orden = [...widgets].sort((a, b) => a.layout.y - b.layout.y || a.layout.x - b.layout.x);
  let x = 0, y = 0, altoFila = 0;
  const nuevos = new Map<string, WidgetTablero["layout"]>();
  for (const w of orden) {
    const ancho = Math.min(COLUMNAS, w.layout.w);
    if (x + ancho > COLUMNAS) { x = 0; y += altoFila; altoFila = 0; }
    nuevos.set(w.id, { ...w.layout, x, y, w: ancho });
    x += ancho;
    altoFila = Math.max(altoFila, w.layout.h);
  }
  return widgets.map((w) => ({ ...w, layout: nuevos.get(w.id) ?? w.layout }));
}

/** `cambios`: `{nombre?, ordenar?: "filas", widgets?: [{id,x,y,w,h}]}`. El deshacer repone nombre y posiciones. */
export function editarTablero(args: AccionBot["args"]): ResultadoEjecucion {
  const t = puertosDelOs().tableros;
  const tablero = buscarTablero(t, args.tablero);
  if (!tablero) return f(`No encuentro el tablero «${String(args.tablero)}».`);
  const c = objeto(args.cambios);
  const antes: Record<string, string | object> = {};
  const hecho: string[] = [];
  const actuales = t.leerWidgets(tablero.id);
  let widgets = c.ordenar === "filas" ? enFilas(actuales) : actuales;
  for (const bruto of Array.isArray(c.widgets) ? c.widgets : []) {
    const o = objeto(bruto);
    widgets = widgets.map((w) => (w.id === o.id ? { ...w, layout: cajaDe(t, w, o) } : w));
  }
  const movidos = actuales.filter((w, i) => JSON.stringify(soloCaja(w.layout)) !== JSON.stringify(soloCaja(widgets[i].layout)));
  if (movidos.length) {
    t.guardarWidgets(tablero.id, widgets);
    antes.widgets = movidos.map((w) => ({ id: w.id, ...soloCaja(w.layout) }));
    hecho.push(`${movidos.length} ${movidos.length === 1 ? "widget recolocado" : "widgets recolocados"}`);
  }
  const nombre = typeof c.nombre === "string" ? c.nombre.trim().slice(0, 80) : "";
  if (nombre && nombre !== tablero.nombre && renombrarTablero(tablero.id, nombre)) {
    antes.nombre = tablero.nombre;
    hecho.push(`ahora se llama «${nombre}»`);
  }
  if (!hecho.length) return f("No había nada que cambiar: un tablero admite nombre, ordenar (filas) y widgets con su posición.");
  return { ok: true, previo: { valor: { cambios: antes } }, motivo: `Tablero «${tablero.nombre}»: ${hecho.join(" y ")}.` };
}

const ORDEN: Record<string, DesktopSortMode> = { nombre: "name", tipo: "type", fecha: "date" };
const MOSAICO: Record<string, TileMode> = { cuadricula: "grid", columnas: "columns", filas: "rows" };

/**
 * `disposicion`: `{nombre?, ordenar?: nombre|tipo|fecha|ajustar, iconos?: [{id,x,y,pagina}], ventanas?: cuadricula|columnas|filas|libres}`.
 * x e y son fracciones (0 a 0,98) del lienzo. El deshacer repone cada icono y cada ventana donde estaba.
 */
export function organizarEscritorio(args: AccionBot["args"]): ResultadoEjecucion {
  const leer = () => {
    const s = readDesktopsSnapshot();
    const id = args.escritorio === "activo" ? s.activeId : args.escritorio;
    return s.desktops.find((d) => d.id === id) ?? null;
  };
  const antes = leer();
  if (!antes) return f(`No encuentro el escritorio «${String(args.escritorio)}».`);
  const d = objeto(args.disposicion);
  const firma = JSON.stringify([antes.name, antes.icons, antes.tiling ?? null, antes.windows, antes.view ?? null]);
  const orden = typeof d.ordenar === "string" ? d.ordenar : "";
  if (orden === "ajustar") autoArrangeIcons(antes.id);
  else if (ORDEN[orden]) sortIcons(antes.id, ORDEN[orden]);
  for (const bruto of Array.isArray(d.iconos) ? d.iconos : []) {
    const o = objeto(bruto);
    const icono = antes.icons.find((i) => i.id === o.id);
    if (!icono) continue;
    const pagina = num(o.pagina);
    if (pagina !== undefined && pagina !== (icono.page ?? 0)) moveIconToPage(antes.id, icono.id, pagina);
    if (num(o.x) !== undefined || num(o.y) !== undefined) moveIcon(antes.id, icono.id, num(o.x) ?? icono.x, num(o.y) ?? icono.y);
  }
  if (typeof d.ventanas === "string") {
    if (d.ventanas === "libres") clearTiling(antes.id);
    else if (MOSAICO[d.ventanas]) tileWindows(antes.id, MOSAICO[d.ventanas]);
  }
  for (const bruto of Array.isArray(d.ventanas) ? d.ventanas : []) {
    const o = objeto(bruto);
    if (antes.windows.some((w) => w.id === o.id)) setWindowRect(antes.id, String(o.id), { x: num(o.x), y: num(o.y), w: num(o.w), h: num(o.h) });
  }
  if (d.modo === "manual" || ORDEN[String(d.modo)]) setDesktopView(antes.id, { sortMode: ORDEN[String(d.modo)] ?? "manual" });
  if (typeof d.nombre === "string" && d.nombre.trim()) renameDesktop(antes.id, d.nombre.slice(0, 80));
  const despues = leer();
  if (!despues || JSON.stringify([despues.name, despues.icons, despues.tiling ?? null, despues.windows, despues.view ?? null]) === firma) {
    return f("El escritorio ya estaba así: no cambié nada.");
  }
  const cambiados = antes.icons.filter((i) => {
    const n = despues.icons.find((k) => k.id === i.id);
    return !n || n.x !== i.x || n.y !== i.y || (n.page ?? 0) !== (i.page ?? 0);
  });
  const modo = Object.entries(ORDEN).find(([, v]) => v === antes.view?.sortMode)?.[0] ?? "manual";
  const valor: Record<string, unknown> = { nombre: antes.name, modo, iconos: cambiados.map((i) => ({ id: i.id, x: i.x, y: i.y, pagina: i.page ?? 0 })) };
  if (JSON.stringify(antes.tiling ?? null) !== JSON.stringify(despues.tiling ?? null)) {
    // Sin mosaico antes: quitarlo devuelve las ventanas a su sitio. Con otro mosaico, se repone el reparto más parecido.
    valor.ventanas = !antes.tiling ? "libres" : antes.tiling.cols.length === 1 ? "filas" : antes.tiling.cols.every((c) => c.length === 1) ? "columnas" : "cuadricula";
  } else {
    const movidas = antes.windows.filter((w) => JSON.stringify(w) !== JSON.stringify(despues.windows.find((n) => n.id === w.id)));
    if (movidas.length) valor.ventanas = movidas.map((w) => ({ id: w.id, x: w.x, y: w.y, w: w.w, h: w.h }));
  }
  return { ok: true, previo: { valor: { disposicion: valor } }, motivo: `Escritorio «${antes.name}» organizado.` };
}
