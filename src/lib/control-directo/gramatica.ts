/**
 * Gramática de órdenes por línea, parser en flujo y validación del control directo de Astraura.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `commands.py`.
 *
 * Una orden por línea; una línea se ejecuta en cuanto llega su salto de línea.
 *
 *     move X Y            click X Y [left|right|middle] [xN]     double X Y
 *     drag X1 Y1 X2 Y2    scroll X Y DX DY                        type "texto"
 *     press TECLA[+TECLA] hold TECLA | release TECLA              wait MS
 *     hold mouse [left|right|middle] | release mouse | release all
 *     inspect X Y W H     say "respuesta corta"                   done "resumen"
 *     task add "..." | task activate ID | task done ID | note "..."
 *     point "Pulsa el botón Aplicar"   (un paso de ratón para el carril del puntero)
 *     open "Safari" | open "Descargas" | open "https://…"   (app, carpeta o enlace)
 *     copy X Y W H        (copia esa parte de la captura como imagen)
 *     press #N | click #N | type #N "texto" | focus #N   (elemento N de la tabla)
 *     point X Y ["etiqueta"] | point #N ["etiqueta"]        (guía: señala, nunca actúa)
 *     circle, arrow, highlight, box, ellipse, line, stroke, step, label, card, text, pen,
 *     marker, erase, answer, clear (dibujo, ver `gramatica-dibujo.ts`; se acepta el prefijo `ink `)
 *
 * Las coordenadas son píxeles de la captura (o la rejilla 0-1000, que se convierte). El parser
 * es tolerante con lo que escriben los modelos: viñetas, numeración, comillas invertidas, bloques
 * de código, comas entre números, `click(10, 20)` y comillas tipográficas. Las líneas de prosa
 * que no empiezan por un verbo se ignoran (quedan en `prosa`). Nada lanza: una línea inválida es
 * un `Rechazo` (`tipo: "bad_command"`) con su motivo.
 *
 * Además de los verbos y alias del original, se aceptan alias en español sin tilde («pulsa»,
 * «escribe», «abre», «clic»…), que significan exactamente lo mismo que el verbo inglés.
 */

import {
  ALIAS_DIBUJO,
  REJILLA,
  TODOS_VERBOS_DIBUJO,
  VERBOS_DIBUJO,
  VERBOS_DIBUJO_ELEMENTO,
  dibujoAPx,
  esDiccionario,
  formatearDibujo,
  largoRejillaAPx,
  parsearDibujo,
  rejillaAPx,
  repr,
} from "./gramatica-dibujo";
import { errorDeEnlace } from "./gramatica-enlaces";
import { MODIFICADORES, normalizarTecla, parsearCombo, type Plataforma } from "./gramatica-teclas";
import {
  crearOrden,
  crearRechazo,
  type ArgsDibujo,
  type ElementoTabla,
  type Orden,
  type Parseado,
  type Rechazo,
  type TablaElementos,
} from "./gramatica-tipos";
import {
  D,
  ESP,
  S,
  W,
  colapsarEspacios,
  comillasSinCerrar,
  desentrecomillar,
  digitosAscii,
  entrecomillar,
  esImprimible,
  largo,
  quitarCaracteres,
  quitarEspacios,
  recortar,
  redondearPar,
  rx,
  vaEntreComillas,
} from "./gramatica-unicode";

export * from "./gramatica-tipos";
export { entrecomillar, desentrecomillar } from "./gramatica-unicode";
export { rejillaAPx, largoRejillaAPx, REJILLA } from "./gramatica-dibujo";

