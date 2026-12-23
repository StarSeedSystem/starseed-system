/**
 * Tema completo del OS (PRE1222) — PURO. Formato común de todo lo que cambia el aspecto de una vez: apariencia y fondo,
 * estilos de widgets, menús y material, iconos, cursor y widgets del Inicio.
 *
 * Tiene la MISMA forma que los presets de la guía, así que se aplica con el mismo código. Para compartirlo viaja
 * dentro de un archivo de diseño `.ssdesign.json` (`tipo: "tema-completo"`, `payload.temaCompleto`), que la Biblioteca
 * ya sabe guardar, exportar e importar.
 *
 * Lo que llega de fuera es un dato, nunca código: `sanearTema` rehace el tema campo a campo con listas cerradas y
 * márgenes, y dice qué descartó. De los widgets solo viajan el tipo y el sitio, nunca lo que la persona escribió.
 */
import type { AppearanceConfig } from "@/context/appearance-context";
import type { DashboardWidget, WidgetType } from "@/components/dashboard/dashboard-types";
import type { WidgetPlantilla } from "@/components/dashboard/dashboard-defaults";
import { sizeFromWH } from "@/components/dashboard/dashboard-size";
import { WIDGET_MANIFEST } from "@/components/dashboard/widget-manifest";
import { normalizeLayers, type BackgroundLayer } from "@/lib/appearance/background-layers";
import { normalizarCapa } from "@/lib/appearance/capa-fondo";
import { cssSeguro, urlAdmitida } from "@/lib/appearance/sets-fondo";
import type { DesignFile } from "@/lib/design/design-files";
import { normalizarPlantilla, type PlantillaIconos } from "@/lib/dock/iconos/modelo";
import { AREAS_PIEZA, MAX_PIEZAS, type PiezasTema } from "./piezas-tema";
import type { ConfigPreset, CursorTema, PresetInicio, TemaBase } from "./presets-inicio";
import { esIdEstilo, normalizarSeleccion, type SeleccionEstilos } from "./seleccion";

export interface TemaPropio extends PresetInicio {
  autor?: string;
  creado: string;
  piezas?: PiezasTema;
}

export const VERSION_TEMA = 1;
export const PREFIJO_TEMA = "tema-";
export const MAX_TEMA_BYTES = 2 * 1024 * 1024;
const MAX_WIDGETS = 24;
const COLUMNAS = 12;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown, max: number, fb: string): string => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : fb);
const num = (v: unknown, lo: number, hi: number, fb: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fb);
const bool = (v: unknown, fb: boolean): boolean => (typeof v === "boolean" ? v : fb);
const uno = <const T extends string>(v: unknown, lista: readonly T[], fb: T): T => (lista.includes(v as T) ? (v as T) : fb);
const HEX = /^#[0-9a-f]{6}$/i;
const colores = (v: unknown, max: number): string[] => (Array.isArray(v) ? v.filter((c): c is string => typeof c === "string" && HEX.test(c)).slice(0, max) : []);

const TIPOS_FONDO = [
  "solid", "gradient", "image", "video", "webgl", "spline", "liquid-aurora", "liquid-plasma", "liquid-lava", "liquid-oceanic", "liquid-iris",
  "materia-oro-vivo", "materia-cristal-liquido", "materia-bosque-dorado", "living",
] as const satisfies readonly AppearanceConfig["background"]["type"][];
const VIVOS = ["aurora", "nebula", "starfield", "mycelium", "plasma", "prisma", "ocean"] as const;
const LETRA = /^[\p{L}\p{N} _.-]{1,60}$/u;
const CURSORES = ["starseed-ojo", "system", "starseed-triangle", "orb", "mausbot"] as const;
const CLICS = ["none", "parpadeo", "liquid-ripple", "star-burst", "neon-bubble"] as const;

/** ¿Este valor de fondo puede viajar? Colores, degradados y archivos de la Biblioteca; nunca una dirección cualquiera. */
function valorFondo(tipo: ConfigPreset["background"]["type"], v: unknown, biblioteca: readonly string[]): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  if (tipo === "solid" || tipo === "gradient") return cssSeguro(s) ? s : null;
  if (tipo === "image" || tipo === "video") return /^\/(?!\/)[\w./%-]+$/.test(s) || urlAdmitida(s, { biblioteca, compartido: true }) ? s : null;
  if (tipo === "spline") return /^https:\/\/(prod|my)\.spline\.design\/[\w./-]+$/.test(s) ? s : null;
  return "";
}

