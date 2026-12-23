/**
 * Los cinco presets de diseño del final de la guía (PRE1222) — PURO.
 *
 * Al crear la cuenta se elige cómo se ve TODO de una vez: el fondo, el estilo de los elementos (widgets, menús,
 * iconos, material, letra, botones) y qué widgets trae el Inicio. El primero es el diseño actual y es el
 * predeterminado; los otros cinco son para personas distintas.
 *
 * Cada preset rellena los MISMOS campos (`ConfigPreset` los exige), así que pasar de uno a otro no deja restos.
 * Los ids de widgets, menús, iconos y material son de los catálogos de estilos (EST1222): un id que aún no esté
 * instalado se pinta como el de siempre, y los iconos llevan un respaldo de las plantillas que ya existían.
 */
import { CAPA_DEFECTO, normalizarCapa, type CapaFondo } from "@/lib/appearance/capa-fondo";
import type { AppearanceConfig } from "@/context/appearance-context";
import type { WidgetType } from "@/components/dashboard/dashboard-types";
import type { DefaultDashboardTemplate, WidgetPlantilla } from "@/components/dashboard/dashboard-defaults";
import { sizeFromWH } from "@/components/dashboard/dashboard-size";
import type { PlantillaIconos } from "@/lib/dock/iconos/modelo";
import type { SeleccionEstilos } from "./seleccion";

type Fondo = AppearanceConfig["background"];

/** Lo que TODO preset define de la apariencia. Lo que no está aquí (accesibilidad, móvil, posiciones…) no se toca. */
export interface ConfigPreset {
  typography: Pick<AppearanceConfig["typography"], "fontFamily" | "scale">;
  styling: Pick<AppearanceConfig["styling"], "radius" | "glassIntensity" | "opacity" | "borderWidth" | "glowIntensity" | "noiseOpacity" | "hardShadows" | "uppercase"> & {
    crystalPreset: AppearanceConfig["styling"]["crystalPreset"];
  };
  background: Pick<Fondo, "type" | "value" | "blur" | "animation" | "overlayOpacity" | "overlayColor"> & {
    layers: Fondo["layers"];
    living: Fondo["living"];
    /** Siempre completa: así un tema no hereda la capa que la persona puso al suyo. */
    capa: CapaFondo;
    /** Ajustes de los fondos líquidos y de materia: solo los llevan los temas guardados por la persona. */
    webglVariant?: Fondo["webglVariant"];
    webglSpeed?: Fondo["webglSpeed"];
    webglZoom?: Fondo["webglZoom"];
    liquidColors?: Fondo["liquidColors"];
    intensity?: Fondo["intensity"];
  };
  buttons: AppearanceConfig["buttons"];
  animations: Pick<AppearanceConfig["animations"], "transitionDuration" | "trinityEntry">;
  iconography: Pick<AppearanceConfig["iconography"], "style" | "strokeWidth">;
  widgets: { compact: AppearanceConfig["widgets"]["compact"]; marco: AppearanceConfig["widgets"]["marco"] };
  trinity: { dockIconShape: AppearanceConfig["trinity"]["dockIconShape"]; dockDensity: AppearanceConfig["trinity"]["dockDensity"] };
  themeStore: Pick<AppearanceConfig["themeStore"], "activeMode">;
}

export type TemaBase = "light" | "dark";

/** Cursor y animación del clic (ids de `cursor-fx.tsx`) y color del aura. */
export interface CursorTema {
  cursor: string;
  click: string;
  aura?: string;
}

/** Un tema completo: un preset distinto del actual o uno guardado por la persona, con todo lo que cambia. */
export interface PresetInicio {
  id: string;
  nombre: string;
  /** Para quién es, en una línea. */
  para: string;
  descripcion: string;
  tema: TemaBase;
  /** Fondo de la miniatura (CSS) y colores de sus piezas. */
  muestra: { fondo: string; pieza: string; texto: string; acentos: [string, string, string] };
  config: ConfigPreset;
  estilos: SeleccionEstilos;
  /**
   * Plantilla de iconos de serie y la que se usa mientras esa no esté instalada. `propia` gana a las dos: es la
   * plantilla entera de quien guardó el tema, o `null` para los iconos de siempre.
   */
  iconos: { plantilla: string; respaldo: string; propia?: PlantillaIconos | null };
  cursor: CursorTema;
  /** Widgets del Inicio (12 columnas). Vacío = el tema no toca el Inicio. */
  inicio: WidgetPlantilla[];
}

