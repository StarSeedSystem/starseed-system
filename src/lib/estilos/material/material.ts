/**
 * Material de los elementos (EST1222B) — PURO: cuánto se transparentan y de qué tono son tarjetas, ventanas, menús
 * desplegables y paneles, por separado para el modo oscuro y el claro.
 *
 * Un material es UN id de tres partes, `transparencia:oscuro:claro` (p. ej. `cristal:tinta:perla`), que se guarda en
 * `SeleccionEstilos.material`. Cada parte es un nombre de serie, un valor propio escrito en el mismo id
 * (`t72-18` = 72 % de opacidad y 18 px de desenfoque; `h210-30-8` = tono, saturación y luz) o `serie` = como siempre.
 * Así un material personalizado se comparte y viaja con la cuenta sin guardar nada más.
 */

export interface Transparencia { id: string; nombre: string; descripcion: string; opacidad: number; desenfoque: number; brillo: number }
export interface Tono { id: string; nombre: string; descripcion: string; h: number; s: number; l: number }

export const DE_SERIE = "serie";

export const TRANSPARENCIAS: readonly Transparencia[] = [
  { id: "solido", nombre: "Sólido", descripcion: "Nada se transparenta: máxima lectura y mínimo consumo.", opacidad: 1, desenfoque: 0, brillo: 0 },
  { id: "velado", nombre: "Velado", descripcion: "Casi opaco, con un velo del fondo.", opacidad: 0.88, desenfoque: 14, brillo: 0.06 },
  { id: "esmerilado", nombre: "Esmerilado", descripcion: "Vidrio mate: se adivinan los colores de detrás.", opacidad: 0.7, desenfoque: 28, brillo: 0.12 },
  { id: "cristal", nombre: "Cristal", descripcion: "Transparente y limpio, con filo de luz.", opacidad: 0.48, desenfoque: 16, brillo: 0.24 },
  { id: "agua", nombre: "Agua", descripcion: "Líquido y luminoso; el fondo se mueve debajo.", opacidad: 0.32, desenfoque: 9, brillo: 0.34 },
  { id: "etereo", nombre: "Etéreo", descripcion: "Apenas un contorno: el fondo es el protagonista.", opacidad: 0.16, desenfoque: 5, brillo: 0.2 },
];

export const TONOS_OSCUROS: readonly Tono[] = [
  { id: "medianoche", nombre: "Medianoche", descripcion: "Negro puro; ahorra en pantallas OLED.", h: 230, s: 0, l: 0 },
  { id: "grafito", nombre: "Grafito", descripcion: "Gris neutro sin color.", h: 215, s: 8, l: 9 },
  { id: "tinta", nombre: "Tinta", descripcion: "Azul de pluma, sereno.", h: 214, s: 48, l: 9 },
  { id: "ciruela", nombre: "Ciruela", descripcion: "Morado profundo.", h: 305, s: 36, l: 9 },
  { id: "selva", nombre: "Selva", descripcion: "Verde de sombra.", h: 155, s: 38, l: 8 },
  { id: "cacao", nombre: "Cacao", descripcion: "Marrón cálido para la noche.", h: 22, s: 34, l: 9 },
];

export const TONOS_CLAROS: readonly Tono[] = [
  { id: "nieve", nombre: "Nieve", descripcion: "Blanco limpio.", h: 210, s: 10, l: 98 },
  { id: "perla", nombre: "Perla", descripcion: "Gris muy claro y suave.", h: 220, s: 16, l: 93 },
  { id: "arena", nombre: "Arena", descripcion: "Crema cálida, descansa la vista.", h: 38, s: 48, l: 92 },
  { id: "salvia", nombre: "Salvia", descripcion: "Verde pálido.", h: 135, s: 24, l: 91 },
  { id: "cielo", nombre: "Cielo", descripcion: "Azul de mañana.", h: 205, s: 60, l: 93 },
  { id: "lavanda", nombre: "Lavanda", descripcion: "Lila tenue.", h: 268, s: 48, l: 94 },
];

export interface PartesMaterial { transparencia: string; oscuro: string; claro: string }
export const MATERIAL_DE_SERIE: PartesMaterial = { transparencia: DE_SERIE, oscuro: DE_SERIE, claro: DE_SERIE };

const acotar = (v: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(v)));

/** Luz permitida por modo: un tono «oscuro» no puede salir claro ni al revés, o el texto dejaría de leerse. */
export const LUZ_OSCURA = [0, 16] as const;
export const LUZ_CLARA = [88, 99] as const;

export function idTransparencia(opacidad: number, desenfoque: number): string {
  return `t${acotar(opacidad * 100, 10, 100)}-${acotar(desenfoque, 0, 48)}`;
}
export function idTono(modo: "oscuro" | "claro", h: number, s: number, l: number): string {
  const [min, max] = modo === "oscuro" ? LUZ_OSCURA : LUZ_CLARA;
  return `h${acotar(h, 0, 359)}-${acotar(s, 0, 70)}-${acotar(l, min, max)}`;
}