/** Todo verbo de dibujo (el prefijo `ink ` acepta cualquiera). */
export const VERBOS_TINTA: ReadonlySet<string> = VERBOS_DIBUJO;
export const VERBOS: ReadonlySet<string> = new Set([
  "move", "click", "double", "drag", "scroll", "type", "press", "hold", "release", "wait", "inspect", "say", "done",
  "task", "note", "point", "focus", "open", "ink", "copy", ...VERBOS_DIBUJO,
]);
export const ALIAS_VERBOS: Readonly<Record<string, string>> = {
  doubleclick: "double", double_click: "double", dblclick: "double", rightclick: "click", right_click: "click",
  mouse_move: "move", hover: "move", key: "press", hotkey: "press", keypress: "press", sleep: "wait", finish: "done",
  write: "type", ...ALIAS_DIBUJO,
};
/** Alias en español (sin tilde: el verbo de una línea es ASCII). Significan lo mismo que el verbo inglés. */
export const ALIAS_VERBOS_ES: Readonly<Record<string, string>> = {
  mueve: "move", clic: "click", doble: "double", dobleclic: "double", arrastra: "drag", desplaza: "scroll",
  escribe: "type", teclea: "type", pulsa: "press", presiona: "press", manten: "hold", suelta: "release",
  espera: "wait", inspecciona: "inspect", termina: "done", nota: "note", tarea: "task", senala: "point",
  enfoca: "focus", abre: "open", copia: "copy",
};
/** Verbos internos de elemento (en la línea: `press #N`, `type #N "..."`, `focus #N`). */
export const VERBOS_ELEMENTO: ReadonlySet<string> = new Set(["el_press", "el_type", "el_focus"]);
/** Órdenes que cambian el mundo exterior (las usan la compuerta y los tiempos). */
export const MUTANTES: ReadonlySet<string> = new Set(["click", "double", "drag", "type", "press", "hold", "scroll", "open", "copy", ...VERBOS_ELEMENTO]);
export const PUNTERO: ReadonlySet<string> = new Set(["move", "click", "double", "drag", "scroll", "inspect"]);
/** Dibujo con el ratón en un turno: como mucho estos trazos y estos puntos con el botón pulsado. */
export const MAX_TRAZOS_POR_TURNO = 6;
export const MAX_PUNTOS_TRAZO_RATON = 40;
/** Rectángulos de la captura: X Y W H. */
export const VERBOS_RECTANGULO: ReadonlySet<string> = new Set(["inspect", "highlight", "copy"]);
/** El modo guía muestra, nunca actúa: señalar, dibujar y la tarjeta de respuesta. */
export const VERBOS_MOSTRAR: ReadonlySet<string> = new Set(["point_at", "el_point", ...TODOS_VERBOS_DIBUJO]);
/** Líneas con id de elemento que el ejecutor resuelve en su tabla (actúen o no). */
export const VERBOS_REF_ELEMENTO: ReadonlySet<string> = new Set([...VERBOS_ELEMENTO, "el_point", ...VERBOS_DIBUJO_ELEMENTO]);
/** Líneas con coordenadas de la captura (conversión de rejilla, comprobación de cuadro viejo). */
export const VERBOS_COORDENADAS: ReadonlySet<string> = new Set([...PUNTERO, "point_at", "circle", "arrow", "highlight", "copy"]);
/**
 * Todo lo que deja pasar el modo guía. Lo demás (también `open`) se rechaza en el código, así que
 * un verbo nuevo queda rechazado hasta que se apunte aquí.
 */
export const VERBOS_GUIA: ReadonlySet<string> = new Set(["say", "done", "note", "task", "wait", "inspect", "point", ...VERBOS_MOSTRAR]);
export const VERBOS_TEXTO: ReadonlySet<string> = new Set(["type", "say", "done", "note", "point", "open"]);
export const MAX_ESPERA_MS = 10_000;
/** `copy X Y W H` más pequeño que esto es un desliz, no una imagen. */
export const MIN_COPIA_PX = 8;
export const MAX_CARACTERES_TYPE = 2_000;
export const MAX_CARACTERES_POINT = 200;
export const MAX_CARACTERES_OPEN = 200;
export const MAX_CARACTERES_ETIQUETA = 120;
export const MAX_ID_ELEMENTO = 100_000;

const NUM = `-?${D}+(?:\\.${D}+)?`;
const NUM_COMPLETO = rx(`^${NUM}$`);
const NUM_INICIO = rx(`^${NUM}`);
const FIN_PALABRA = `(?!${W})`;
const ELEMENTO = rx(`^#(${D}{1,6})${FIN_PALABRA}([^]*)$`);
const PREFIJO = rx(`^${S}*(?:[-*•>]+${S}*|${D}+[.)]${S}+|\`+)?`);
const LLAMADA = rx(`^([A-Za-z_]+)\\(([^\\n]*)\\)${S}*;?$`);
const VERBO = rx(`^([A-Za-z_]+)${FIN_PALABRA}([^\\n]*)$`);
const SEPARADOR = rx(`[${ESP},]+`);
const PUNTO_XY = rx(`^(${NUM})[${ESP},]+(${NUM})([^]*)$`);
const COMILLAS_TIPOGRAFICAS: Readonly<Record<string, string>> = { "“": '"', "”": '"', "„": '"', "‘": "'", "’": "'" };

// ── Elementos ──────────────────────────────────────────────────────────────────

export const CLAVES_NOMBRE = ["title", "label", "placeholder", "help", "id"] as const;

/** El nombre visible del elemento: título, etiqueta, marcador, ayuda y, al final, id. */
export function nombreElemento(el: ElementoTabla): string {
  for (const k of CLAVES_NOMBRE) {
    const v = el[k];
    if (typeof v === "string" && quitarEspacios(v)) return quitarEspacios(v);
  }
  return "";
}