/** Id del diseño actual: no cambia nada (o devuelve lo que había antes de probar otro). */
export const PRESET_ACTUAL = "actual";

function w(type: WidgetType, x: number, y: number, ancho: number, alto: number, rol: WidgetPlantilla["rol"] = "apoyo"): WidgetPlantilla {
  return { type, x, y, w: ancho, h: alto, rol, size: sizeFromWH(ancho, alto) };
}

function vivo(variant: NonNullable<Fondo["living"]>["variant"], colors: string[], speed: number, intensity: number): ConfigPreset["background"] {
  return {
    type: "living", value: "", blur: 0, animation: "none", overlayOpacity: 0.1, overlayColor: "black", layers: [], capa: { ...CAPA_DEFECTO },
    living: { variant, colors, speed, intensity, autoCycleSec: 0 },
  };
}

function degradado(value: string, overlayColor: Fondo["overlayColor"]): ConfigPreset["background"] {
  return {
    type: "gradient", value, blur: 0, animation: "none", overlayOpacity: 0, overlayColor, layers: [], capa: { ...CAPA_DEFECTO },
    living: { variant: "aurora", colors: [], speed: 0.4, intensity: 0.7, autoCycleSec: 0 },
  };
}

const FONDO_CALMA = "linear-gradient(160deg, #fbf7ef 0%, #eef2ea 48%, #e2ebf3 100%)";
const FONDO_ENFOQUE = "linear-gradient(180deg, #16181c 0%, #0e0f12 100%)";