function sanearFondo(v: unknown, capas: BackgroundLayer[], biblioteca: readonly string[], avisos: string[]): ConfigPreset["background"] {
  const b = obj(v), viva = obj(b.living);
  let type: ConfigPreset["background"]["type"] = uno(b.type, TIPOS_FONDO, "living");
  let value = valorFondo(type, b.value, biblioteca);
  if (value === null) {
    avisos.push("El fondo apunta a un archivo que no está en la Biblioteca: se usa un fondo animado.");
    type = "living";
    value = "";
  }
  return {
    type, value, layers: capas, capa: normalizarCapa(b.capa),
    blur: num(b.blur, 0, 40, 0),
    animation: uno(b.animation, ["none", "pan", "zoom", "pulse", "scroll"], "none"),
    overlayOpacity: num(b.overlayOpacity, 0, 0.9, 0.1),
    overlayColor: uno(b.overlayColor, ["black", "white"], "black"),
    living: {
      variant: uno(viva.variant, VIVOS, "aurora"), speed: num(viva.speed, 0.2, 2, 0.4), intensity: num(viva.intensity, 0, 1, 0.7),
      colors: colores(viva.colors, 8), autoCycleSec: num(viva.autoCycleSec, 0, 3600, 0),
    },
    ...(b.webglVariant !== undefined ? { webglVariant: uno(b.webglVariant, ["nebula", "grid", "waves", "hex", "liquid"], "liquid") } : {}),
    ...(b.webglSpeed !== undefined ? { webglSpeed: num(b.webglSpeed, 0, 3, 0.22) } : {}),
    ...(b.webglZoom !== undefined ? { webglZoom: num(b.webglZoom, 0.2, 4, 1) } : {}),
    ...(colores(b.liquidColors, 6).length === 6 ? { liquidColors: colores(b.liquidColors, 6) } : {}),
    ...(b.intensity !== undefined ? { intensity: num(b.intensity, 0, 1, 0.7) } : {}),
  };
}

function sanearConfig(v: unknown, capas: BackgroundLayer[], biblioteca: readonly string[], avisos: string[]): ConfigPreset {
  const c = obj(v), t = obj(c.typography), s = obj(c.styling), bt = obj(c.buttons), a = obj(c.animations), i = obj(c.iconography), w = obj(c.widgets), tr = obj(c.trinity);
  const letra = typeof t.fontFamily === "string" && LETRA.test(t.fontFamily) ? t.fontFamily : "Inter";
  return {
    typography: { fontFamily: letra, scale: num(t.scale, 0.8, 1.2, 1) },
    styling: {
      radius: num(s.radius, 0, 2, 0.75), glassIntensity: num(s.glassIntensity, 0, 60, 16), opacity: num(s.opacity, 0.1, 1, 0.7),
      borderWidth: num(s.borderWidth, 0, 4, 1), glowIntensity: num(s.glowIntensity, 0, 1, 0), noiseOpacity: num(s.noiseOpacity, 0, 1, 0),
      hardShadows: bool(s.hardShadows, false), uppercase: bool(s.uppercase, false),
      crystalPreset: uno(s.crystalPreset, ["none", "clear", "frosted", "holographic", "obsidian", "quantic", "organic-frosted"], "none"),
    },
    background: sanearFondo(c.background, capas, biblioteca, avisos),
    buttons: {
      style: uno(bt.style, ["default", "glass", "liquid", "neon", "brutal"], "default"), radius: num(bt.radius, 0, 2, 0.75),
      glow: bool(bt.glow, false), animation: bool(bt.animation, true),
    },
    animations: { transitionDuration: num(a.transitionDuration, 0, 1000, 200), trinityEntry: uno(a.trinityEntry, ["fade", "slide", "scale", "elastic"], "fade") },
    iconography: { style: uno(i.style, ["stroke", "solid"], "stroke"), strokeWidth: num(i.strokeWidth, 0.5, 4, 1.5) },
    widgets: { compact: bool(w.compact, false), marco: uno(w.marco, ["libre", "clasico"], "libre") },
    trinity: { dockIconShape: uno(tr.dockIconShape, ["round", "square"], "round"), dockDensity: uno(tr.dockDensity, ["comfortable", "compact"], "comfortable") },
    themeStore: { activeMode: uno(obj(c.themeStore).activeMode, ["custom", "crystal", "liquid", "solid-crystal", "primary", "spline-default"], "custom") },
  };
}

function sanearCursor(v: unknown, avisos: string[]): CursorTema {
  const c = obj(v);
  const de = typeof c.cursor === "string" ? c.cursor : "starseed-ojo";
  const cursor = uno(de, CURSORES, "starseed-ojo");
  if (cursor !== de) avisos.push("Lleva un cursor propio que no viaja con el tema: se usa el cursor StarSeed.");
  return { cursor, click: uno(c.click, CLICS, "parpadeo"), ...(typeof c.aura === "string" && HEX.test(c.aura) ? { aura: c.aura.toLowerCase() } : {}) };
}