/** AXButton → button, AXTextField → textfield. */
export function rolElemento(el: ElementoTabla): string {
  const r = typeof el.role === "string" ? el.role : el.role == null ? "" : String(el.role);
  return (r.startsWith("AX") ? r.slice(2) : r).toLowerCase() || "element";
}

/** `button "Enviar"`; uno sin nombre, por su antecesor con nombre (`button in "Acciones"`). Texto de la app, no fiable. */
export function describirElemento(el: ElementoTabla): string {
  const nombre = nombreElemento(el);
  if (nombre) return `${rolElemento(el)} ${entrecomillar(recortar(nombre, 80))}`;
  const ant = el.ancestor;
  if (typeof ant === "string" && quitarEspacios(ant)) return `${rolElemento(el)} in ${entrecomillar(recortar(quitarEspacios(ant), 80))}`;
  return rolElemento(el);
}

/** Todos los nombres del elemento, para el suelo de nombres de la compuerta. */
export function nombresElemento(el: ElementoTabla): string[] {
  const fuera: string[] = [];
  for (const k of CLAVES_NOMBRE) {
    const v = el[k];
    if (typeof v === "string" && quitarEspacios(v)) fuera.push(quitarEspacios(v));
  }
  const ant = el.ancestor;
  if (fuera.length === 0 && typeof ant === "string" && quitarEspacios(ant)) fuera.push(quitarEspacios(ant));
  return fuera;
}

/** Título y texto del diálogo, hoja o alerta donde está el elemento, o "". */
export function dialogoElemento(el: ElementoTabla): string {
  const d = el.dialog;
  return typeof d === "string" ? quitarEspacios(d) : "";
}

export function elementoDeOrden(o: Orden): ElementoTabla | null {
  if (!VERBOS_REF_ELEMENTO.has(o.verbo)) return null;
  const el = (o.args as { element?: ElementoTabla }).element;
  return el ?? null;
}

/** Lo que significa un id de elemento: `button "Enviar"`, o "" para otras órdenes. */
export function textoElemento(o: Orden): string {
  const el = elementoDeOrden(o);
  return el ? describirElemento(el) : "";
}

/** La línea más lo que significa su elemento, para la confirmación y el registro. */
export function describirOrden(o: Orden): string {
  const que = textoElemento(o);
  return que ? `${o.raw} (${que})` : o.raw;
}

// ── Limpieza de la línea ───────────────────────────────────────────────────────

function limpiar(linea: string): string {
  let s = "";
  for (const c of linea) s += COMILLAS_TIPOGRAFICAS[c] ?? c;
  s = quitarEspacios(s);
  s = s.replace(PREFIJO, "");
  s = quitarEspacios(quitarCaracteres(s, "`", "der"));
  // click(10, 20) / click 10,20 → click 10 20
  s = s.replace(LLAMADA, "$1 $2");
  return s;
}

function numeros(tokens: string[], n: number): number[] | null {
  if (tokens.length < n) return null;
  const fuera: number[] = [];
  for (const t of tokens.slice(0, n)) {
    if (!NUM_COMPLETO.test(t)) return null;
    const v = parseFloat(digitosAscii(t));
    if (!(v >= -(2 ** 31) && v <= 2 ** 31 - 1)) return null;
    fuera.push(redondearPar(v));
  }
  return fuera;
}

/** Etiqueta opcional entre comillas tras un `point`: "" si no hay, `null` si no es un texto corto entre comillas. */
function etiqueta(cola: string): string | null {
  let t = quitarEspacios(cola);
  if (t.startsWith(":")) t = quitarEspacios(t.slice(1));
  if (!t) return "";
  if (!vaEntreComillas(t)) return null;
  const texto = colapsarEspacios(desentrecomillar(t));
  if (largo(texto) > MAX_CARACTERES_ETIQUETA || !esImprimible(texto)) return null;
  return texto;
}