export function resolverTransparencia(id: string): Transparencia | null {
  const serie = TRANSPARENCIAS.find((t) => t.id === id);
  if (serie) return serie;
  const m = /^t(\d{1,3})-(\d{1,2})$/.exec(id);
  if (!m) return null;
  const opacidad = acotar(Number(m[1]), 10, 100) / 100;
  return { id, nombre: "A tu medida", descripcion: "", opacidad, desenfoque: acotar(Number(m[2]), 0, 48), brillo: Math.round((1 - opacidad) * 40) / 100 };
}

export function resolverTono(modo: "oscuro" | "claro", id: string): Tono | null {
  const serie = (modo === "oscuro" ? TONOS_OSCUROS : TONOS_CLAROS).find((t) => t.id === id);
  if (serie) return serie;
  const m = /^h(\d{1,3})-(\d{1,2})-(\d{1,2})$/.exec(id);
  if (!m) return null;
  const [min, max] = modo === "oscuro" ? LUZ_OSCURA : LUZ_CLARA;
  return { id, nombre: "A tu medida", descripcion: "", h: acotar(Number(m[1]), 0, 359), s: acotar(Number(m[2]), 0, 70), l: acotar(Number(m[3]), min, max) };
}

/** Lee un id compuesto. Lo que no se reconoce queda «de serie»: nunca rompe. */
export function leerMaterial(id: string | null | undefined): PartesMaterial {
  const [t = "", o = "", c = ""] = (id ?? "").split(":");
  return {
    transparencia: resolverTransparencia(t) ? t : DE_SERIE,
    oscuro: resolverTono("oscuro", o) ? o : DE_SERIE,
    claro: resolverTono("claro", c) ? c : DE_SERIE,
  };
}

/** Compone el id; `undefined` si todo es de serie (se guarda la ausencia, no un id vacío). */
export function componerMaterial(p: PartesMaterial): string | undefined {
  const limpio = leerMaterial(`${p.transparencia}:${p.oscuro}:${p.claro}`);
  const partes = [limpio.transparencia, limpio.oscuro, limpio.claro];
  return partes.every((x) => x === DE_SERIE) ? undefined : partes.join(":");
}

/* ── CSS ── */

const OSCURO = "html:is(.dark,.natural,.glass)";
const CLARO = "html:not(.dark,.natural,.glass)";
const I = "!important";

function fichasTono(modo: "oscuro" | "claro", t: Tono): string {
  const v = (h: number, s: number, l: number) => `${h} ${acotar(s, 0, 100)}% ${acotar(l, 0, 100)}%`;
  const { h, s, l } = t;
  const fichas: Record<string, string> = modo === "oscuro"
    ? {
      background: v(h, s, l * 0.7), card: v(h, s * 0.9, l + 3), popover: v(h, s * 0.9, l + 2), muted: v(h, s * 0.6, l + 9),
      border: v(h, s * 0.6, l + 17), input: v(h, s * 0.6, l + 13), "muted-foreground": v(h, s * 0.35, 68),
    }
    : {
      background: v(h, s, l), card: v(h, s * 0.9, Math.min(100, l + 3)), popover: v(h, s * 0.9, Math.min(100, l + 3)), muted: v(h, s * 0.7, l - 5),
      border: v(h, s * 0.6, l - 13), input: v(h, s * 0.6, l - 9), foreground: v(h, 28, 12), "card-foreground": v(h, 28, 12), "popover-foreground": v(h, 28, 12), "muted-foreground": v(h, 16, 34),
    };
  return Object.entries(fichas).map(([k, x]) => `--${k}-hsl:${x}${I}`).join(";");
}

/** La superficie de los paneles con color escrito a mano (negro translúcido) en modo oscuro. */
const PANELES = `[class*=" bg-black/"][class*="backdrop-blur"]:not([class*="inset-0"]),[class^="bg-black/"][class*="backdrop-blur"]:not([class*="inset-0"])`;
/** Los menús sin estilo propio siguen el material; con estilo, mandan sus colores. */
const MENUS = `[data-trinity-curtain]:not([data-menu-estilo]) :is([data-menu-fondo][class*="bg-black/"],[data-menu-superficie]),.omni-dock-pill:not([data-menu-estilo])`;
/** Tarjetas de cristal sin tema propio: su texto va en blanco fijo, así que en claro se devuelve a la tinta. */
const CRISTAL = `[data-component="crystal-card"]:not(.crystal-widget)`;
/** `.liquid-glass-panel` se fija con reglas muy específicas en globals.css: se repite para ganarlas. */
const PANEL_NAV = ".liquid-glass-panel".repeat(6);
const TARJETAS = `.bg-card,[data-component="card"],.liquid-glass-ui,.glass-card`;

