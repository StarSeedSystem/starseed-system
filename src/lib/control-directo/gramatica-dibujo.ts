/**
 * Líneas de dibujo: formas, tinta y la tarjeta de respuesta sobre la capa del compañero (modo guía).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `draw.py`.
 *
 *     box X Y W H ["label"]        box #N ["label"]          (highlight = box)
 *     circle X Y R ["label"]       ellipse X Y W H ["label"]
 *     line X1 Y1 X2 Y2             arrow X1 Y1 X2 Y2 ["label"]   arrow #N ["label"]
 *     stroke X1 Y1 X2 Y2 ...       (trazo libre suavizado, 2-48 puntos)
 *     step K X Y ["label"]         (insignia numerada 1-99)
 *     label X Y "texto"  card X Y "texto"  text X Y "texto"
 *     pen X Y DX DY ...  marker X Y DX DY ...   (tinta a ritmo: inicio y movimientos relativos)
 *     erase @id | erase X Y W H    clear
 *     answer "markdown"            answer #N "..." | answer X Y "..."
 *
 * Opciones tras la geometría y el texto: `@id` o `id=nombre`, `color=red` o `#RRGGBB[AA]` (o el
 * nombre del color solo), `keep`, `icon=star.fill`, `width=N` (1-24), `speed=N|slow|normal|fast`
 * y `straight` (flecha sin curva). Un texto que pide una contraseña o un código se rechaza: el
 * agente nunca pide uno en pantalla. Los enlaces markdown se quedan en su texto.
 */

import {
  D,
  ESP,
  colapsarEspacios,
  desentrecomillar,
  entrecomillar,
  esImprimible,
  digitosAscii,
  largo,
  quitarEspacios,
  redondearPar,
  rx,
  vaEntreComillas,
} from "./gramatica-unicode";
import { crearOrden, crearRechazo, type ArgsDibujo, type Orden, type Parseado, type TablaElementos } from "./gramatica-tipos";

export const FORMAS = [
  "box", "highlight", "circle", "ellipse", "line", "arrow", "stroke", "step", "label", "card", "text", "pen", "marker",
  "erase", "answer",
] as const;
export const VERBOS_DIBUJO: ReadonlySet<string> = new Set<string>([...FORMAS, "clear"]);
export const ALIAS_DIBUJO: Readonly<Record<string, string>> = {
  rect: "box", rectangle: "box", oval: "ellipse", polyline: "stroke", highlighter: "marker", badge: "step",
  eraser: "erase", callout: "card",
};
/** Formas que también aceptan `#N` (un elemento de la tabla del turno) en lugar de un sitio. */
export const FORMAS_ELEMENTO: ReadonlySet<string> = new Set(["box", "highlight", "circle", "ellipse", "arrow", "step", "label", "card", "answer"]);
export const VERBOS_DIBUJO_ELEMENTO: ReadonlySet<string> = new Set([...FORMAS_ELEMENTO].map((s) => `el_${s}`));
export const TODOS_VERBOS_DIBUJO: ReadonlySet<string> = new Set([...VERBOS_DIBUJO, ...VERBOS_DIBUJO_ELEMENTO]);
/** Lo que todo cliente dibuja desde la v1: sin opciones, etiqueta ni elemento. */
export const CLAVES_LEGADO: Readonly<Record<string, readonly string[]>> = {
  circle: ["x", "y", "r"],
  arrow: ["x1", "y1", "x2", "y2"],
  highlight: ["x", "y", "w", "h"],
  clear: [],
};