function lineaDeElemento(
  verbo: string,
  verboCrudo: string,
  palabra: string,
  resto: string,
  raw: string,
  indice: number,
  elementos: TablaElementos | null,
): Parseado | null {
  const mal = (motivo: string): Rechazo => crearRechazo(raw, motivo, indice);
  const m = ELEMENTO.exec(resto);
  if (!m) return /^[A-Z]/.test(palabra) ? null : mal(`${verbo} needs #N (an element id from the table)`);
  const n = Number(digitosAscii(m[1]));
  const cola = quitarEspacios(m[2]);
  if (!(n >= 1 && n <= MAX_ID_ELEMENTO)) return mal(`no element #${n} in the table`);
  let texto: string | null = null;
  let etiq: string | null = null;
  let tipo: "el_point" | "el_press" | "el_focus" | "el_type";
  if (verbo === "point") {
    etiq = etiqueta(cola);
    if (etiq === null) return mal('point #N takes an optional quoted label: point #N "label"');
    tipo = "el_point";
  } else if (verbo === "press" || verbo === "click") {
    if (verboCrudo === "rightclick" || verboCrudo === "right_click" || cola) {
      return mal("press #N takes no options; use coordinates for right or multiple clicks");
    }
    tipo = "el_press";
  } else if (verbo === "focus") {
    if (cola) return mal("focus #N takes no options");
    tipo = "el_focus";
  } else {
    let t = cola;
    if (t.startsWith(":")) t = quitarEspacios(t.slice(1));
    if (!vaEntreComillas(t)) return mal('type #N needs quoted text: type #N "text"');
    texto = desentrecomillar(t);
    if (!texto) return mal("type needs text");
    if (largo(texto) > MAX_CARACTERES_TYPE) return mal(`type text longer than ${MAX_CARACTERES_TYPE} chars`);
    tipo = "el_type";
  }
  if (elementos === null) return mal("no element table this turn; use coordinates");
  const el = elementos.get(n);
  if (!esDiccionario(el)) return mal(`no element #${n} in the table`);
  if (tipo !== "el_focus" && tipo !== "el_point" && el.enabled === false) return mal(`element #${n} is disabled`);
  const ref = { el: n, element: el, table: elementos.table ?? null };
  let linea: string;
  let orden: Orden;
  if (tipo === "el_point") {
    linea = `point #${n}` + (etiq ? ` ${entrecomillar(etiq)}` : "");
    orden = crearOrden("el_point", { ...ref, label: etiq || recortar(nombreElemento(el), MAX_CARACTERES_ETIQUETA) }, linea, indice);
  } else if (texto === null) {
    linea = `${tipo === "el_focus" ? "focus" : "press"} #${n}`;
    orden = crearOrden(tipo === "el_focus" ? "el_focus" : "el_press", ref, linea, indice);
  } else {
    linea = `type #${n} ${entrecomillar(texto)}`;
    orden = crearOrden("el_type", { ...ref, text: texto }, linea, indice);
  }
  orden.fuente = raw !== linea ? raw : null;
  return orden;
}

export interface OpcionesLinea {
  /** Ancho y alto del cuadro en píxeles; sin ellos solo se exige que X e Y no sean negativos. */
  ancho?: number | null;
  alto?: number | null;
  indice?: number;
  /** La tabla de elementos que vio el modelo este turno; sin ella las líneas `#N` se rechazan. */
  elementos?: TablaElementos | null;
  /** Cómo se leen las teclas (en Windows «Delete» es suprimir). */
  plataforma?: Plataforma;
  /** Acepta los alias en español de los verbos (por defecto, sí). */
  aliasEspanol?: boolean;
}