/** Solo tipo y sitio de cada widget, dentro de las 12 columnas y sin uno encima de otro. */
export function sanearInicio(v: unknown, avisos: string[] = []): WidgetPlantilla[] {
  const lista = Array.isArray(v) ? v : [];
  const puestos: WidgetPlantilla[] = [];
  let fuera = Math.max(0, lista.length - MAX_WIDGETS);
  for (const x of lista.slice(0, MAX_WIDGETS)) {
    const o = obj(x);
    const type = typeof o.type === "string" ? o.type : "";
    const m = Object.prototype.hasOwnProperty.call(WIDGET_MANIFEST, type) ? WIDGET_MANIFEST[type as WidgetType] : undefined;
    if (!m) { fuera++; continue; }
    const w = Math.round(num(o.w, m.minW, COLUMNAS, m.w)), h = Math.round(num(o.h, m.minH, 20, m.h));
    const nuevo: WidgetPlantilla = {
      type: type as WidgetType, x: Math.round(num(o.x, 0, COLUMNAS - w, 0)), y: Math.round(num(o.y, 0, 400, 0)), w, h,
      rol: uno(o.rol, ["heroe", "apoyo", "dato"], "apoyo"), size: sizeFromWH(w, h),
    };
    for (let choque = puestos.find((p) => chocan(p, nuevo)); choque; choque = puestos.find((p) => chocan(p, nuevo))) nuevo.y = choque.y + choque.h;
    puestos.push(nuevo);
  }
  if (fuera) avisos.push(fuera === 1 ? "Un widget del Inicio no se conoce en esta versión y no se pone." : `${fuera} widgets del Inicio no se conocen en esta versión y no se ponen.`);
  return puestos;
}