export const MAX_ETIQUETA = 120;
export const MAX_TEXTO = 120;
export const MAX_TARJETA = 600;
export const MAX_RESPUESTA = 4000;
export const MAX_PUNTOS_TRAZO = 48;
export const MAX_MOVIMIENTOS_TINTA = 64;
export const MAX_PASO = 99;
export const MAX_GROSOR = 24;
export const VELOCIDADES: Readonly<Record<string, number>> = { slow: 300, normal: 700, fast: 1600 };
export const VELOCIDAD_MIN = 50;
export const VELOCIDAD_MAX = 4000;
export const COLORES = [
  "red", "orange", "yellow", "green", "mint", "teal", "cyan", "blue", "indigo", "purple", "pink", "brown", "gray",
  "white", "black",
] as const;
const COLOR_SET: ReadonlySet<string> = new Set(COLORES);
const ID = /^[A-Za-z0-9_-]{1,24}$/;
const HEX = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const ICONO = /^[a-z0-9.]{1,48}$/;
/** Iconos que un dibujo no puede llevar: harían pasar una marca por una del sistema. */
export const ICONOS_RECHAZADOS = ["apple.logo", "applelogo"];
/** El alfa de un color (#RRGGBBAA) es al menos esto: nada de marcas casi invisibles. */
export const ALFA_MINIMO = 0x40;

const PIDE_SECRETO = rx(
  "(?<![\\p{L}\\p{N}_])(?:enter|type|give|send|share|tell|provide|paste|input|write|re-?enter|confirm|submit|say|read out|" +
    "what(?:'s| is))(?![\\p{L}\\p{N}_])[^.\\n]{0,30}?(?<![\\p{L}\\p{N}_])(?=[\\p{L}\\p{N}_])(?:password|passcode|passphrase|pin|" +
    "(?:verification|security|one[- ]time|2fa|login|sms|authentication) code)s?(?![\\p{L}\\p{N}_])",
  "i",
);
const ENLACE_MD = /\[([^\]\n]*)\]\(([^)\n]*)\)/g;
const AUTOENLACE = new RegExp(`<([a-zA-Z][a-zA-Z0-9+.-]*:[^>${ESP}]*)>`, "gu");

/** `true` si el texto pide al usuario una contraseña o un código. */
export function pideSecreto(texto: string): boolean {
  return PIDE_SECRETO.test(texto);
}

/** Los enlaces markdown y los autoenlaces se quedan en su texto: nada en la capa abre una página de un clic. */
export function quitarEnlaces(texto: string): string {
  return texto.replace(ENLACE_MD, "$1").replace(AUTOENLACE, "$1");
}

const NUM = rx(`^-?${D}+(?:\\.${D}+)?$`);
const ELEM = rx(`^#(${D}{1,6})$`);
const SEP = new RegExp(`[${ESP},]*`, "uy");
const TOKEN = new RegExp(`"(?:[^"\\\\]|\\\\[^\\n])*"|'(?:[^'\\\\]|\\\\[^\\n])*'|[^${ESP},"']+`, "uy");

/** Divide por espacios y comas fuera de comillas; unas comillas sin cerrar son un error. */
export function trocear(resto: string): string[] | { error: string } {
  const fuera: string[] = [];
  let i = 0;
  for (;;) {
    SEP.lastIndex = i;
    SEP.exec(resto);
    i = SEP.lastIndex;
    if (i >= resto.length) return fuera;
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(resto);
    if (!m) return { error: "unterminated quoted string" };
    fuera.push(m[0]);
    i = TOKEN.lastIndex;
  }
}

/** Un número de la línea, redondeado como en Python, o `null`. */
export function numero(t: string): number | null {
  if (!NUM.test(t)) return null;
  const v = parseFloat(digitosAscii(t));
  if (!(v >= -(2 ** 31) && v <= 2 ** 31 - 1)) return null;
  return redondearPar(v);
}