/** Interpreta una línea. Devuelve `null` para líneas vacías y prosa. Nunca lanza. */
export function parsearLinea(linea: string, opciones: OpcionesLinea = {}): Parseado | null {
  const ancho = opciones.ancho ?? null;
  const alto = opciones.alto ?? null;
  const indice = opciones.indice ?? 0;
  const elementos = opciones.elementos ?? null;
  const teclas = { plataforma: opciones.plataforma };
  const s = limpiar(linea);
  if (!s || s.startsWith("#") || s.startsWith("//")) return null;
  const m = VERBO.exec(s);
  if (!m) return null;
  const palabra = m[1];
  let verbo = palabra.toLowerCase();
  let resto = quitarEspacios(m[2]);
  const verboCrudo = verbo;
  if (Object.prototype.hasOwnProperty.call(ALIAS_VERBOS, verbo)) verbo = ALIAS_VERBOS[verbo];
  else if (opciones.aliasEspanol !== false && Object.prototype.hasOwnProperty.call(ALIAS_VERBOS_ES, verbo)) verbo = ALIAS_VERBOS_ES[verbo];
  if (!VERBOS.has(verbo)) return null;
  // Una frase de prosa con mayúscula como «Move the mouse to…» no lleva números: es prosa, no error.
  const raw = s;
  const mal = (motivo: string): Rechazo => crearRechazo(raw, motivo, indice);
  const dentro = (x: number, y: number): boolean =>
    ancho === null || alto === null ? x >= 0 && y >= 0 : x >= 0 && x < ancho && y >= 0 && y < alto;

  if (verbo === "ink") {
    const sub = VERBO.exec(resto);
    const bajo = sub ? sub[1].toLowerCase() : "";
    const subVerbo = sub ? (Object.prototype.hasOwnProperty.call(ALIAS_DIBUJO, bajo) ? ALIAS_DIBUJO[bajo] : bajo) : "";
    if (!sub || !VERBOS_TINTA.has(subVerbo)) {
      return /^[A-Z]/.test(palabra) ? null : mal("ink needs a shape: box, circle, arrow, line, pen, clear...");
    }
    verbo = subVerbo;
    resto = quitarEspacios(sub[2]);
  }

  if (verbo === "focus" || ((verbo === "press" || verbo === "click" || verbo === "type" || verbo === "point") && resto.startsWith("#"))) {
    return lineaDeElemento(verbo, verboCrudo, palabra, resto, raw, indice, elementos);
  }

  if (verbo === "point" && NUM_INICIO.test(resto)) {
    // Modo guía: señalar un sitio (el compañero vuela allí con una etiqueta).
    const pm = PUNTO_XY.exec(resto);
    const xy = pm ? numeros([pm[1], pm[2]], 2) : null;
    if (!pm || xy === null) return mal('point needs X Y: point X Y "label"');
    if (!dentro(xy[0], xy[1])) return mal(`point ${xy[0]},${xy[1]} outside screenshot`);
    const etiq = etiqueta(pm[3]);
    if (etiq === null) return mal('point X Y takes an optional quoted label: point X Y "label"');
    return crearOrden("point_at", { x: xy[0], y: xy[1], label: etiq }, raw, indice);
  }

  if (VERBOS_TINTA.has(verbo)) {
    return parsearDibujo(verbo, palabra, resto, raw, indice, dentro, [ancho, alto], elementos);
  }

  if (VERBOS_TEXTO.has(verbo)) {
    const entre = vaEntreComillas(resto);
    if (!entre && /^[A-Z]/.test(palabra)) return null; // «Type the query into…» es prosa
    if (resto.startsWith(":")) resto = quitarEspacios(resto.slice(1));
    if (comillasSinCerrar(resto)) return mal("unterminated quoted string");
    const texto = desentrecomillar(resto);
    if (verbo === "type" && !texto) return mal("type needs text");
    if (verbo === "type" && largo(texto) > MAX_CARACTERES_TYPE) return mal(`type text longer than ${MAX_CARACTERES_TYPE} chars`);
    if (verbo === "point" && !(quitarEspacios(texto) && largo(texto) <= MAX_CARACTERES_POINT && esImprimible(texto))) {
      return mal(`point needs one short instruction (1-${MAX_CARACTERES_POINT} printable chars)`);
    }
    if (verbo === "open") {
      if (!(quitarEspacios(texto) && largo(texto) <= MAX_CARACTERES_OPEN && esImprimible(texto))) {
        return mal(`open needs an app, folder or link (1-${MAX_CARACTERES_OPEN} printable chars)`);
      }
      const error = errorDeEnlace(texto);
      if (error) return mal(error);
    }
    return crearOrden(verbo as "type", { text: texto }, raw, indice);
  }

  const tokens = resto.split(SEPARADOR).filter((t) => t.length > 0);
  const empiezaNumero = tokens.length > 0 && NUM_INICIO.test(tokens[0]);

  if (verbo === "move" || verbo === "double") {
    const xy = numeros(tokens, 2);
    if (xy === null) return empiezaNumero ? mal(`${verbo} needs X Y`) : null;
    if (!dentro(xy[0], xy[1])) return mal(`point ${xy[0]},${xy[1]} outside screenshot`);
    return crearOrden(verbo, { x: xy[0], y: xy[1] }, raw, indice);
  }

  if (verbo === "click") {
    const xy = numeros(tokens, 2);
    if (xy === null) return empiezaNumero ? mal("click needs X Y") : null;
    if (!dentro(xy[0], xy[1])) return mal(`point ${xy[0]},${xy[1]} outside screenshot`);
    let boton: "left" | "right" | "middle" = verboCrudo === "rightclick" || verboCrudo === "right_click" ? "right" : "left";
    let cuenta = 1;
    for (const t of tokens.slice(2)) {
      const tl = t.toLowerCase();
      if (tl === "left" || tl === "right" || tl === "middle") boton = tl;
      else if (/^x[1-3]$/.test(tl)) cuenta = Number(tl.slice(1));
      else return mal(`unknown click option ${repr(t)}`);
    }
    return crearOrden("click", { x: xy[0], y: xy[1], button: boton, count: cuenta }, raw, indice);
  }

  if (verbo === "drag") {
    const v = numeros(tokens, 4);
    if (v === null) return mal("drag needs X1 Y1 X2 Y2");
    if (!(dentro(v[0], v[1]) && dentro(v[2], v[3]))) return mal("drag point outside screenshot");
    return crearOrden("drag", { x1: v[0], y1: v[1], x2: v[2], y2: v[3] }, raw, indice);
  }

  if (verbo === "scroll") {
    const v = numeros(tokens, 4);
    if (v === null) return mal("scroll needs X Y DX DY");
    if (!dentro(v[0], v[1])) return mal("scroll point outside screenshot");
    return crearOrden("scroll", { x: v[0], y: v[1], dx: v[2], dy: v[3] }, raw, indice);
  }

  if (verbo === "inspect") {
    const v = numeros(tokens, 4);
    if (v === null) return mal("inspect needs X Y W H");
    if (v[2] <= 0 || v[3] <= 0) return mal("inspect needs positive W H");
    return crearOrden("inspect", { x: v[0], y: v[1], w: v[2], h: v[3] }, raw, indice);
  }

  if (verbo === "copy") {
    const v = numeros(tokens, 4);
    if (v === null) return mal("copy needs X Y W H");
    if (v[2] < MIN_COPIA_PX || v[3] < MIN_COPIA_PX) return mal(`copy needs W and H of at least ${MIN_COPIA_PX}`);
    if (!dentro(v[0], v[1])) return mal("copy region starts outside screenshot");
    return crearOrden("copy", { x: v[0], y: v[1], w: v[2], h: v[3] }, raw, indice);
  }

  if (verbo === "press") {
    if (tokens.length === 0) return mal("press needs KEY[+KEY]");
    const combo = resto.includes("+") ? parsearCombo(resto.split(" ").join(""), teclas) : parsearCombo(tokens[0], teclas);
    if (combo === null) return mal(`unknown key in ${repr(resto)}`);
    return crearOrden("press", { keys: combo }, raw, indice);
  }

  if (verbo === "hold" || verbo === "release") {
    if (tokens.length === 0) return mal(`${verbo} needs KEY`);
    if (tokens[0].toLowerCase() === "mouse") {
      // hold mouse [left|right|middle] / release mouse: pulsa o suelta un botón donde esté el puntero.
      const boton = tokens.length > 1 ? tokens[1].toLowerCase() : "left";
      if (boton !== "left" && boton !== "right" && boton !== "middle") return mal(`unknown mouse button ${repr(tokens[1])}`);
      return crearOrden(verbo, { key: "mouse", button: boton, modifier: false }, raw, indice);
    }
    const tecla = normalizarTecla(tokens[0], teclas);
    if (tecla === null) {
      if (verbo === "release" && tokens[0].toLowerCase() === "all") return crearOrden("release", { key: "all" }, raw, indice);
      return mal(`unknown key ${repr(tokens[0])}`);
    }
    return crearOrden(verbo, { key: tecla, modifier: MODIFICADORES.has(tecla) }, raw, indice);
  }

  if (verbo === "wait") {
    const v = numeros(tokens, 1);
    if (v === null) return mal("wait needs MS");
    if (!(v[0] >= 0 && v[0] <= MAX_ESPERA_MS)) return mal(`wait must be 0-${MAX_ESPERA_MS} ms`);
    return crearOrden("wait", { ms: v[0] }, raw, indice);
  }

  if (verbo === "task") {
    const corte = resto.indexOf(" ");
    const sub = (corte >= 0 ? resto.slice(0, corte) : resto).toLowerCase();
    const cola = corte >= 0 ? resto.slice(corte + 1) : "";
    if (sub === "add") {
      if (comillasSinCerrar(cola)) return mal("unterminated quoted string");
      const texto = desentrecomillar(cola);
      if (!texto) return mal("task add needs text");
      return crearOrden("task", { op: "add", text: texto }, raw, indice);
    }
    if (sub === "activate" || sub === "done") {
      const id = quitarCaracteres(quitarEspacios(cola), '"');
      if (!/^[0-9]{1,18}$/.test(id)) return mal(`task ${sub} needs a numeric ID`);
      return crearOrden("task", { op: sub, id: Number(id) }, raw, indice);
    }
    return mal("task needs add|activate|done");
  }

  return null;
}