type Caja = Pick<WidgetPlantilla, "x" | "y" | "w" | "h">;
const chocan = (a: Caja, b: Caja): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Colores de la miniatura sacados del propio tema. */
export function muestraDe(config: ConfigPreset, tema: TemaBase): PresetInicio["muestra"] {
  const b = config.background;
  const [a1, a2, a3] = [...(b.living?.colors ?? []), ...(b.liquidColors ?? []), "#a78bfa", "#6ee7f0", "#f5d48a"];
  const fondo = (b.type === "gradient" || b.type === "solid") && b.value ? b.value
    : b.type === "image" && b.value && !/["\\\n]/.test(b.value) ? `center / cover no-repeat url("${b.value}")`
      : `radial-gradient(circle at 30% 20%, ${a1} 0%, ${a2} 45%, ${tema === "light" ? "#f4f4f8" : "#0a0a18"} 100%)`;
  return tema === "light"
    ? { fondo, pieza: "rgba(255,255,255,.82)", texto: "#2b2b36", acentos: [a1, a2, a3] }
    : { fondo, pieza: "rgba(16,16,34,.8)", texto: "#f1f1fa", acentos: [a1, a2, a3] };
}

export interface EstadoActual {
  config: ConfigPreset;
  tema: TemaBase;
  estilos: SeleccionEstilos;
  /** La plantilla del perfil; `null` = los iconos de siempre. */
  iconos: PlantillaIconos | null;
  cursor: CursorTema;
  /** Widgets del Inicio, o `null` si el tema no los incluye. */
  widgets: DashboardWidget[] | null;
  piezas?: PiezasTema;
}

/** El aspecto de ahora, convertido en un tema con nombre. */
export function capturarTema(e: EstadoActual, d: { id: string; nombre: string; descripcion?: string; autor?: string; creado: string }): TemaPropio {
  const { preset: _origen, ...estilos } = e.estilos;
  return {
    id: d.id, nombre: texto(d.nombre, 60, "Mi tema"), para: "Guardado por ti", descripcion: texto(d.descripcion, 200, ""), creado: d.creado,
    ...(d.autor ? { autor: texto(d.autor, 60, "") } : {}),
    tema: e.tema, config: e.config, muestra: muestraDe(e.config, e.tema), estilos,
    iconos: { plantilla: "", respaldo: "", propia: e.iconos }, cursor: e.cursor,
    inicio: e.widgets ? sanearInicio(e.widgets.map((w) => ({ type: w.widget_type, x: w.layout.x, y: w.layout.y, w: w.layout.w, h: w.layout.h }))) : [],
    ...(e.piezas && Object.keys(e.piezas).length ? { piezas: e.piezas } : {}),
  };
}

export interface TemaRevisado {
  tema: TemaPropio;
  /** Lo que no se pudo traer, en frases para la persona. */
  avisos: string[];
}

export interface OpcionesTema {
  id: string;
  creado: string;
  /** Prefijos de la propia Biblioteca en la nube. */
  biblioteca?: readonly string[];
  /** Capas de fondo ya validadas (`temas-archivo.ts`). Sin ellas se usan las del archivo, solo normalizadas. */
  capas?: BackgroundLayer[];
}

/** Rehace un tema venga de donde venga. `null` si no es un tema completo de esta versión. */
export function sanearTema(v: unknown, o: OpcionesTema): TemaRevisado | null {
  const t = obj(v);
  if (t.v !== VERSION_TEMA || !t.config || typeof t.config !== "object") return null;
  const avisos: string[] = [];
  const tema: TemaBase = uno(t.tema, ["light", "dark"], "dark");
  const config = sanearConfig(t.config, o.capas ?? normalizeLayers(obj(obj(t.config).background).layers), o.biblioteca ?? [], avisos);
  const ic = obj(t.iconos);
  const propia = ic.propia ? normalizarPlantilla(ic.propia) : null;
  if (ic.propia && !propia) avisos.push("Los iconos del tema no son válidos: se quedan los de siempre.");
  const conPropia = ic.propia !== undefined || !esIdEstilo(ic.plantilla);
  const crudas = obj(t.piezas);
  const piezas: PiezasTema = {};
  for (const area of AREAS_PIEZA) {
    const lista = crudas[area];
    if (Array.isArray(lista) && lista.length) piezas[area] = lista.slice(0, MAX_PIEZAS);
  }
  const { preset: _origen, ...estilos } = normalizarSeleccion(t.estilos);
  return {
    avisos,
    tema: {
      id: o.id, creado: o.creado, nombre: texto(t.nombre, 60, "Tema sin nombre"), para: texto(t.para, 80, "Instalado"), descripcion: texto(t.descripcion, 200, ""),
      ...(typeof t.autor === "string" && t.autor.trim() ? { autor: texto(t.autor, 60, "") } : {}),
      tema, config, muestra: muestraDe(config, tema), estilos,
      iconos: { plantilla: esIdEstilo(ic.plantilla) ? ic.plantilla : "", respaldo: esIdEstilo(ic.respaldo) ? ic.respaldo : "", ...(conPropia ? { propia } : {}) },
      cursor: sanearCursor(t.cursor, avisos), inicio: sanearInicio(t.inicio, avisos),
      ...(Object.keys(piezas).length ? { piezas } : {}),
    },
  };
}

/** Qué cambia un tema, para leerlo antes de instalarlo. */
export function resumenTema(t: PresetInicio): string[] {
  const estilos = [t.estilos.widgets && "widgets", t.estilos.menus && "menús", t.estilos.material && "transparencias y tonos"].filter(Boolean);
  const cambiaIconos = t.iconos.propia !== null;
  return [
    `Fondo y colores en modo ${t.tema === "light" ? "claro" : "oscuro"}, letra ${t.config.typography.fontFamily}`,
    ...(estilos.length ? [`Estilo de ${new Intl.ListFormat("es").format(estilos as string[])}`] : []),
    cambiaIconos ? "Iconos del dock y de las apps" : "Iconos de siempre",
    t.cursor.cursor === "starseed-ojo" ? "Cursor StarSeed" : t.cursor.cursor === "system" ? "Cursor de tu sistema" : "Cursor y animación del clic",
    t.inicio.length ? `Inicio con ${t.inicio.length} widgets` : "No toca tu Inicio",
  ];
}

/** El tema como archivo de diseño, el formato que la Biblioteca ya guarda, exporta e importa. */
export function temaAArchivo(t: PresetInicio & { autor?: string; creado?: string; piezas?: PiezasTema }): DesignFile {
  return {
    id: t.id, nombre: t.nombre, tipo: "tema-completo", categoria: "temas", carpeta: null, scope: ["perfil", "sistema"],
    payload: { temaCompleto: { v: VERSION_TEMA, ...t } },
    preview: { colors: [...t.muestra.acentos] }, version: 1, descripcion: t.descripcion,
    ...(t.autor ? { autor: t.autor } : {}), ...(t.creado ? { createdAt: t.creado } : {}),
  };
}

export function esTemaCompleto(f: DesignFile | null | undefined): f is DesignFile {
  return !!f && obj(f.payload.temaCompleto).v === VERSION_TEMA;
}
