/**
 * De un estilo (dato) a CSS (EST1222B) — PURO: devuelve objetos de estilo, no toca el DOM.
 *
 * Capas, de atrás a delante: material (color + luz + brillo), textura, contenido y borde. El
 * contenido no se reescribe: los ~100 widgets llevan sus blancos y sus acentos escritos a mano, así
 * que el tono claro y los tintes se consiguen con un filtro sobre todo el contenido. Lo que debe
 * conservar sus colores (fotos, vídeos, lienzos y lo marcado `data-tal-cual`) se vuelve a girar en
 * `marco-estilo.module.css`.
 */
import type { CSSProperties } from "react";
import type { EstiloWidget, FormaEstilo, Letra, Textura, TinteContenido } from "./modelo";

export interface OpcionesPintado {
  /** Acento del widget, para los estilos que no imponen el suyo. */
  acento: string;
  acento2: string;
  /** El aparato puede con desenfoque y halos. */
  vivo: boolean;
}

export interface PinturaEstilo {
  acento: string;
  acento2: string;
  /** Los mismos acentos para usar DENTRO del contenido: en tono claro van girados, y el filtro los devuelve a su color. */
  dentro: { acento: string; acento2: string };
  radio: string;
  material: CSSProperties | null;
  textura: CSSProperties | null;
  borde: CSSProperties | null;
  contenido: CSSProperties;
  /** Aire alrededor de los widgets sin caja propia. */
  margen: number;
}

export function alfa(hex: string, a: number): string {
  const v = Math.round(Math.max(0, Math.min(1, a)) * 1000) / 1000;
  return `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(",")},${v})`;
}

const RADIO: Record<FormaEstilo, string> = {
  recta: "3px", suave: "14px", redonda: "24px", capsula: "38px", hoja: "44px 12px 44px 12px", pestana: "6px 32px 32px 32px",
};

const FUENTE: Record<Letra, string | undefined> = {
  sistema: undefined,
  titular: "var(--font-outfit), var(--font-headline), system-ui, sans-serif",
  maquina: "var(--font-code), ui-monospace, 'SF Mono', Menlo, monospace",
  serif: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', serif",
  redondeada: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', var(--font-outfit), system-ui, sans-serif",
};
export const fuenteDe = (l: Letra): string | undefined => FUENTE[l];