// ── Coordenadas ────────────────────────────────────────────────────────────────
// Cómo escribe X e Y un modelo. «pixels»: píxeles de la captura (lo nativo de la gramática).
// «norm1000»: una rejilla 0-1000 sobre la captura, x y luego y (Gemini, Qwen3-VL, Holo3). Las
// líneas en rejilla se validan en la rejilla y se convierten a los píxeles del cuadro, así que la
// compuerta, el registro y el ejecutor solo ven píxeles.

export type EspacioCoordenadas = "pixels" | "norm1000";
export const ESPACIOS_COORDENADAS: readonly EspacioCoordenadas[] = ["pixels", "norm1000"];

/** Línea canónica de una orden con coordenadas (tras convertirlas). */
export function formatearOrden(o: Orden): string {
  if (TODOS_VERBOS_DIBUJO.has(o.verbo)) return formatearDibujo(o.verbo, o.args as ArgsDibujo);
  switch (o.verbo) {
    case "move":
    case "double":
      return `${o.verbo} ${o.args.x} ${o.args.y}`;
    case "click":
      return `click ${o.args.x} ${o.args.y} ${o.args.button}` + (o.args.count > 1 ? ` x${o.args.count}` : "");
    case "drag":
      return `drag ${o.args.x1} ${o.args.y1} ${o.args.x2} ${o.args.y2}`;
    case "scroll":
      return `scroll ${o.args.x} ${o.args.y} ${o.args.dx} ${o.args.dy}`;
    case "inspect":
    case "copy":
      return `${o.verbo} ${o.args.x} ${o.args.y} ${o.args.w} ${o.args.h}`;
    case "point_at":
      return `point ${o.args.x} ${o.args.y}` + (o.args.label ? ` ${entrecomillar(o.args.label)}` : "");
    default:
      return o.raw;
  }
}