export const PRESETS_INICIO: readonly PresetInicio[] = [
  {
    id: "calma",
    nombre: "Calma",
    para: "Para quien busca claridad y pausa",
    descripcion: "Fondo claro como papel, formas redondas y movimiento lento. Tu día, tus notas y tu bienestar.",
    tema: "light",
    muestra: { fondo: FONDO_CALMA, pieza: "rgba(255,255,255,.82)", texto: "#3f3a32", acentos: ["#c98f5a", "#7fa98b", "#7f9fc4"] },
    config: {
      typography: { fontFamily: "Outfit", scale: 1 },
      styling: { radius: 1.25, glassIntensity: 14, opacity: 0.82, borderWidth: 1, glowIntensity: 0, noiseOpacity: 0, hardShadows: false, uppercase: false, crystalPreset: "none" },
      background: degradado(FONDO_CALMA, "white"),
      buttons: { style: "default", radius: 1.25, glow: false, animation: true },
      animations: { transitionDuration: 300, trinityEntry: "fade" },
      iconography: { style: "stroke", strokeWidth: 1.25 },
      widgets: { compact: false, marco: "libre" },
      trinity: { dockIconShape: "round", dockDensity: "comfortable" },
      themeStore: { activeMode: "custom" },
    },
    estilos: {
      widgets: { porDefecto: "lino", porTipo: { WEATHER_BASIC: "nube", WELLNESS: "menta", QUICK_NOTES: "papel" } },
      menus: { todos: "menu-bruma" },
      material: "velado:tinta:perla",
    },
    iconos: { plantilla: "serie-papel-arena", respaldo: "serie-cristal-liquido" },
    cursor: { cursor: "starseed-triangle", click: "liquid-ripple" },
    inicio: [
      w("CLOCK_DATE", 0, 0, 7, 5, "heroe"),
      w("WEATHER_BASIC", 7, 0, 5, 5),
      w("QUICK_NOTES", 0, 5, 4, 5),
      w("WELLNESS", 4, 5, 4, 5),
      w("MY_EVENTS", 8, 5, 4, 5),
      w("OMNIFRECUENCIAS", 0, 10, 6, 5),
      w("AURORA_LAST", 6, 10, 6, 5),
    ],
  },
  {
    id: "comunidad",
    nombre: "Comunidad viva",
    para: "Para quien teje redes y cuida la tierra",
    descripcion: "Verdes profundos y micelio en movimiento. Tus grupos, encuentros, mapa e intercambios primero.",
    tema: "dark",
    muestra: { fondo: "radial-gradient(circle at 25% 15%, #2f6b3f 0%, #12301f 50%, #081a12 100%)", pieza: "rgba(24,58,38,.82)", texto: "#e9f5e4", acentos: ["#8bd17c", "#e0a15e", "#5fc1b0"] },
    config: {
      typography: { fontFamily: "Satoshi", scale: 1 },
      styling: { radius: 1, glassIntensity: 18, opacity: 0.72, borderWidth: 1, glowIntensity: 0.15, noiseOpacity: 0.02, hardShadows: false, uppercase: false, crystalPreset: "none" },
      background: vivo("mycelium", ["#3f8f4f", "#8bd17c", "#e0a15e", "#5fc1b0"], 0.4, 0.7),
      buttons: { style: "glass", radius: 1, glow: false, animation: true },
      animations: { transitionDuration: 260, trinityEntry: "scale" },
      iconography: { style: "stroke", strokeWidth: 1.75 },
      widgets: { compact: false, marco: "libre" },
      trinity: { dockIconShape: "round", dockDensity: "comfortable" },
      themeStore: { activeMode: "custom" },
    },
    estilos: {
      widgets: { porDefecto: "bosque", porTipo: { WEATHER_BASIC: "oceano", GIFT_AGORA: "terracota", MY_EVENTS: "atardecer" } },
      menus: { todos: "menu-bosque" },
      material: "esmerilado:selva:salvia",
    },
    iconos: { plantilla: "serie-jardin-vivo", respaldo: "serie-flor-de-la-vida" },
    cursor: { cursor: "starseed-ojo", click: "parpadeo", aura: "#8bd17c" },
    inicio: [
      w("COMMUNITIES", 0, 0, 6, 5, "heroe"),
      w("MY_GROUPS", 6, 0, 3, 5),
      w("MY_EVENTS", 9, 0, 3, 5),
      w("MAP_LOCATION", 0, 5, 7, 6),
      w("GIFT_AGORA", 7, 5, 5, 6),
      w("MESSAGES", 0, 11, 4, 4),
      w("WEATHER_BASIC", 4, 11, 4, 4),
      w("RECENT_ACTIVITY", 8, 11, 4, 4),
    ],
  },
  {
    id: "neon",
    nombre: "Neón creativo",
    para: "Para quien crea, suena y experimenta",
    descripcion: "Plasma magenta y cian, brillo en los bordes y ritmo rápido. Tu estudio, tu música y tus ideas.",
    tema: "dark",
    muestra: { fondo: "radial-gradient(circle at 80% 10%, #7a1fa2 0%, #250a3f 45%, #08040f 100%)", pieza: "rgba(18,8,32,.82)", texto: "#fbeaff", acentos: ["#ff3cac", "#00f0ff", "#b967ff"] },
    config: {
      typography: { fontFamily: "Space Grotesk", scale: 1 },
      styling: { radius: 0.5, glassIntensity: 20, opacity: 0.62, borderWidth: 1, glowIntensity: 0.8, noiseOpacity: 0.03, hardShadows: false, uppercase: false, crystalPreset: "none" },
      background: vivo("plasma", ["#ff3cac", "#784ba0", "#2b86c5", "#00f0ff"], 0.6, 0.75),
      buttons: { style: "neon", radius: 0.5, glow: true, animation: true },
      animations: { transitionDuration: 160, trinityEntry: "elastic" },
      iconography: { style: "stroke", strokeWidth: 2 },
      widgets: { compact: false, marco: "libre" },
      trinity: { dockIconShape: "square", dockDensity: "comfortable" },
      themeStore: { activeMode: "custom" },
    },
    estilos: {
      widgets: { porDefecto: "neon", porTipo: { MUSIC_PLAYER: "synthwave", IDEA_FORGE: "comic", RADIO_LIVE: "pixel" } },
      menus: { todos: "menu-neon" },
      material: "cristal:ciruela:lavanda",
    },
    iconos: { plantilla: "serie-neon-nocturno", respaldo: "serie-trinity" },
    cursor: { cursor: "orb", click: "neon-bubble" },
    inicio: [
      w("CREATIVE_STUDIO", 0, 0, 7, 6, "heroe"),
      w("MUSIC_PLAYER", 7, 0, 5, 6),
      w("IDEA_FORGE", 0, 6, 4, 5),
      w("AURORA_LAST", 4, 6, 4, 5),
      w("RADIO_LIVE", 8, 6, 4, 5),
      w("CULTURAL_FEED", 0, 11, 8, 5),
      w("QUICK_ACCESS", 8, 11, 4, 5),
    ],
  },
  {
    id: "enfoque",
    nombre: "Enfoque",
    para: "Para quien organiza, estudia y termina cosas",
    descripcion: "Grafito sobrio, sin distracciones y más compacto. Tareas, proyectos, agenda y herramientas a mano.",
    tema: "dark",
    muestra: { fondo: FONDO_ENFOQUE, pieza: "#23262c", texto: "#eceef2", acentos: ["#9aa4b2", "#6ea8fe", "#d4d8df"] },
    config: {
      typography: { fontFamily: "Inter", scale: 0.95 },
      styling: { radius: 0.375, glassIntensity: 6, opacity: 0.92, borderWidth: 1, glowIntensity: 0, noiseOpacity: 0, hardShadows: false, uppercase: false, crystalPreset: "none" },
      background: degradado(FONDO_ENFOQUE, "black"),
      buttons: { style: "default", radius: 0.375, glow: false, animation: false },
      animations: { transitionDuration: 120, trinityEntry: "fade" },
      iconography: { style: "stroke", strokeWidth: 1.5 },
      widgets: { compact: true, marco: "libre" },
      trinity: { dockIconShape: "square", dockDensity: "compact" },
      themeStore: { activeMode: "custom" },
    },
    estilos: {
      widgets: { porDefecto: "grafito", porTipo: { ACTIVE_PROJECTS: "plano", CALCULATOR: "terminal" } },
      menus: { todos: "menu-grafito" },
      material: "solido:grafito:nieve",
    },
    iconos: { plantilla: "serie-solo-trazo", respaldo: "serie-monocromo" },
    cursor: { cursor: "system", click: "none" },
    inicio: [
      w("TASKS_QUICK", 0, 0, 6, 6, "heroe"),
      w("ACTIVE_PROJECTS", 6, 0, 6, 3),
      w("CLOCK_DATE", 6, 3, 3, 3, "dato"),
      w("WEATHER_BASIC", 9, 3, 3, 3, "dato"),
      w("MY_EVENTS", 0, 6, 4, 5),
      w("QUICK_NOTES", 4, 6, 5, 5),
      w("CALCULATOR", 9, 6, 3, 5),
      w("FLOW_DIRECTOR", 0, 11, 6, 5),
      w("QUICK_ACCESS", 6, 11, 6, 5),
    ],
  },
  {
    id: "cosmos",
    nombre: "Explorador cósmico",
    para: "Para quien mira al cielo y hacia dentro",
    descripcion: "Nebulosas y estrellas, cristal de agua y geometría sagrada. Cielo real, tu carta y frecuencias.",
    tema: "dark",
    muestra: { fondo: "radial-gradient(circle at 70% 25%, #4a3aa8 0%, #171a4a 45%, #04050f 100%)", pieza: "rgba(16,18,52,.8)", texto: "#eaeaff", acentos: ["#a78bfa", "#6ee7f0", "#f5d48a"] },
    config: {
      typography: { fontFamily: "Outfit", scale: 1 },
      styling: { radius: 1.5, glassIntensity: 26, opacity: 0.55, borderWidth: 1, glowIntensity: 0.4, noiseOpacity: 0, hardShadows: false, uppercase: false, crystalPreset: "none" },
      background: vivo("nebula", ["#4a3aa8", "#a78bfa", "#6ee7f0", "#f5d48a"], 0.3, 0.8),
      buttons: { style: "glass", radius: 1.5, glow: true, animation: true },
      animations: { transitionDuration: 320, trinityEntry: "scale" },
      iconography: { style: "stroke", strokeWidth: 1.25 },
      widgets: { compact: false, marco: "libre" },
      trinity: { dockIconShape: "round", dockDensity: "comfortable" },
      themeStore: { activeMode: "custom" },
    },
    estilos: {
      widgets: { porDefecto: "cosmos", porTipo: { CLOCK_DATE: "geometria", SPACE_WEATHER: "boreal", NATAL_CHART: "nebulosa" } },
      menus: { todos: "menu-cosmos" },
      material: "agua:medianoche:cielo",
    },
    iconos: { plantilla: "serie-cosmos", respaldo: "serie-flor-de-la-vida" },
    cursor: { cursor: "starseed-ojo", click: "parpadeo", aura: "#a78bfa" },
    inicio: [
      w("WEATHER_ASTRONOMY", 0, 0, 7, 6, "heroe"),
      w("NATAL_CHART", 7, 0, 5, 6),
      w("SPACE_WEATHER", 0, 6, 5, 5),
      w("CLOCK_DATE", 5, 6, 4, 5),
      w("AURORA_LAST", 9, 6, 3, 5),
      w("OMNIFRECUENCIAS", 0, 11, 6, 5),
      w("INTERNET_RADAR", 6, 11, 6, 5),
    ],
  },
];