const svg = (w: number, h: number, dentro: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>${dentro}</svg>`)}")`;

/** Estrellas fijas (ángulo áureo): iguales en cada render y en cada aparato. */
const ESTRELLAS = Array.from({ length: 26 }, (_, i) => {
  const x = (i * 61.8034 * 2.3) % 180, y = (i * 38.1966 * 3.1) % 180;
  return `<circle cx='${x.toFixed(1)}' cy='${y.toFixed(1)}' r='${[0.6, 0.9, 1.5][i % 3]}' fill-opacity='${[0.5, 0.8, 1][(i * 2) % 3]}'/>`;
}).join("");

/** La textura como fondo repetible, dibujada con el color `c`. */
export function fondoTextura(t: Textura, c: string, c2: string): CSSProperties | null {
  switch (t) {
    case "ninguna": return null;
    case "puntos": return { backgroundImage: `radial-gradient(${c} 1.4px, transparent 1.6px)`, backgroundSize: "9px 9px" };
    case "lineas": return { backgroundImage: `linear-gradient(transparent calc(100% - 1px), ${c} 0)`, backgroundSize: "100% 26px" };
    case "cuadricula": return { backgroundImage: `linear-gradient(${c} 1px, transparent 1px), linear-gradient(90deg, ${c} 1px, transparent 1px)`, backgroundSize: "22px 22px" };
    case "tramado": return { backgroundImage: `repeating-linear-gradient(0deg, ${c} 0 .5px, transparent .5px 3px), repeating-linear-gradient(90deg, ${c} 0 .5px, transparent .5px 3px)` };
    case "barrido": return { backgroundImage: `repeating-linear-gradient(0deg, ${c} 0 1px, transparent 1px 4px)` };
    case "vetas": return { backgroundImage: `repeating-linear-gradient(118deg, ${c} 0 1px, transparent 1px 13px, ${c2} 13px 14px, transparent 14px 31px)` };
    case "grano": return { backgroundImage: svg(140, 140, `<filter id='g'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2'/><feColorMatrix values='0 0 0 0 1 0 0 0 0 .85 0 0 0 0 .7 0 0 0 .9 -.25'/></filter><rect width='140' height='140' filter='url(#g)' opacity='.5'/>`), backgroundSize: "140px 140px" };
    case "ondas": return { backgroundImage: svg(80, 24, `<path d='M0 12C13 2 27 2 40 12S67 22 80 12' fill='none' stroke='${c}' stroke-width='1.2'/>`), backgroundSize: "80px 24px" };
    case "estrellas": return { backgroundImage: svg(180, 180, `<g fill='${c}'>${ESTRELLAS}</g>`), backgroundSize: "180px 180px" };
    case "hojas": return { backgroundImage: svg(96, 96, `<g fill='none' stroke='${c}' stroke-width='1.1'><path d='M14 44C14 24 30 14 46 12 46 32 34 46 14 44ZM14 44 40 18'/><path d='M58 92C54 74 66 60 84 56 88 74 76 90 58 92ZM58 92 80 62'/></g>`), backgroundSize: "96px 96px" };
    case "hexagonos": return { backgroundImage: svg(56, 97, `<path d='M28 1 55 16.5V48L28 64 1 48V16.5ZM28 64V97M1 48-27 64M55 48 83 64' fill='none' stroke='${c}' stroke-width='1.1'/>`), backgroundSize: "56px 97px" };
    case "flor": {
      const r = 24, h = r * Math.sqrt(3);
      const aros = [[0, 0], [r, 0], [2 * r, 0], [r / 2, h / 2], [r * 1.5, h / 2], [0, h], [r, h], [2 * r, h], [-r / 2, h / 2], [r * 2.5, h / 2]];
      return { backgroundImage: svg(2 * r, Number(h.toFixed(3)), aros.map(([x, y]) => `<circle cx='${x}' cy='${y.toFixed(2)}' r='${r}' fill='none' stroke='${c}' stroke-width='.8'/>`).join("")), backgroundSize: `${2 * r}px ${h.toFixed(3)}px` };
    }
    case "manchas": return { backgroundImage: `radial-gradient(48% 40% at 88% 12%, ${c}, transparent 72%), radial-gradient(52% 46% at 8% 92%, ${c2}, transparent 72%), radial-gradient(34% 30% at 62% 96%, ${c}, transparent 75%)` };
  }
}

/** Filtro del contenido: tono claro + tinte. `undefined` si no hace falta ninguno. */
export function filtroContenido(tono: EstiloWidget["tono"], t: TinteContenido): string | undefined {
  const pasos = [
    tono === "claro" ? "invert(1) hue-rotate(180deg)" : "",
    t.sepia ? `sepia(${t.sepia})` : "",
    t.matiz ? `hue-rotate(${t.matiz}deg)` : "",
    t.saturacion !== 1 ? `saturate(${t.saturacion})` : "",
  ].filter(Boolean);
  return pasos.length ? pasos.join(" ") : undefined;
}

/** El color que, tras `invert(1) hue-rotate(180deg)`, se ve como `hex`. */
export function acentoGirado(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const giro = [-0.574 * r + 1.43 * g + 0.144 * b, 0.426 * r + 0.43 * g + 0.144 * b, 0.426 * r + 1.43 * g - 0.856 * b];
  return `#${giro.map((v) => Math.round(255 * (1 - Math.max(0, Math.min(1, v)))).toString(16).padStart(2, "0")).join("")}`;
}

/** Los colores del estilo como fondo: liso con uno, degradado con dos o tres. */
export function fondoDe(e: Pick<EstiloWidget, "fondo" | "opacidad">): string {
  const cs = e.fondo.map((c) => alfa(c, e.opacidad));
  return cs.length === 1 ? cs[0] : `linear-gradient(150deg, ${cs.join(", ")})`;
}

export function pintarEstilo(e: EstiloWidget, { acento, acento2, vivo }: OpcionesPintado): PinturaEstilo {
  const a = e.acento ?? acento, a2 = e.acento2 ?? acento2;
  const claro = e.tono === "claro";
  const radio = RADIO[e.forma];
  const sinCaja = e.opacidad === 0 && e.borde === "ninguno";
  const desenfoque = vivo && e.desenfoque > 0 && e.opacidad < 1 ? `blur(${e.desenfoque}px) saturate(140%)` : undefined;
  const capas = [
    e.brillo ? `linear-gradient(180deg, rgba(255,255,255,${(claro ? 0.8 : 0.26) * e.brillo}) 0%, rgba(255,255,255,${0.04 * e.brillo}) 38%, rgba(255,255,255,0) 100%)` : "",
    e.luz ? `radial-gradient(85% 80% at 14% 8%, ${alfa(a, 0.42 * e.luz)} 0%, ${alfa(a2, 0.12 * e.luz)} 58%, ${alfa(a2, 0)} 100%)` : "",
    e.luz ? `radial-gradient(60% 55% at 96% 100%, ${alfa(a2, 0.26 * e.luz)} 0%, ${alfa(a2, 0)} 100%)` : "",
  ].filter(Boolean);
  const base = fondoDe(e);
  const tintaBorde = claro ? "#14182a" : "#ffffff";
  const sombra = {
    ninguna: "none",
    suave: claro ? "0 14px 30px -18px rgba(20,24,42,.45)" : "0 14px 32px -20px rgba(0,0,0,.7)",
    halo: `0 0 ${vivo ? 34 : 18}px -8px ${alfa(a, 0.55)}, 0 16px 36px -22px rgba(0,0,0,.6)`,
    dura: `5px 5px 0 0 ${claro ? "#14182a" : alfa(a, 0.75)}`,
    relieve: claro ? "7px 7px 16px rgba(120,132,160,.5), -5px -5px 14px rgba(255,255,255,.55)" : "7px 7px 16px rgba(0,0,0,.55), -4px -4px 12px rgba(255,255,255,.06)",
  }[e.sombra];

  const g = e.grosor;
  const marco: Record<EstiloWidget["borde"], CSSProperties | null> = {
    ninguno: null,
    // El filo se apaga en diagonal: es la receta del cristal de StarSeed (lo recorta la hoja de estilos).
    filo: { ["--filo" as string]: `${g}px`, ["--filo-a" as string]: claro ? "rgba(255,255,255,.95)" : "rgba(255,255,255,.4)", ["--filo-b" as string]: claro ? alfa(a, 0.22) : "rgba(255,255,255,.06)" },
    liso: { border: `${g}px solid ${g >= 3 ? (claro ? "#14182a" : a) : alfa(claro ? tintaBorde : a, claro ? 0.2 : 0.45)}` },
    doble: { border: `${Math.max(3, g)}px double ${alfa(a, claro ? 0.7 : 0.65)}` },
    discontinuo: { border: `${g}px dashed ${alfa(a, 0.6)}` },
    neon: { border: `${g}px solid ${a}`, boxShadow: `0 0 14px ${alfa(a, 0.7)}, inset 0 0 14px ${alfa(a, 0.35)}, inset 0 0 2px ${a2}` },
    esquinas: {
      backgroundImage: Array.from({ length: 8 }, () => `linear-gradient(${a} 0 0)`).join(","),
      backgroundPosition: "0 0,0 0,100% 0,100% 0,0 100%,0 100%,100% 100%,100% 100%",
      backgroundSize: Array.from({ length: 4 }, () => `18px ${g}px,${g}px 18px`).join(","),
      backgroundRepeat: "no-repeat",
    },
  };

  const tex = fondoTextura(e.textura, alfa(claro && e.textura !== "manchas" ? tintaBorde : a, e.textura === "manchas" ? 0.5 : 1), alfa(a2, e.textura === "manchas" ? 0.5 : 1));
  return {
    acento: a, acento2: a2, radio,
    dentro: claro ? { acento: acentoGirado(a), acento2: acentoGirado(a2) } : { acento: a, acento2: a2 },
    material: sinCaja ? null : {
      background: [...capas, base].join(", "),
      backdropFilter: desenfoque, WebkitBackdropFilter: desenfoque, boxShadow: sombra,
    },
    textura: tex && !sinCaja && e.fuerzaTextura > 0 ? { ...tex, opacity: Math.round(e.fuerzaTextura * (claro ? 0.4 : 0.5) * (e.textura === "manchas" ? 2 : 1) * 100) / 100 } : null,
    borde: marco[e.borde],
    contenido: { filter: filtroContenido(e.tono, e.tinte), fontFamily: fuenteDe(e.letra) },
    margen: sinCaja ? 0 : e.forma === "capsula" || e.forma === "hoja" ? 14 : 10,
  };
}