/**
 * Convierte una orden escrita en la rejilla 0-1000 a píxeles del cuadro. Los puntos y los tamaños
 * se escalan; la cantidad de un scroll (DX DY) no, porque es cuánto desplazar y no un sitio.
 */
export function rejillaACuadro(o: Orden, ancho: number, alto: number): Parseado {
  if (TODOS_VERBOS_DIBUJO.has(o.verbo)) return dibujoAPx(o, ancho, alto);
  if (!VERBOS_COORDENADAS.has(o.verbo)) return o;
  const a: Record<string, unknown> = { ...o.args };
  for (const [kx, ky] of [["x", "y"], ["x1", "y1"], ["x2", "y2"]] as const) {
    const vx = a[kx];
    const vy = a[ky];
    if (typeof vx === "number" && typeof vy === "number") {
      a[kx] = rejillaAPx(vx, ancho);
      a[ky] = rejillaAPx(vy, alto);
    }
  }
  if (VERBOS_RECTANGULO.has(o.verbo) && typeof a.w === "number" && typeof a.h === "number") {
    a.w = largoRejillaAPx(a.w, ancho);
    a.h = largoRejillaAPx(a.h, alto);
  }
  const fuera = { ...o, args: a, fuente: o.raw } as Orden;
  fuera.raw = formatearOrden(fuera);
  return fuera;
}

/** Espacio en que un modelo escribe coordenadas, por convención de su id (adaptadores de varios proveedores). */
export function espacioDeModelo(modelo: string): EspacioCoordenadas {
  const m = modelo.toLowerCase();
  // Qwen3-VL, Qwen3.5 y Holo3 señalan en una rejilla 0-1000; Qwen2.5-VL usa píxeles.
  const nombre = m.slice(m.lastIndexOf("/") + 1);
  if (/^(?:qwen3-vl|qwen3\.5|holo-?3(?:\.\d+)?)(?:$|[:-])/.test(nombre)) return "norm1000";
  return m.includes("gemini") ? "norm1000" : "pixels";
}

/** El espacio del planificador: el de la configuración si nombra uno, si no el del proveedor, si no píxeles. */
export function espacioCoordenadas(
  proveedor: { espacioCoordenadas?: string } | null,
  forzado?: string | null,
): EspacioCoordenadas | { error: string } {
  if (forzado && forzado !== "auto") {
    if (forzado !== "pixels" && forzado !== "norm1000") return { error: `espacio de coordenadas desconocido ${repr(forzado)}; usa auto, pixels o norm1000` };
    return forzado;
  }
  const e = proveedor?.espacioCoordenadas;
  return e === "pixels" || e === "norm1000" ? e : "pixels";
}

// ── Parser en flujo ────────────────────────────────────────────────────────────

export interface OpcionesParser {
  ancho?: number | null;
  alto?: number | null;
  espacio?: EspacioCoordenadas;
  elementos?: TablaElementos | null;
  plataforma?: Plataforma;
  aliasEspanol?: boolean;
}

/**
 * Parser en flujo: se le dan trozos de texto y devuelve, en cuanto se cierra cada línea, sus
 * órdenes validadas. Una línea a medias nunca produce nada hasta su salto de línea o `cerrar()`.
 */