const LLEVAN_ETIQUETA = new Set(["box", "highlight", "circle", "ellipse", "arrow", "step"]);
const NECESITAN_TEXTO = new Set(["label", "card", "text", "answer"]);
const CON_GROSOR = new Set(["line", "arrow", "stroke", "pen", "marker", "box", "highlight", "circle", "ellipse"]);
const CON_ICONO = new Set(["label", "card", "step", "answer"]);
const A_RITMO = new Set(["stroke", "pen", "marker"]);
const CUANTOS_NUMEROS: Readonly<Record<string, number>> = {
  box: 4, highlight: 4, ellipse: 4, circle: 3, line: 4, arrow: 4, label: 2, card: 2, text: 2,
};
const NECESITA: Readonly<Record<string, string>> = {
  box: "box needs X Y W H or #N",
  highlight: "highlight needs X Y W H",
  ellipse: "ellipse needs X Y W H or #N",
  circle: "circle needs X Y R",
  line: "line needs X1 Y1 X2 Y2",
  arrow: "arrow needs X1 Y1 X2 Y2",
  label: 'label needs X Y "text" or #N "text"',
  card: 'card needs X Y "text" or #N "text"',
  text: 'text needs X Y "text"',
  stroke: "stroke needs 2-48 points: X1 Y1 X2 Y2 ...",
  pen: "pen needs X Y then moves DX DY",
  marker: "marker needs X Y then moves DX DY",
  step: "step needs K X Y or K #N",
  erase: "erase needs @id or X Y W H",
  answer: 'answer needs "text" (answer "...", answer #N "...", answer X Y "...")',
};

function textoDeDibujo(crudo: string, verbo: string): string | { error: string } {
  let texto = desentrecomillar(crudo);
  if (verbo === "card" || verbo === "answer") {
    const limite = verbo === "card" ? MAX_TARJETA : MAX_RESPUESTA;
    texto = quitarEspacios(texto);
    if (!texto) return { error: `${verbo} needs text` };
    if (largo(texto) > limite) return { error: `${verbo} text longer than ${limite} chars` };
    for (const c of texto) {
      if (!(esImprimible(c) || c === "\n" || c === "\t")) return { error: `${verbo} text has control characters` };
    }
    texto = quitarEnlaces(texto);
  } else {
    texto = colapsarEspacios(texto);
    const limite = verbo === "text" ? MAX_TEXTO : MAX_ETIQUETA;
    if (NECESITAN_TEXTO.has(verbo) && !texto) return { error: `${verbo} needs text` };
    if (largo(texto) > limite || !esImprimible(texto)) return { error: `${verbo} text must be 1-${limite} printable chars on one line` };
  }
  if (pideSecreto(texto)) {
    return { error: `${verbo} text asks for a password or code: Freefall never asks for one on screen` };
  }
  return texto;
}

function opcionesDeDibujo(verbo: string, opciones: string[]): ArgsDibujo | { error: string } {
  const fuera: ArgsDibujo = {};
  for (const o of opciones) {
    const igual = o.indexOf("=");
    const hayIgual = igual >= 0;
    const clave = (hayIgual ? o.slice(0, igual) : o).toLowerCase();
    const valor = hayIgual ? o.slice(igual + 1) : "";
    if (o.startsWith("@") || (clave === "id" && hayIgual)) {
      const nombre = o.startsWith("@") ? o.slice(1) : valor;
      if (!ID.test(nombre)) return { error: `bad id ${repr(o)}: 1-24 letters, digits, - or _` };
      fuera.id = nombre;
    } else if (clave === "keep" && !hayIgual) {
      fuera.keep = true;
    } else if (clave === "straight" && !hayIgual && verbo === "arrow") {
      fuera.straight = true;
    } else if (((clave === "color" || clave === "colour") && hayIgual) || (!hayIgual && COLOR_SET.has(clave))) {
      const c = hayIgual ? valor : clave;
      if (COLOR_SET.has(c.toLowerCase())) {
        fuera.color = c.toLowerCase();
      } else if (HEX.test(c)) {
        if (c.length === 9 && parseInt(c.slice(7), 16) < ALFA_MINIMO) {
          return { error: `color ${repr(c)} is nearly invisible: alpha at least ${ALFA_MINIMO.toString(16).padStart(2, "0")}` };
        }
        fuera.color = c.toLowerCase();
      } else {
        return { error: `unknown color ${repr(c)}: use a name (${COLORES.slice(0, 6).join(", ")}...) or #RRGGBB` };
      }
    } else if (clave === "icon" && hayIgual && CON_ICONO.has(verbo)) {
      if (!ICONO.test(valor)) return { error: `bad icon ${repr(valor)}: an SF Symbol name like star.fill` };
      if (ICONOS_RECHAZADOS.includes(valor)) {
        return { error: `icon ${repr(valor)} is not allowed: a drawing never wears the system's marks` };
      }
      fuera.icon = valor;
    } else if (clave === "width" && hayIgual && CON_GROSOR.has(verbo)) {
      const w = numero(valor);
      if (w === null || !(w >= 1 && w <= MAX_GROSOR)) return { error: `width must be 1-${MAX_GROSOR}` };
      fuera.width = w;
    } else if (clave === "speed" && hayIgual && A_RITMO.has(verbo)) {
      const preset = VELOCIDADES[valor.toLowerCase()];
      const s = preset !== undefined && Object.prototype.hasOwnProperty.call(VELOCIDADES, valor.toLowerCase()) ? preset : numero(valor);
      if (s === null || !(s >= VELOCIDAD_MIN && s <= VELOCIDAD_MAX)) {
        return { error: `speed must be slow, normal, fast or ${VELOCIDAD_MIN}-${VELOCIDAD_MAX}` };
      }
      fuera.speed = s;
    } else {
      return { error: `unknown ${verbo} option ${repr(o)}` };
    }
  }
  return fuera;
}

