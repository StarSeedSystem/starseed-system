/**
 * De un `EstiloMenu` a lo que se pinta (EST1222B) — PURO.
 *
 *   · `atributosMenu` + `variablesMenu`: lo que cambia de un estilo a otro (atributos y variables CSS).
 *   · `CSS_MENUS`: una sola hoja, igual para todos los estilos, que solo existe en la página cuando hay algún
 *     estilo puesto. Sin estilo no se carga nada y los menús son exactamente los de siempre.
 *
 * Los menús llevan su color de identidad escrito en clases (esmeralda, ámbar, cian). En vez de tocar decenas de
 * piezas, la hoja lleva esas clases al acento del estilo SOLO dentro del menú que las usa; los colores de estado
 * (rojo de error, verde de «encendido» en Control…) se quedan.
 */

import type { OrillaMenu } from "../seleccion";
import { aRgb, contraste, esquemaDe, fondoMedio, legible, mezclar, type EstiloMenu, type LetraMenu } from "./modelo";
import { mascaraMotivo } from "./motivos";

export const LETRAS_CSS: Record<LetraMenu, string> = {
  sistema: "inherit",
  redonda: "var(--font-outfit), ui-rounded, sans-serif",
  serif: "ui-serif, 'Iowan Old Style', Georgia, 'Times New Roman', serif",
  geometrica: "var(--font-headline), sans-serif",
  maquina: "var(--font-code), ui-monospace, Menlo, monospace",
};