export class ParserLineas {
  readonly ancho: number | null;
  readonly alto: number | null;
  readonly espacio: EspacioCoordenadas;
  readonly elementos: TablaElementos | null;
  readonly plataforma?: Plataforma;
  readonly aliasEspanol: boolean;
  /** Texto recibido que aún no forma una línea completa. */
  buffer = "";
  /** Órdenes y rechazos emitidos (el índice de la siguiente línea). */
  cuenta = 0;
  enBloqueCodigo = false;
  /** Líneas de prosa ignoradas. */
  readonly prosa: string[] = [];
  /** Motivo si la configuración no vale (p. ej. rejilla sin tamaño de cuadro): entonces todo se rechaza. */
  readonly errorConfiguracion: string | null;

  constructor(opciones: OpcionesParser = {}) {
    this.ancho = opciones.ancho ?? null;
    this.alto = opciones.alto ?? null;
    this.espacio = opciones.espacio ?? "pixels";
    this.elementos = opciones.elementos ?? null;
    this.plataforma = opciones.plataforma;
    this.aliasEspanol = opciones.aliasEspanol !== false;
    let error: string | null = null;
    if (!ESPACIOS_COORDENADAS.includes(this.espacio)) {
      error = `unknown coordinate space ${repr(String(this.espacio))}; use one of pixels, norm1000`;
    } else if (this.espacio === "norm1000" && !(this.ancho && this.alto && this.ancho > 0 && this.alto > 0)) {
      // Sin el tamaño del cuadro los puntos de la rejilla no se pueden convertir y llegarían como píxeles.
      error = `norm1000 needs the frame width and height, got ${this.ancho ?? "None"}x${this.alto ?? "None"}`;
    }
    this.errorConfiguracion = error;
  }

  /** Añade un trozo y devuelve lo que salga de las líneas que ya se cerraron. */
  alimentar(trozo: string): Parseado[] {
    this.buffer += trozo;
    const fuera: Parseado[] = [];
    let corte = this.buffer.indexOf("\n");
    while (corte >= 0) {
      const linea = this.buffer.slice(0, corte);
      this.buffer = this.buffer.slice(corte + 1);
      fuera.push(...this.linea(linea));
      corte = this.buffer.indexOf("\n");
    }
    return fuera;
  }

  /** Fin del flujo: la última línea, aunque no lleve salto de línea. */
  cerrar(): Parseado[] {
    const linea = this.buffer;
    this.buffer = "";
    return quitarEspacios(linea) ? this.linea(linea) : [];
  }

  private linea(linea: string): Parseado[] {
    const limpia = quitarEspacios(linea);
    let texto = linea;
    if (limpia.startsWith("```")) {
      this.enBloqueCodigo = !this.enBloqueCodigo;
      const resto = quitarEspacios(quitarCaracteres(limpia, "`", "izq"));
      // ```text → etiqueta de lenguaje, se ignora; ```click 1 2``` → orden
      if (!resto || (/^[A-Za-z0-9_-]+$/.test(resto) && !VERBOS.has(resto.toLowerCase()))) return [];
      texto = resto;
    }
    if (this.errorConfiguracion) {
      if (!limpia) return [];
      return [crearRechazo(limpia, this.errorConfiguracion, this.cuenta++)];
    }
    let p: Parseado | null;
    const base = { indice: this.cuenta, elementos: this.elementos, plataforma: this.plataforma, aliasEspanol: this.aliasEspanol };
    if (this.espacio === "norm1000" && this.ancho && this.alto) {
      // Se valida en la rejilla (0..1000 incluidos) y luego se convierte.
      p = parsearLinea(texto, { ...base, ancho: REJILLA + 1, alto: REJILLA + 1 });
      if (p && p.tipo === "orden") p = rejillaACuadro(p, this.ancho, this.alto);
    } else {
      p = parsearLinea(texto, { ...base, ancho: this.ancho, alto: this.alto });
    }
    if (p === null) {
      if (limpia) this.prosa.push(limpia);
      return [];
    }
    this.cuenta += 1;
    return [p];
  }
}

/** Interpreta un texto entero (todas sus líneas, también la última sin salto). */
export function parsearTodo(texto: string, opciones: OpcionesParser = {}): Parseado[] {
  const p = new ParserLineas(opciones);
  return [...p.alimentar(texto), ...p.cerrar()];
}

/** Verbo de la orden sin prefijos internos: `el_press` → `press`, `point_at` → `point`, `el_box` → `box`. */
export function verboVisible(verbo: string): string {
  if (verbo === "point_at") return "point";
  return verbo.startsWith("el_") ? verbo.slice(3) : verbo;
}

/** `true` si la orden cambia algo fuera (pasa por el riesgo de la compuerta). */
export function esMutante(o: Orden): boolean {
  return MUTANTES.has(o.verbo);
}

/** `true` si el modo guía la deja pasar. */
export function esDeGuia(o: Orden): boolean {
  return VERBOS_GUIA.has(o.verbo);
}