/** `repr()` de Python para un texto corto (comillas simples salvo que lleve una). */
export function repr(s: string): string {
  const comilla = s.includes("'") && !s.includes('"') ? '"' : "'";
  let fuera = "";
  for (const c of s) {
    const cp = c.codePointAt(0) ?? 0;
    if (c === "\\") fuera += "\\\\";
    else if (c === comilla) fuera += "\\" + c;
    else if (c === "\n") fuera += "\\n";
    else if (c === "\r") fuera += "\\r";
    else if (c === "\t") fuera += "\\t";
    else if (!esImprimible(c)) {
      fuera += cp < 0x100 ? `\\x${cp.toString(16).padStart(2, "0")}` : cp < 0x10000 ? `\\u${cp.toString(16).padStart(4, "0")}` : `\\U${cp.toString(16).padStart(8, "0")}`;
    } else fuera += c;
  }
  return comilla + fuera + comilla;
}

export type DentroDeCaptura = (x: number, y: number) => boolean;

/**
 * Una línea de dibujo, o `null` si es prosa («Label the field», «Step 1: open it»).
 * `dentro(x, y)`: el punto cae dentro de la captura. `tamano`: [ancho, alto] o [null, null].
 */
export function parsearDibujo(
  verbo: string,
  palabraVerbo: string,
  resto: string,
  raw: string,
  indice: number,
  dentro: DentroDeCaptura,
  tamano: [number | null, number | null],
  elementos: TablaElementos | null,
): Parseado | null {
  const prosaPosible = /^[A-Z]/.test(palabraVerbo);
  const mal = (motivo: string): Parseado | null => (prosaPosible ? null : crearRechazo(raw, motivo, indice));

  if (verbo === "clear") {
    return resto ? null : crearOrden("clear", {}, "clear", indice, raw !== "clear" ? raw : null);
  }
  const troceado = trocear(resto);
  if (!Array.isArray(troceado)) return mal(troceado.error);
  let toks = troceado;
  if (verbo === "answer" && toks.length > 0 && toks[0].startsWith(":")) {
    toks[0] = toks[0].slice(1);
    if (!toks[0]) toks = toks.slice(1);
  }
  const primero = toks[0] ?? "";
  let empieza =
    !!primero && (numero(primero) !== null || ELEM.test(primero) || vaEntreComillas(primero) || (verbo === "erase" && primero.startsWith("@")));
  if (verbo === "answer" && toks.length > 0 && !empieza && !prosaPosible) {
    // `answer The menu is at the top` (verbo en minúscula): el resto es el texto.
    let cuerpo = resto;
    while (cuerpo.startsWith(":")) cuerpo = cuerpo.slice(1);
    cuerpo = quitarEspacios(cuerpo).split('"').join('\\"');
    toks = ['"' + cuerpo + '"'];
    empieza = true;
  }
  if (!empieza) return null;
  const args: ArgsDibujo = {};
  let i = 0;
  let elemento: number | null = null;
  const nums: number[] = [];
  if (verbo === "step") {
    const k = numero(primero);
    if (k === null) return mal(NECESITA.step);
    if (!(k >= 1 && k <= MAX_PASO)) return mal(`step number must be 1-${MAX_PASO}`);
    args.n = k;
    i = 1;
  }
  const mElem = i < toks.length ? ELEM.exec(toks[i]) : null;
  if (mElem) {
    if (!FORMAS_ELEMENTO.has(verbo)) return mal(`${verbo} takes coordinates, not #N`);
    elemento = Number(digitosAscii(mElem[1]));
    i += 1;
  } else {
    while (i < toks.length) {
      const v = numero(toks[i]);
      if (v === null) break;
      nums.push(v);
      i += 1;
    }
  }
  let texto: string | null = null;
  if (i < toks.length && vaEntreComillas(toks[i])) {
    const t = textoDeDibujo(toks[i], verbo);
    if (typeof t !== "string") return mal(t.error);
    if (!LLEVAN_ETIQUETA.has(verbo) && !NECESITAN_TEXTO.has(verbo)) return mal(`${verbo} takes no text`);
    texto = t;
    i += 1;
  }
  const opciones = opcionesDeDibujo(verbo, toks.slice(i));
  if ("error" in opciones) return mal(opciones.error);
  const opts: ArgsDibujo = opciones;
  if (NECESITAN_TEXTO.has(verbo) && texto === null) return mal(NECESITA[verbo]);
  const [w, h] = tamano;
  let tipo: string;

  if (elemento !== null) {
    if (elementos === null) return mal("no element table this turn; use coordinates");
    const el = elementos.get(elemento);
    if (!esDiccionario(el)) return mal(`no element #${elemento} in the table`);
    Object.assign(args, { el: elemento, element: el, table: elementos.table ?? null });
    tipo = `el_${verbo}`;
  } else {
    tipo = verbo;
    const n = nums.length;
    if (verbo in CUANTOS_NUMEROS) {
      if (n !== CUANTOS_NUMEROS[verbo]) return mal(NECESITA[verbo]);
    } else if (verbo === "step") {
      if (n !== 2) return mal(NECESITA.step);
    } else if (verbo === "stroke") {
      if (n % 2 || !(n >= 4 && n <= 2 * MAX_PUNTOS_TRAZO)) return mal(NECESITA.stroke);
    } else if (verbo === "pen" || verbo === "marker") {
      if (n % 2 || !(n >= 4 && n <= 2 + 2 * MAX_MOVIMIENTOS_TINTA)) return mal(`${verbo} needs X Y then 1-${MAX_MOVIMIENTOS_TINTA} moves DX DY`);
    } else if (verbo === "erase") {
      const claves = Object.keys(opts);
      if (n === 0 && opts.id !== undefined && claves.length === 1) {
        // erase @id
      } else if (n !== 4 || claves.length !== 0) {
        return mal(NECESITA.erase);
      }
    } else if (verbo === "answer") {
      if (n !== 0 && n !== 2) return mal(NECESITA.answer);
    }
    if (verbo === "box" || verbo === "highlight" || verbo === "ellipse" || (verbo === "erase" && n === 4)) {
      const [x, y, bw, bh] = nums;
      if (!dentro(x, y)) return mal(`${verbo} corner ${x},${y} outside screenshot`);
      if (bw <= 0 || bh <= 0) return mal(`${verbo} needs positive W H`);
      if (w !== null && h !== null && (x + bw > w || y + bh > h)) return mal(`${verbo} ${x},${y} ${bw}x${bh} runs outside screenshot`);
      Object.assign(args, { x, y, w: bw, h: bh });
    } else if (verbo === "circle") {
      const [x, y, r] = nums;
      if (!dentro(x, y)) return mal(`circle centre ${x},${y} outside screenshot`);
      if (r <= 0) return mal("circle needs a positive R");
      if (w !== null && h !== null && r > Math.max(w, h)) return mal("circle R larger than the screenshot");
      Object.assign(args, { x, y, r });
    } else if (verbo === "line" || verbo === "arrow") {
      const [x1, y1, x2, y2] = nums;
      if (!(dentro(x1, y1) && dentro(x2, y2))) return mal(`${verbo} point outside screenshot`);
      if (x1 === x2 && y1 === y2) return mal(`${verbo} needs two different points`);
      Object.assign(args, { x1, y1, x2, y2 });
    } else if (verbo === "stroke") {
      const pts: number[][] = [];
      for (let j = 0; j < n; j += 2) pts.push([nums[j], nums[j + 1]]);
      if (!pts.every(([x, y]) => dentro(x, y))) return mal("stroke point outside screenshot");
      args.pts = pts;
    } else if (verbo === "pen" || verbo === "marker") {
      const [x, y] = nums;
      const moves: number[][] = [];
      for (let j = 2; j < n; j += 2) moves.push([nums[j], nums[j + 1]]);
      let cx = x;
      let cy = y;
      if (!dentro(cx, cy)) return mal(`${verbo} start ${x},${y} outside screenshot`);
      for (const [dx, dy] of moves) {
        cx += dx;
        cy += dy;
        if (!dentro(cx, cy)) return mal(`${verbo} runs outside screenshot at ${cx},${cy}`);
      }
      Object.assign(args, { x, y, moves });
    } else if (n === 2) {
      // step, label, card, text y answer en un sitio
      const [x, y] = nums;
      if (!dentro(x, y)) return mal(`${verbo} ${x},${y} outside screenshot`);
      Object.assign(args, { x, y });
    }
  }
  if (texto !== null) {
    if (NECESITAN_TEXTO.has(verbo)) args.text = texto;
    else args.label = texto;
  }
  Object.assign(args, opts);
  const linea = formatearDibujo(tipo, args);
  return crearOrden(tipo as "box", args, linea, indice, linea !== raw ? raw : null);
}