function hsl(hex: string): string {
  const [r, g, b] = aRgb(hex).map((c) => c / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${Math.round(h * 60)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}
const rgba = (hex: string, a: number) => `rgba(${aRgb(hex).join(",")},${Math.round(a * 1000) / 1000})`;

/** De dónde viene la luz del menú: del borde por el que sale. */
const LUZ: Record<OrillaMenu, string> = {
  zenith: "70% 45% at 50% 0%", horizon: "75% 45% at 0% 12%", logic: "75% 45% at 100% 12%", anchor: "60% 120% at 50% 100%",
};

/** Como mínimo así de opaco donde no hay desenfoque (táctil y modo eco): el texto manda. */
export const OPACIDAD_SIN_DESENFOQUE = 0.95;

/** Negro o blanco puros: el mejor de los dos siempre llega a 4,5 sobre cualquier color. */
const sobre = (color: string) => (contraste("#000000", color) >= contraste("#ffffff", color) ? "#000000" : "#ffffff");

export function atributosMenu(e: EstiloMenu): Record<string, string> {
  return {
    "data-menu-estilo": e.id,
    "data-menu-esquema": esquemaDe(e),
    "data-menu-borde": e.borde,
    "data-menu-esquinas": e.esquinas,
    "data-menu-entrada": e.entrada,
    "data-menu-tirador": e.tirador,
    "data-menu-letra": e.letra,
    "data-menu-densidad": e.densidad,
  };
}

export function acentoDe(e: EstiloMenu, orilla: OrillaMenu): string { return e.acentos[orilla]; }

export function variablesMenu(e: EstiloMenu, orilla: OrillaMenu): Record<string, string> {
  const { desde, hasta, angulo } = e.fondo;
  const medio = fondoMedio(e);
  const acento = e.acentos[orilla];
  const claro = esquemaDe(e) === "claro";
  // El extremo del degradado que peor contrasta con la tinta decide si el acento se lee como texto.
  const peor = contraste(e.tinta, desde) < contraste(e.tinta, hasta) ? desde : hasta;
  const acentoTexto = legible(acento, peor, e.tinta, 4.6);
  const fondo = (op: number) =>
    `radial-gradient(${LUZ[orilla]}, ${rgba(acento, 0.05 + e.brillo * (claro ? 0.12 : 0.2))}, transparent 75%), linear-gradient(${angulo}deg, ${rgba(desde, op)}, ${rgba(hasta, op)})`;
  const motivo = e.motivos[orilla];
  const m = mascaraMotivo(motivo);
  const [a, b, c] = [e.acentos.zenith, e.acentos.horizon, e.acentos.anchor];
  const superficie = mezclar(medio, claro ? "#ffffff" : e.tinta, claro ? 0.55 : 0.07);
  return {
    "--menu-fondo": fondo(e.opacidad),
    "--menu-fondo-firme": fondo(Math.max(e.opacidad, OPACIDAD_SIN_DESENFOQUE)),
    "--menu-solido": medio,
    "--menu-blur": `${e.desenfoque}px`,
    "--menu-tinta": e.tinta,
    "--menu-acento": acento,
    "--menu-acento-texto": acentoTexto,
    "--menu-sobre-acento": sobre(acento),
    "--menu-superficie": superficie,
    "--menu-halo": e.brillo > 0 ? `0 0 ${Math.round(14 + e.brillo * 40)}px ${rgba(acento, 0.1 + e.brillo * 0.35)}` : "0 0 0 transparent",
    "--menu-sombra": claro ? "0 24px 60px rgba(30,40,60,.22)" : "0 28px 70px rgba(0,0,0,.55)",
    "--menu-letra": LETRAS_CSS[e.letra],
    "--menu-motivo": m?.url ?? "none",
    "--menu-motivo-tamano": m?.tamano ?? "auto",
    "--menu-motivo-fuerza": String(Math.round((motivo === "aurora" ? e.fuerzaMotivo * 0.75 : e.fuerzaMotivo * (claro ? 0.6 : 0.5)) * 100) / 100),
    "--menu-motivo-fondo": motivo === "aurora"
      ? `radial-gradient(60% 34% at 22% 14%, ${rgba(a, 0.55)}, transparent), radial-gradient(52% 40% at 82% 30%, ${rgba(b, 0.42)}, transparent), radial-gradient(70% 36% at 48% 92%, ${rgba(c, 0.4)}, transparent)`
      : motivo === "ninguno" ? "none" : `linear-gradient(${acento}, ${acento})`,
    // Los componentes comunes (interruptores, campos, botones) siguen los colores del menú.
    "--foreground-hsl": hsl(e.tinta), "--card-foreground-hsl": hsl(e.tinta), "--popover-foreground-hsl": hsl(e.tinta),
    "--secondary-foreground-hsl": hsl(e.tinta), "--accent-foreground-hsl": hsl(e.tinta),
    "--background-hsl": hsl(medio), "--card-hsl": hsl(superficie), "--popover-hsl": hsl(superficie),
    "--muted-hsl": hsl(mezclar(medio, e.tinta, 0.12)), "--secondary-hsl": hsl(mezclar(medio, e.tinta, 0.14)), "--accent-hsl": hsl(mezclar(medio, acento, 0.25)),
    "--muted-foreground-hsl": hsl(mezclar(medio, e.tinta, 0.74)),
    "--border-hsl": hsl(mezclar(medio, e.tinta, 0.2)), "--input-hsl": hsl(mezclar(medio, e.tinta, 0.22)),
    "--primary-hsl": hsl(acento), "--ring-hsl": hsl(acento),
    "--primary-foreground-hsl": hsl(sobre(acento)),
  };
}

/* ── La hoja común ── */

/** Familias de Tailwind con las que cada menú escribe su identidad. */
const IDENTIDAD: Record<OrillaMenu, readonly string[]> = {
  zenith: ["cyan", "sky"], horizon: ["emerald", "lime", "teal"], logic: ["amber", "yellow", "orange"], anchor: ["rose"],
};
const TONOS = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
/** Tonos legibles sobre fondo claro para los colores de estado, que están pensados para fondo oscuro. */
const ESTADO_EN_CLARO: Record<string, string> = {
  red: "#a01d1d", rose: "#9c2342", emerald: "#125a3d", green: "#185a2d", lime: "#3e5c11", teal: "#105852", amber: "#754908",
  yellow: "#675009", orange: "#8a3d0f", cyan: "#0f5669", sky: "#14537a", blue: "#2456b0", indigo: "#4447b8", violet: "#6a3fb8", purple: "#7636ad", fuchsia: "#93319b", pink: "#a82f6c",
};

const R = "[data-menu-estilo]";
/** Clase que empieza por `p`, sea la primera del atributo o no (nunca una variante como `hover:`). */
const clase = (raiz: string, p: string, fin = "") => `${raiz} [class^="${p}"]${fin},${raiz} [class*=" ${p}"]${fin}`;
const mezcla = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`;

function identidad(orilla: OrillaMenu): string {
  const raiz = `${R}[data-menu-orilla="${orilla}"]`;
  const AC = "var(--menu-acento)", TX = "var(--menu-acento-texto)", TI = "var(--menu-tinta)";
  return IDENTIDAD[orilla].map((f) => {
    const exactas = (p: string, tonos: readonly number[]) => tonos.map((t) => `${raiz} [class~="${p}-${f}-${t}"]`).join(",");
    const claros = TONOS.slice(0, 3);
    return [
      `${clase(raiz, `text-${f}-`)}{color:${TX}}`,
      ...claros.map((t) => `${clase(raiz, `text-${f}-${t}`)}{color:${mezcla(TI, 76)}}`),
      `${exactas("text", claros)}{color:color-mix(in srgb, ${TI} 78%, ${TX})}`,
      `${clase(raiz, `bg-${f}-`)}{background-color:${mezcla(AC, 16)}}`,
      `${exactas("bg", TONOS.slice(3, 7))}{background-color:${AC}}`,
      `${clase(raiz, `border-${f}-`)}{border-color:${mezcla(AC, 38)}}`,
      `${clase(raiz, `from-${f}-`)}{--tw-gradient-from:${mezcla(AC, 24)} var(--tw-gradient-from-position)}`,
      `${clase(raiz, `via-${f}-`)}{--tw-gradient-stops:var(--tw-gradient-from), ${mezcla(AC, 14)} var(--tw-gradient-via-position), var(--tw-gradient-to)}`,
      `${clase(raiz, `to-${f}-`)}{--tw-gradient-to:${mezcla(AC, 10)} var(--tw-gradient-to-position)}`,
      `${exactas("from", TONOS.slice(3, 7))}{--tw-gradient-from:${AC} var(--tw-gradient-from-position)}`,
      `${exactas("to", TONOS.slice(3, 7))}{--tw-gradient-to:color-mix(in srgb, ${AC} 75%, ${TI}) var(--tw-gradient-to-position)}`,
      `${raiz} [class*="ring-${f}-"]{--tw-ring-color:${mezcla(AC, 65)}}`,
      `${raiz} [class*="hover:text-${f}-"]:hover{color:${TX}}`,
      `${raiz} [class*="hover:bg-${f}-"]:hover{background-color:${mezcla(AC, 24)}}`,
      `${raiz} [class*="hover:border-${f}-"]:hover{border-color:${mezcla(AC, 65)}}`,
      `${raiz} [class*="focus:border-${f}-"]:focus{border-color:${AC}}`,
      `${raiz} [class*="[state=active]:bg-${f}-"][data-state="active"],${raiz} [class*="[state=checked]:bg-${f}-"][data-state="checked"]{background-color:${mezcla(AC, 30)}}`,
      `${raiz} [class*="[state=active]:text-${f}-"][data-state="active"]{color:color-mix(in srgb, ${TI} 60%, ${TX})}`,
      `${raiz} [class*="[state=active]:border-${f}-"][data-state="active"]{border-color:${mezcla(AC, 60)}}`,
    ].join("\n");
  }).join("\n");
}

function esquemaClaro(): string {
  const raiz = `${R}[data-menu-esquema="claro"]`, TI = "var(--menu-tinta)";
  return [
    `${clase(raiz, "text-white")},${raiz} [class*="hover:text-white"]:hover{color:${mezcla(TI, 82)}}`,
    `${raiz} [class~="text-white"]{color:${TI}}`,
    `${clase(raiz, "text-foreground/")}{color:${mezcla(TI, 80)}}`,
    `${raiz} [class~="text-black"]{color:var(--menu-sobre-acento)}`,
    `${clase(raiz, "bg-white/")}{background-color:${mezcla(TI, 6)}}`,
    `${raiz} [class*="hover:bg-white/"]:hover{background-color:${mezcla(TI, 12)}}`,
    `${raiz} [class*="[state=unchecked]:bg-white"][data-state="unchecked"]{background-color:${mezcla(TI, 28)}}`,
    `${clase(raiz, "bg-black/")}{background-color:${mezcla(TI, 7)}}`,
    `${clase(raiz, "border-white/")},${clase(raiz, "border-black/")}{border-color:${mezcla(TI, 18)}}`,
    `${clase(raiz, "ring-white/")}{--tw-ring-color:${mezcla(TI, 14)}}`,
    `${clase(raiz, "from-black")}{--tw-gradient-from:${mezcla("var(--menu-solido)", 90)} var(--tw-gradient-from-position)}`,
    `${clase(raiz, "from-white/")}{--tw-gradient-from:${mezcla(TI, 7)} var(--tw-gradient-from-position)}`,
    `${clase(raiz, "to-black")},${clase(raiz, "to-white/")}{--tw-gradient-to:${mezcla(TI, 4)} var(--tw-gradient-to-position)}`,
    `${clase(raiz, "via-black")}{--tw-gradient-stops:var(--tw-gradient-from), ${mezcla(TI, 4)} var(--tw-gradient-via-position), var(--tw-gradient-to)}`,
    // Los colores de estado pensados para fondo oscuro se oscurecen; la identidad va después y manda.
    ...Object.entries(ESTADO_EN_CLARO).map(([f, c]) => `${clase(raiz, `text-${f}-`)}{color:${c}}`),
    ...SUELTOS_EN_CLARO.map(([h, c]) => `${raiz} [class~="text-[${h}]"]{color:${c}}`),
    `${raiz} [class*="drop-shadow"]{filter:none}`,
  ].join("\n");
}

/** Colores escritos a mano (`text-[#FFBF00]`) del Exocortex, con su equivalente legible sobre claro. */
const SUELTOS_EN_CLARO: ReadonlyArray<readonly [string, string]> = [
  ["#FFBF00", ESTADO_EN_CLARO.amber], ["#39FF14", ESTADO_EN_CLARO.green], ["#c9f9d3", ESTADO_EN_CLARO.green], ["#dcfce7", ESTADO_EN_CLARO.green],
  ["#7fb8ff", ESTADO_EN_CLARO.blue], ["#bfe0ff", ESTADO_EN_CLARO.blue], ["#007FFF", ESTADO_EN_CLARO.blue],
  ["#e9d5ff", ESTADO_EN_CLARO.violet], ["#c4b5fd", ESTADO_EN_CLARO.violet],
];

/** El chat del Exocortex trae su propia hoja (`.axc-*`) con colores fijos. */
function chatExocortex(): string {
  const TI = "var(--menu-tinta)", AC = "var(--menu-acento)", r = (s: string) => s.split(",").map((x) => `${R} ${x.trim()}`).join(",");
  return [
    `${r(".axc-root")}{color:${TI};background:${mezcla("var(--menu-superficie)", 55)};border-color:${mezcla(AC, 24)};box-shadow:none;border-radius:var(--menu-radio-dentro);-webkit-backdrop-filter:none;backdrop-filter:none}`,
    `${r(".axc-root::before")}{background:linear-gradient(90deg, transparent, ${AC}, transparent)}`,
    `${r(".axc-card,.axc-process-detail")}{background:${mezcla(TI, 5)};border-color:${mezcla(TI, 14)};box-shadow:none;color:${mezcla(TI, 85)}}`,
    `${r(".axc-label,.axc-process-toggle,.axc-live.off")}{color:${mezcla(TI, 72)}}`,
    `${r(".axc-chip,.axc-btn")}{background:${mezcla(TI, 6)};border-color:${mezcla(TI, 18)};color:${mezcla(TI, 86)}}`,
    `${r(".axc-btn.azure,.axc-btn.lime,.axc-btn.amber,.axc-mic,.axc-send,.axc-live.on")}{background:${mezcla(AC, 16)};border-color:${mezcla(AC, 45)};color:var(--menu-acento-texto)}`,
    `${r(".axc-btn.crimson")}{color:${TI}}`,
    `${r(".axc-chip:hover,.axc-chip[data-active=\"true\"],.axc-mic.on")}{background:${AC};border-color:transparent;color:var(--menu-sobre-acento);box-shadow:none}`,
    `${r(".axc-msg.user")}{background:${mezcla(AC, 24)};border-color:${mezcla(AC, 45)};color:${TI};box-shadow:none}`,
    `${r(".axc-msg.aurora")}{background:${mezcla(TI, 7)};border-color:${mezcla(TI, 18)};color:${TI};box-shadow:none}`,
    `${r(".axc-inputrow,.axc-bar")}{background:${mezcla("var(--menu-superficie)", 80)};border-color:${mezcla(TI, 20)};box-shadow:none}`,
    `${r(".axc-inputrow:focus-within,.axc-bar:focus-within")}{border-color:${AC};box-shadow:0 0 0 3px ${mezcla(AC, 22)}}`,
    `${r(".axc-input,.axc-bar-input")}{color:${TI}}`,
    `${r(".axc-input::placeholder,.axc-bar-input::placeholder")}{color:${mezcla(TI, 66)}}`,
    `${r(".axc-bar-ico,.axc-process-link,.axe-chat-saved,.axe-chat-linked")}{color:var(--menu-acento-texto)}`,
    `${r(".axc-tool,.axc-toolico,.axc-tbtn,.axc-select,.axc-tree-act,.axc-tree-new")}{background-color:${mezcla(TI, 7)};border-color:${mezcla(TI, 18)};color:${mezcla(TI, 86)}}`,
    `${r(".axc-tool:hover,.axc-toolico:hover,.axc-toolico.on,.axc-tbtn:hover,.axc-tbtn.primary,.axc-tree-act:hover,.axc-tree-new:hover")}{background-color:${mezcla(AC, 20)};border-color:${mezcla(AC, 50)};color:${TI}}`,
    `${r(".axc-toolmenu,.axc-view-tree>.axc-tree")}{background:var(--menu-superficie);border-color:${mezcla(TI, 20)};color:${TI}}`,
    `${r(".axc-switch")}{background:${mezcla(TI, 24)}}`,
    `${r(".axc-switch[aria-checked=\"true\"]")}{background:${AC}}`,
    `${r(".axc-tree-row,.axc-tree-title,.axc-tree-titletext,.axc-tree-edit,.axc-tree-head,.axc-tree-archrow")}{color:${TI}}`,
    `${r(".axc-tree-row:hover,.axc-tree-archrow:hover")}{background:${mezcla(TI, 8)}}`,
    `${r(".axc-tree-row.active")}{background:${mezcla(AC, 20)};border-color:${mezcla(AC, 45)}}`,
    `${r(".axc-tree-count,.axc-tree-empty,.axc-tree-foot,.axc-tree-caret,.axc-tree-archtoggle,.axc-role")}{color:${mezcla(TI, 74)}}`,
    // El explorador de chats (`.axe-*`).
    `${r(".axe-modehint,.axe-empty,.axe-folder-hint,.axe-folder-count,.axe-chat-sub,.axe-chat-badge,.axe-reshit-sub,.axe-resgroup-head,.axe-axis-btn,.axe-act")}{color:${mezcla(TI, 74)}}`,
    `${r(".axe-folder-name,.axe-chat-title,.axe-reshit-label,.axe-linkbar,.axe-axis-btn:hover,.axe-chat-title:hover,.axe-act:hover")}{color:${TI}}`,
    `${r(".axe-axis,.axe-folder,.axe-chat,.axe-resgroup,.axe-empty,.axe-act")}{background:${mezcla(TI, 5)};border-color:${mezcla(TI, 14)}}`,
    `${r(".axe-folder-head:hover,.axe-chat:hover,.axe-reshit:hover")}{background:${mezcla(TI, 9)}}`,
    `${r(".axe-chat.linksel,.axe-act:hover")}{background:${mezcla(AC, 18)};border-color:${mezcla(AC, 50)}}`,
    `${r(".axe-axis-btn[data-active=\"true\"]")}{background:${AC};color:var(--menu-sobre-acento)}`,
  ].join("\n");
}

const ESQUINAS: Record<string, { libre: string; dentro: string; dock: string }> = {
  suaves: { libre: "1.75rem", dentro: "1.4rem", dock: "2rem" },
  rectas: { libre: "0.4rem", dentro: "0.3rem", dock: "0.6rem" },
  amplias: { libre: "2.6rem", dentro: "1.8rem", dock: "2.6rem" },
  corte: { libre: "1.5rem", dentro: "0.5rem", dock: "1.1rem" },
  hoja: { libre: "2.8rem 0.6rem 2.8rem 0.6rem", dentro: "1.8rem 0.5rem 1.8rem 0.5rem", dock: "2.4rem 0.7rem 2.4rem 0.7rem" },
  arco: { libre: "3.4rem 3.4rem 0.8rem 0.8rem", dentro: "2rem 2rem 0.6rem 0.6rem", dock: "2.4rem 2.4rem 0.7rem 0.7rem" },
};

function esquinas(): string {
  return Object.entries(ESQUINAS).map(([k, v]) => {
    const s = `${R}[data-menu-esquinas="${k}"]`;
    const unica = v.libre.split(" ")[0];
    return `${s}{--menu-radio-dentro:${v.dentro};border-radius:${v.libre}}
${s}[data-menu-orilla="anchor"]{border-radius:${v.dock}}
@media (max-width:767px){${s}[data-lado="izquierda"]{border-radius:0 ${unica} ${unica} 0}${s}[data-lado="derecha"]{border-radius:${unica} 0 0 ${unica}}}`;
  }).join("\n") + `
${R}[data-menu-esquinas="corte"],${R}[data-menu-esquinas="corte"]>[data-menu-capa]{corner-shape:bevel}
@supports not (corner-shape:bevel){${R}[data-menu-esquinas="corte"]{border-radius:.5rem}}`;
}

export const CSS_MENUS: string = [
  // El menú: fondo propio debajo del contenido; las capas de siempre se retiran.
  `${R}[data-menu-orilla][data-menu-borde]{background:none;border:0 solid transparent;color:var(--menu-tinta);box-shadow:var(--menu-sombra),var(--menu-halo);font-family:var(--menu-letra);-webkit-backdrop-filter:none;backdrop-filter:none}`,
  `${R}[data-menu-orilla]::before,${R}[data-menu-orilla]::after{display:none}`,
  `${R} [data-menu-fondo]{display:none}`,
  `${R} [data-boton-cerrar]{--acento:var(--menu-acento)!important;background:${mezcla("var(--menu-superficie)", 82)};border-color:${mezcla("var(--menu-acento)", 45)};color:var(--menu-acento-texto);box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none}`,
  `${R} [data-menu-superficie]{background:none;border-color:transparent;box-shadow:none;color:var(--menu-tinta);--tw-ring-color:transparent;-webkit-backdrop-filter:none;backdrop-filter:none}`,
  `${R} :is(h1,h2,h3,h4,.font-headline){font-family:inherit}`,
  `${R}>[data-menu-capa]{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden}`,
  `${R}>[data-menu-capa="fondo"]{background:var(--menu-fondo);-webkit-backdrop-filter:blur(var(--menu-blur)) saturate(1.25);backdrop-filter:blur(var(--menu-blur)) saturate(1.25)}`,
  // Las muestras de la galería van muchas a la vez: sin desenfoque propio.
  `[data-menu-previa]>[data-menu-capa="fondo"]{-webkit-backdrop-filter:none;backdrop-filter:none}`,
  `${R}>[data-menu-capa="motivo"]{background:var(--menu-motivo-fondo);opacity:var(--menu-motivo-fuerza);-webkit-mask:var(--menu-motivo) 0 0/var(--menu-motivo-tamano);mask:var(--menu-motivo) 0 0/var(--menu-motivo-tamano)}`,
  `${R}>[data-menu-capa="marco"]{z-index:60;border:1px solid ${mezcla("var(--menu-acento)", 34)}}`,
  `${R}[data-menu-borde="ninguno"]>[data-menu-capa="marco"]{border-color:transparent}`,
  `${R}[data-menu-borde="doble"]>[data-menu-capa="marco"]{border-color:${mezcla("var(--menu-acento)", 60)};outline:1px solid ${mezcla("var(--menu-acento)", 30)};outline-offset:-6px}`,
  `${R}[data-menu-borde="neon"]>[data-menu-capa="marco"]{border:1.5px solid var(--menu-acento);box-shadow:inset 0 0 18px ${mezcla("var(--menu-acento)", 32)}}`,
  `${R}[data-menu-borde="grabado"]>[data-menu-capa="marco"]{border-color:transparent;box-shadow:inset 0 1.5px 0 ${mezcla("#fff", 26)},inset 0 -2px 0 ${mezcla("#000", 45)},inset 0 0 0 1px ${mezcla("var(--menu-acento)", 22)}}`,
  `${R}[data-menu-borde="punteado"]>[data-menu-capa="marco"]{border:1.5px dashed ${mezcla("var(--menu-acento)", 55)}}`,
  `@media (hover:none) and (pointer:coarse){${R}>[data-menu-capa="fondo"]{background:var(--menu-fondo-firme)}}`,
  `html[data-perf="eco"] ${R}>[data-menu-capa="fondo"]{background:var(--menu-fondo-firme);-webkit-backdrop-filter:none;backdrop-filter:none}`,
  // El dock lo tapa casi todo su contenido: el marco no puede quedar encima de los iconos.
  `${R}[data-menu-orilla="anchor"]>[data-menu-capa="marco"]{z-index:0}`,
  esquinas(),
  // Entradas: solo opacidad y transform; con movimiento reducido la cortina ya no anima.
  `[data-trinity-curtain][data-menu-entrada="fundir"][data-lado]{--cortina-desde:none}`,
  `[data-trinity-curtain][data-menu-entrada="flotar"][data-lado]{--cortina-desde:translate3d(0,28px,0) scale(.95)}`,
  `[data-trinity-curtain][data-menu-entrada="desplegar"][data-lado]{--cortina-desde:scale3d(.25,1,1)}`,
  `[data-trinity-curtain][data-menu-entrada="desplegar"][data-lado="arriba"]{--cortina-desde:scale3d(1,.25,1)}`,
  // Tiradores.
  `[data-menu-tirador] [data-tirador-cortina]>span,[data-tirador-cortina][data-menu-tirador]>span{background:var(--menu-acento)}`,
  `[data-menu-tirador="linea"] [data-tirador-cortina]>span,[data-tirador-cortina][data-menu-tirador="linea"]>span{border-radius:0;box-shadow:none;scale:.5 1}`,
  `[data-menu-tirador="linea"] [data-tirador-cortina="zenith"]>span,[data-tirador-cortina="anchor"][data-menu-tirador="linea"]>span{scale:1 .5}`,
  `[data-menu-tirador="gema"] [data-tirador-cortina]>span,[data-tirador-cortina][data-menu-tirador="gema"]>span{width:12px;height:12px;border-radius:2px;rotate:45deg}`,
  `[data-menu-tirador="puntos"] [data-tirador-cortina]>span,[data-tirador-cortina][data-menu-tirador="puntos"]>span{width:5px;height:35px;border-radius:0;box-shadow:none;background:radial-gradient(circle at center, var(--menu-acento) 2.2px, transparent 2.6px) center/5px 11px}`,
  `[data-menu-tirador="puntos"] [data-tirador-cortina="zenith"]>span,[data-tirador-cortina="anchor"][data-menu-tirador="puntos"]>span{width:35px;height:5px;background-size:11px 5px}`,
  `[data-menu-tirador="hoja"] [data-tirador-cortina]>span,[data-tirador-cortina][data-menu-tirador="hoja"]>span{width:10px;height:26px;border-radius:100% 0}`,
  `[data-menu-tirador="hoja"] [data-tirador-cortina="zenith"]>span,[data-tirador-cortina="anchor"][data-menu-tirador="hoja"]>span{width:26px;height:10px}`,
  // Densidad: solo el aire entre bloques; los botones conservan su área táctil.
  `${R}[data-menu-densidad="compacta"] [data-menu-cuerpo]{gap:.75rem}${R}[data-menu-densidad="amplia"] [data-menu-cuerpo]{gap:1.9rem}`,
  `${R}[data-menu-densidad="compacta"] [data-menu-cuerpo] :is(.space-y-4,.space-y-5,.space-y-6)>:not([hidden])~:not([hidden]){margin-top:.65rem}`,
  `${R}[data-menu-densidad="amplia"] [data-menu-cuerpo] :is(.space-y-4,.space-y-5,.space-y-6)>:not([hidden])~:not([hidden]){margin-top:1.75rem}`,
  esquemaClaro(),
  (Object.keys(IDENTIDAD) as OrillaMenu[]).map(identidad).join("\n"),
  chatExocortex(),
].join("\n");