export function cssMaterial(p: PartesMaterial): string {
  const t = resolverTransparencia(p.transparencia);
  const o = resolverTono("oscuro", p.oscuro);
  const c = resolverTono("claro", p.claro);
  const css: string[] = [];

  if (o) {
    css.push(
      `${OSCURO}{${fichasTono("oscuro", o)}}`,
      `${OSCURO} body{background:linear-gradient(145deg,hsl(${o.h} ${o.s}% ${o.l}%),hsl(${o.h} ${o.s}% ${Math.round(o.l * 0.5)}%)) fixed${I}}`,
      `${OSCURO} :is(.crystal-widget,[data-component="crystal-card"]){--crystal-base:hsl(${o.h} ${o.s}% ${o.l + 3}% / .88)${I};--crystal-deep:hsl(${o.h} ${o.s}% ${Math.round(o.l * 0.6)}% / .92)${I}}`,
    );
  }
  if (c) {
    css.push(
      `${CLARO}{${fichasTono("claro", c)}}`,
      `${CLARO} body{background:linear-gradient(160deg,hsl(${c.h} ${c.s}% ${Math.min(100, c.l + 2)}%),hsl(${c.h} ${c.s}% ${c.l - 2}%)) fixed${I}}`,
    );
  }

  if (t || o) {
    const op = t?.opacidad ?? 0.72;
    // Los paneles que flotan sobre fotos o texto conservan un mínimo para que se lea.
    css.push(`${OSCURO} :is(${PANELES},${MENUS}){background-color:hsl(var(--card-hsl) / ${Math.max(0.55, op)})${I}}`);
  }
  if (t || c) css.push(`${CLARO} .omni-dock-pill:not([data-menu-estilo]){background-color:hsl(var(--card-hsl) / ${Math.max(0.6, t?.opacidad ?? 0.72)})${I}}`);

  if (t || c) css.push(`${CLARO} ${CRISTAL} .liquid-crystal-text{color:hsl(var(--card-foreground-hsl))${I};text-shadow:none${I}}`);

  if (t) {
    const flotante = Math.max(0.84, t.opacidad);
    const filtro = t.desenfoque > 0 ? `blur(${t.desenfoque}px) saturate(${1 + t.brillo})` : "none";
    const blur = `-webkit-backdrop-filter:${filtro}${I};backdrop-filter:${filtro}${I}`;
    const filo = t.brillo > 0 ? `inset 0 1px 0 rgb(255 255 255 / ${t.brillo})` : "none";
    css.push(
      `html{--glass-blur:${t.desenfoque}px${I};--glass-opacity:${t.opacidad}${I}}`,
      `:is(${TARJETAS},${CRISTAL},${PANEL_NAV}){background-color:hsl(var(--card-hsl) / ${t.opacidad})${I};${blur}}`,
      `:is(${TARJETAS},${PANEL_NAV}){background-image:none${I}}`,
      // Tinta oscura sobre una foto oscura no se lee: en claro la tarjeta nunca baja de aquí.
      `${CLARO} :is(${TARJETAS},${CRISTAL},${PANEL_NAV}){background-color:hsl(var(--card-hsl) / ${Math.max(0.58, t.opacidad)})${I}}`,
      `:is(.bg-card,[data-component="card"],.liquid-glass-ui){--tw-ring-shadow:${filo === "none" ? "0 0 #0000" : filo}${I}}`,
      `[data-component="crystal-card"] .crystal-bg-layer{opacity:${t.opacidad}${I};animation:none${I}}`,
      `[data-component="crystal-card"]{${blur}}`,
      // Lo que se abre encima de otra cosa nunca baja del mínimo legible.
      `:is(.bg-popover,[role="dialog"][data-state][class*="bg-"]:not([data-trinity-curtain])){background:hsl(var(--popover-hsl) / ${flotante})${I}}`,
      `:is(${PANELES}){${blur}}`,
      // Sin desenfoque (modos de ahorro), menos transparencia: el texto manda.
      `html:is([data-perf="eco"],[data-rendimiento="eficiente"],[data-rendimiento-efectivo="eficiente"]) :is(${TARJETAS},${PANEL_NAV},[data-component="crystal-card"],${PANELES}){-webkit-backdrop-filter:none${I};backdrop-filter:none${I}}`,
      `html:is([data-perf="eco"],[data-rendimiento="eficiente"],[data-rendimiento-efectivo="eficiente"]) :is(${TARJETAS},${CRISTAL},${PANEL_NAV}){background-color:hsl(var(--card-hsl) / ${Math.max(0.9, t.opacidad)})${I}}`,
    );
  }
  return css.join("\n");
}