export function esDiccionario(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** El verbo de forma sin el prefijo `el_`. */
export function verboBase(verbo: string): string {
  return VERBOS_DIBUJO_ELEMENTO.has(verbo) ? verbo.slice(3) : verbo;
}

/** Texto canónico de una línea de dibujo (lo que lee el cliente). */
export function formatearDibujo(verboInterno: string, a: ArgsDibujo): string {
  const verbo = verboBase(verboInterno);
  const partes: string[] = [verbo];
  const v = (k: keyof ArgsDibujo) => String(a[k]);
  if (verbo === "step") partes.push(v("n"));
  if (a.el !== undefined) partes.push(`#${a.el}`);
  else if ((verbo === "box" || verbo === "highlight" || verbo === "ellipse" || verbo === "erase") && a.w !== undefined) {
    partes.push(v("x"), v("y"), v("w"), v("h"));
  } else if (verbo === "circle") partes.push(v("x"), v("y"), v("r"));
  else if (verbo === "line" || verbo === "arrow") partes.push(v("x1"), v("y1"), v("x2"), v("y2"));
  else if (verbo === "stroke") for (const p of a.pts ?? []) partes.push(...p.map(String));
  else if (verbo === "pen" || verbo === "marker") {
    partes.push(v("x"), v("y"));
    for (const m of a.moves ?? []) partes.push(...m.map(String));
  } else if (a.x !== undefined) partes.push(v("x"), v("y"));
  if (a.label) partes.push(entrecomillar(a.label));
  if (a.text) partes.push(entrecomillar(a.text));
  if (a.id !== undefined) partes.push("@" + a.id);
  if (a.color !== undefined) partes.push(`color=${a.color}`);
  if (a.icon !== undefined) partes.push(`icon=${a.icon}`);
  if (a.width !== undefined) partes.push(`width=${a.width}`);
  if (a.speed !== undefined) partes.push(`speed=${a.speed}`);
  if (a.straight) partes.push("straight");
  if (a.keep) partes.push("keep");
  return partes.join(" ");
}

// ── Rejilla 0-1000 ─────────────────────────────────────────────────────────────

export const REJILLA = 1000;

/** Rejilla 0-1000 → [0, tamaño - 1] píxeles (la misma regla que Gemini computer use). */
export function rejillaAPx(valor: number, tam: number): number {
  const v = Math.max(0, Math.min(REJILLA - 1, valor));
  return Math.max(0, Math.min(tam - 1, Math.trunc((v / REJILLA) * tam)));
}

/** Un ancho o alto de la rejilla → píxeles, al menos 1. */
export function largoRejillaAPx(valor: number, tam: number): number {
  return Math.max(1, redondearPar((Math.max(0, Math.min(REJILLA, valor)) / REJILLA) * tam));
}

/**
 * Una línea de dibujo escrita en la rejilla 0-1000, en píxeles del cuadro. Los sitios se escalan
 * como los clics, los tamaños como `inspect` y un radio por el lado medio. Se rechazan las líneas
 * cuyos extremos, o la tinta cuyo recorrido entero, caen en un solo píxel.
 */
export function dibujoAPx(o: Orden, ancho: number, alto: number): Parseado {
  if (!VERBOS_DIBUJO.has(o.verbo)) return o; // las formas sobre un elemento no llevan coordenadas
  const original = o.args as ArgsDibujo;
  const a: ArgsDibujo = { ...original };
  const escrito = o.fuente ?? o.raw;
  if (a.x !== undefined && a.y !== undefined) [a.x, a.y] = [rejillaAPx(a.x, ancho), rejillaAPx(a.y, alto)];
  if (a.x1 !== undefined && a.y1 !== undefined) [a.x1, a.y1] = [rejillaAPx(a.x1, ancho), rejillaAPx(a.y1, alto)];
  if (a.x2 !== undefined && a.y2 !== undefined) [a.x2, a.y2] = [rejillaAPx(a.x2, ancho), rejillaAPx(a.y2, alto)];
  if ((o.verbo === "line" || o.verbo === "arrow") && a.x1 === a.x2 && a.y1 === a.y2) {
    return crearRechazo(escrito, `${o.verbo} needs two different points in pixels`, o.indice);
  }
  if (a.w !== undefined && a.h !== undefined && a.x !== undefined && a.y !== undefined) {
    // La rejilla incluye el 1000: un tamaño redondeado puede pasar del último píxel.
    a.w = Math.min(largoRejillaAPx(a.w, ancho), ancho - a.x);
    a.h = Math.min(largoRejillaAPx(a.h, alto), alto - a.y);
  }
  if (a.r !== undefined) a.r = largoRejillaAPx(a.r, redondearPar((ancho + alto) / 2));
  if (a.pts) a.pts = a.pts.map(([x, y]) => [rejillaAPx(x, ancho), rejillaAPx(y, alto)]);
  if (a.moves && original.x !== undefined && original.y !== undefined && a.x !== undefined && a.y !== undefined) {
    // Se escala cada extremo antes de restar: redondear cada paso pierde movimientos pequeños.
    let gx = original.x;
    let gy = original.y;
    let x = a.x;
    let y = a.y;
    const moves: number[][] = [];
    for (const [dx, dy] of a.moves) {
      gx += dx;
      gy += dy;
      const nx = rejillaAPx(gx, ancho);
      const ny = rejillaAPx(gy, alto);
      moves.push([nx - x, ny - y]);
      x = nx;
      y = ny;
    }
    if (!moves.some(([dx, dy]) => dx || dy)) {
      return crearRechazo(escrito, `${o.verbo} needs a path longer than one pixel`, o.indice);
    }
    a.moves = moves;
  }
  const linea = formatearDibujo(o.verbo, a);
  return crearOrden(o.verbo as "box", a, linea, o.indice, o.fuente ?? o.raw);
}

/** `true` para las cuatro líneas de tinta de la v1 sin nada nuevo: todo cliente las dibuja. */
export function esLegado(o: Orden): boolean {
  const claves = CLAVES_LEGADO[o.verbo];
  return claves !== undefined && Object.keys(o.args).every((k) => claves.includes(k));
}

/** Las palabras que muestra una línea de dibujo (etiquetas, tarjetas, respuestas). */
export function textoDeOrdenDibujo(o: Orden): string {
  const a = o.args as ArgsDibujo;
  return a.text || a.label || "";
}
