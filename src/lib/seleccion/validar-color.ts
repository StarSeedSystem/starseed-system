/**
 * Validación del color de selección (SEL1128).
 *
 * `--selection-background` lo ponen el tema (appearance-context) y el lienzo de diseño con lo
 * que el usuario elija. Un valor vacío, transparente o casi igual al fondo deja el texto
 * seleccionado SIN marcar («no aparece marcada la selección»). Aquí se decide si el valor
 * sirve: se compone sobre el fondo real y se exige contraste >= 3:1 (WCAG 1.4.11, componentes
 * gráficos) entre la marca y el fondo, y >= 4.5:1 entre el texto y la marca. Si no cumple, se
 * usa el color por defecto de cada tema. Puro: sin DOM ni red.
 */

export interface Rgb { readonly r: number; readonly g: number; readonly b: number }
export interface Rgba extends Rgb { readonly a: number }

export const CONTRASTE_MARCA_MIN = 3;
export const CONTRASTE_TEXTO_MIN = 4.5;

/** Por defecto: marca azul de la identidad, contraste >= 3:1 con el fondo de cada tema. */
export const SELECCION_DEFECTO = {
  claro: { fondo: "rgba(30, 100, 220, 0.8)", texto: "#0b1020" },
  oscuro: { fondo: "rgba(56, 152, 255, 0.7)", texto: "#ffffff" },
} as const;

/** Fondos de referencia cuando no se puede medir el real. */
export const FONDO_REFERENCIA = {
  claro: { r: 255, g: 255, b: 255 },
  oscuro: { r: 10, g: 15, b: 29 },
} as const;

const acotar = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** Entiende #rgb, #rgba, #rrggbb, #rrggbbaa, rgb()/rgba() y hsl()/hsla(). `null` si no. */
export function leerColor(valor: string | null | undefined): Rgba | null {
  if (!valor) return null;
  const v = valor.trim().toLowerCase();
  if (v === "" || v === "transparent" || v === "initial" || v === "inherit") return null;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (hex) {
    let h = hex[1];
    if (h.length <= 4) h = h.split("").map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
  }
  const fn = /^(rgba?|hsla?)\(\s*([^)]+)\)$/.exec(v);
  if (!fn) return null;
  const partes = fn[2].split(/[\s,/]+/).filter(Boolean);
  if (partes.length < 3) return null;
  const num = (s: string, escala = 1) => (s.endsWith("%") ? (parseFloat(s) / 100) * escala : parseFloat(s));
  const alfa = partes[3] === undefined ? 1 : acotar(num(partes[3], 1), 0, 1);
  if (Number.isNaN(alfa)) return null;
  if (fn[1].startsWith("rgb")) {
    const r = num(partes[0], 255), g = num(partes[1], 255), b = num(partes[2], 255);
    if ([r, g, b].some(Number.isNaN)) return null;
    return { r: acotar(r, 0, 255), g: acotar(g, 0, 255), b: acotar(b, 0, 255), a: alfa };
  }
  const h = parseFloat(partes[0]);
  const s = num(partes[1], 1);
  const l = num(partes[2], 1);
  if ([h, s, l].some(Number.isNaN)) return null;
  const k = (n: number) => (n + h / 30) % 12;
  const a2 = acotar(s, 0, 1) * Math.min(acotar(l, 0, 1), 1 - acotar(l, 0, 1));
  const f = (n: number) => acotar(l, 0, 1) - a2 * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return { r: Math.round(f(0) * 255), g: Math.round(f(8) * 255), b: Math.round(f(4) * 255), a: alfa };
}

/** Pinta `frente` (con su alfa) sobre un fondo opaco. */
export function componerSobre(frente: Rgba, fondo: Rgb): Rgb {
  const a = acotar(frente.a, 0, 1);
  return {
    r: frente.r * a + fondo.r * (1 - a),
    g: frente.g * a + fondo.g * (1 - a),
    b: frente.b * a + fondo.b * (1 - a),
  };
}

function lineal(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

export function luminancia(c: Rgb): number {
  return 0.2126 * lineal(c.r) + 0.7152 * lineal(c.g) + 0.0722 * lineal(c.b);
}

/** Razón de contraste WCAG entre dos colores opacos (1 a 21). */
export function contraste(a: Rgb, b: Rgb): number {
  const la = luminancia(a), lb = luminancia(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * ¿Sirve este par fondo/texto de selección sobre ese fondo de página?
 * Marca >= 3:1 contra la página y texto >= 4.5:1 contra la marca (o, si el texto no se
 * declara, que se use el del tema).
 */
export function seleccionVisible(
  fondoSeleccion: string | null | undefined,
  textoSeleccion: string | null | undefined,
  fondoPagina: Rgb,
): boolean {
  const marca = leerColor(fondoSeleccion);
  if (!marca || marca.a < 0.25) return false;
  const marcaOpaca = componerSobre(marca, fondoPagina);
  if (contraste(marcaOpaca, fondoPagina) < CONTRASTE_MARCA_MIN) return false;
  const texto = leerColor(textoSeleccion);
  if (!texto) return false;
  const textoOpaco = componerSobre(texto, marcaOpaca);
  return contraste(textoOpaco, marcaOpaca) >= CONTRASTE_TEXTO_MIN;
}

/**
 * Devuelve el par que hay que aplicar: el del usuario si se ve, el de defecto si no.
 * `oscuro` decide el defecto; `fondoPagina` es el color real medido (o el de referencia).
 */
export function resolverSeleccion(
  fondoSeleccion: string | null | undefined,
  textoSeleccion: string | null | undefined,
  oscuro: boolean,
  fondoPagina?: Rgb | null,
): { fondo: string; texto: string; personalizada: boolean } {
  const defecto = oscuro ? SELECCION_DEFECTO.oscuro : SELECCION_DEFECTO.claro;
  const pagina = fondoPagina ?? (oscuro ? FONDO_REFERENCIA.oscuro : FONDO_REFERENCIA.claro);
  const fondoLimpio = (fondoSeleccion ?? "").trim();
  const textoLimpio = (textoSeleccion ?? "").trim();
  if (seleccionVisible(fondoLimpio, textoLimpio || defecto.texto, pagina)) {
    return { fondo: fondoLimpio, texto: textoLimpio || defecto.texto, personalizada: true };
  }
  return { fondo: defecto.fondo, texto: defecto.texto, personalizada: false };
}