export function presetPorId(id: string | null | undefined): PresetInicio | null {
  return PRESETS_INICIO.find((p) => p.id === id) ?? null;
}

/** La plantilla de Inicio con los widgets del preset (misma categoría y nombre: sigue siendo «Inicio»). */
export function plantillaInicio(base: DefaultDashboardTemplate, preset: PresetInicio): DefaultDashboardTemplate {
  return { ...base, lema: preset.para, widgets: preset.inicio };
}

/**
 * Los campos de `config` que un preset puede cambiar, tomados de la configuración actual (o de la de fábrica). Un campo
 * ausente queda como `undefined` a propósito: al devolverlo con `updateConfig` se apaga lo que puso el preset.
 */
export function recortarConfig(config: AppearanceConfig): ConfigPreset {
  const { typography: t, styling: s, background: b, animations: a, iconography: i } = config;
  return {
    typography: { fontFamily: t.fontFamily, scale: t.scale },
    styling: {
      radius: s.radius, glassIntensity: s.glassIntensity, opacity: s.opacity, borderWidth: s.borderWidth, glowIntensity: s.glowIntensity,
      noiseOpacity: s.noiseOpacity, hardShadows: s.hardShadows, uppercase: s.uppercase, crystalPreset: s.crystalPreset,
    },
    background: {
      type: b.type, value: b.value, blur: b.blur, animation: b.animation, overlayOpacity: b.overlayOpacity,
      overlayColor: b.overlayColor, layers: b.layers, living: b.living, capa: normalizarCapa(b.capa),
      webglVariant: b.webglVariant, webglSpeed: b.webglSpeed, webglZoom: b.webglZoom, liquidColors: b.liquidColors, intensity: b.intensity,
    },
    buttons: { ...config.buttons },
    animations: { transitionDuration: a.transitionDuration, trinityEntry: a.trinityEntry },
    iconography: { style: i.style, strokeWidth: i.strokeWidth },
    widgets: { compact: config.widgets.compact, marco: config.widgets.marco },
    trinity: { dockIconShape: config.trinity.dockIconShape, dockDensity: config.trinity.dockDensity },
    themeStore: { activeMode: config.themeStore.activeMode },
  };
}
