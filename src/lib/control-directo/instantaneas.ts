/**
 * Reflejo de Astraura: órdenes instantáneas en lenguaje natural, resueltas sin ningún modelo.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `instant.py`.
 *
 *     open <app o carpeta>      → open "<nombre>"         (abre Documentos / open Safari)
 *     scroll up|down [N]        → scroll X Y 0 DY          (N muescas de 3 líneas; 3 por defecto)
 *     scroll down a page, page down, half a page            (una página es el 85 % del alto)
 *     next tab | previous tab   → press control+tab | control+shift+tab
 *     zoom in | zoom out        → press cmd+= | cmd+-      (ctrl en Windows y Linux)
 *     find, go back, go forward, reload, new tab, undo       (solo en un navegador, salvo deshacer)
 *     press <combo>             → press <combo>
 *     click | double click | right click                     (donde está el puntero)
 *     type <texto>              → type "<texto>"
 *     again | a little more     → repite el último scroll si fue hace < 15 s (la mitad con «a little more»)
 *     another page              → repite el scroll, o una página abajo
 *
 * Y en español (`instantaneas-es.ts`): «baja», «baja un poco», «sube», «otra vez», «un poco más»,
 * «siguiente pestaña», «pestaña anterior», «acerca», «aleja», «escribe…», «abre…», «clic»,
 * «doble clic», «pulsa cmd+t», «atrás», «recarga la página»…
 *
 * Una coincidencia se convierte en líneas normales de la gramática que pasan por la compuerta y
 * el modo de la sesión igual que las de un modelo. Todo lo demás —también una frase que solo
 * se parece («abre el archivo y mándalo a Ana», «type a reply to Anna»)— devuelve `null` y va al
 * planificador. No hace falta modelo, red ni clave. Dentro de StarSeed, «atrás», «adelante»,
 * «deshacer» y «rehacer» usan el historial universal del dock en vez de un atajo de navegador.
 */

import { MAX_CARACTERES_OPEN, MAX_CARACTERES_TYPE } from "./gramatica";
import { enlaceInstantaneo, errorDeEnlace } from "./gramatica-enlaces";
import { parsearCombo } from "./gramatica-teclas";
import { NS, S, W, entrecomillar, esImprimible, dividirEspacios, digitosAscii, largo, quitarCaracteres, quitarEspacios, quitarEspaciosDerecha, rx } from "./gramatica-unicode";
import {
  FRONTERA,
  MAX_CARACTERES_ABRIR,
  MAX_MUESCAS,
  MAX_PAGINAS,
  MUESCAS_POR_DEFECTO,
  PX_MUESCA,
  SOLO_NAVEGADOR,
  FRACCION_PAGINA,
  entreComillas,
  esNavegador,
  esStarSeed,
  repeticion,
  scrollDe,
  teclasAtajo,
  teclasZoom,
  type Atajo,
  type Intencion,
  type OpcionesReflejo,
} from "./instantaneas-base";
import { atajoEspanolExtra, cortesiaEspanol, enlaceDictado, reconocerEspanol, sufijoCortesiaEspanol } from "./instantaneas-es";
import { limpiarTranscripcion, esPalabraDeParada } from "./voz-texto";

export * from "./instantaneas-base";
export { reconocerEspanol } from "./instantaneas-es";

const B = FRONTERA;
// Palabras que hacen de una frase una tarea para el modelo y no una orden instantánea.
const PARECE_TAREA = rx(`${B}(?:and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if)${B}|[,;:!?]`, "i");
const ARTICULO = rx(`^(?:a|an|the|my|some|this|that|new)(?!${W})`, "i");
const NOMBRE_ABRIR = rx(`^(?:${W}|[ .'&+~/-])+$`);
const CORTESIA = rx(`^(?:please${S}+|hey${S}+(?:freefall|astraura)[,${S.slice(1, -1)}]+|(?:freefall|astraura)[,${S.slice(1, -1)}]+|can you${S}+|could you${S}+)+`, "i");
const POR_FAVOR_FINAL = rx(`${S}please[.!]*$`, "i");
const SCROLL = rx(
  `^scroll${S}+(up|down)(?:${S}+(?:by${S}+)?(\\p{Nd}{1,3})(?:${S}+(?:times|notches|steps|lines))?|${S}+(a${S}+(?:little${S}+)?bit|a${S}+little|a${S}+lot|more))?$`,
  "i",
);
const NUMEROS: Readonly<Record<string, number>> = { a: 1, one: 1, "1": 1, two: 2, three: 3, four: 4, five: 5 };
const SCROLL_PAGINA = rx(
  `^(?:scroll|go|move)${S}+(up|down)${S}+(?:by${S}+)?` +
    `(?:(half)${S}+(?:a${S}+|of${S}+a${S}+)?|(a|one|two|three|four|five|\\p{Nd}{1,2})${S}+(?:full${S}+|whole${S}+|entire${S}+)?)` +
    `(?:page|screen)s?$`,
  "i",
);
const TECLA_PAGINA = rx(`^page${S}+(up|down)$`, "i");
const OTRA_PAGINA = rx(`^(?:another|one${S}+more|next)${S}+(?:full${S}+)?(?:page|screen)$|^another(?:${S}+one)?$`, "i");
const PESTANA = rx(`^(?:(?:go|switch)${S}+to${S}+)?(?:the${S}+)?(next|previous|prev)${S}+tab$`, "i");
const ZOOM = rx(`^zoom${S}+(in|out)$`, "i");
const CLIC = rx(`^(?:(double|right)[${S.slice(1, -1)}-]+)?click(?:${S}+(?:here|there|it|that))?$`, "i");
// Atajos comunes por su frase exacta (inglés y español): algo más largo («find Jev on this page»,
// «go back to the inbox») va al modelo. Cada uno es un combo: no se teclea nada.
const FRASES_ATAJO: Readonly<Record<Atajo, string>> = {
  find:
    `find|find${S}+(?:on|in)${S}+(?:this${S}+|the${S}+)?page|(?:open|show)${S}+(?:the${S}+)?find(?:${S}+bar)?` +
    `|search${S}+(?:on${S}+)?(?:this|the)${S}+page` +
    `|abr[ea]${S}+(?:la${S}+)?barra${S}+de${S}+b[uú]squeda|buscar${S}+en${S}+(?:la|esta)${S}+p[aá]gina`,
  back: `(?:go${S}+)?back|go${S}+back${S}+a${S}+page|(?:ir${S}+)?atr[aá]s|vuelve${S}+atr[aá]s|volver(?:${S}+atr[aá]s)?|regresar`,
  forward: `go${S}+forward|(?:ir${S}+)?adelante|avanzar`, // «forward» a secas podría ser reenviar un correo
  reload:
    `(?:reload|refresh)(?:${S}+(?:the|this)${S}+page)?` +
    `|(?:recarga|recargar|actualiza|actualizar)(?:${S}+(?:la|esta)${S}+p[aá]gina)?`,
  new_tab: `(?:open${S}+)?(?:a${S}+)?new${S}+tab|(?:abr[ea]${S}+)?(?:una${S}+)?nueva${S}+pesta[nñ]a`,
  undo: `undo(?:${S}+(?:that|it|this))?|deshac(?:er|e)(?:${S}+eso)?`,
};
const NOMBRES_ATAJO = Object.keys(FRASES_ATAJO) as Atajo[];
const ATAJO = rx(`^(?:${NOMBRES_ATAJO.map((n) => `(?<${n}>${FRASES_ATAJO[n]})`).join("|")})$`, "i");
const REPETIR = rx(
  `^(?:(again|once${S}+more|one${S}+more${S}+time|keep${S}+going|keep${S}+scrolling|scroll${S}+more|more)` +
    `|((?:a${S}+)?(?:little|tiny|bit|wee)(?:${S}+bit)?${S}+more))$`,
  "i",
);
const ABRIR_RESTO = rx(`^(?:open|abre|abrir|abra)${S}+([^\\n]+)$`, "i");
const VERBO_RESTO = rx(`^(${NS}+)(?:${S}+([^]*))?$`);
const HAY_ESPACIO = rx(S);

/** Atajo del dock dentro de StarSeed para un atajo de navegador, si lo hay. */
const ATAJO_DOCK: Partial<Record<Atajo, "atras" | "adelante" | "deshacer">> = { back: "atras", forward: "adelante", undo: "deshacer" };

/** Error del reflejo que se cuenta a la persona (en español). */
export class ErrorReflejo extends Error {}

function atajoDe(texto: string, op: OpcionesReflejo): Intencion | null | undefined {
  const frase = quitarEspacios(quitarCaracteres(texto.normalize("NFC").toLowerCase(), "¡¿", "izq"));
  const m = ATAJO.exec(frase);
  let nombre: Atajo | "redo" | null = null;
  if (m && m.groups) nombre = NOMBRES_ATAJO.find((n) => m.groups?.[n] !== undefined) ?? null;
  if (!nombre) nombre = atajoEspanolExtra(frase);
  if (!nombre) return undefined;
  if (esStarSeed(op.app)) {
    // Dentro de StarSeed el historial universal del dock hace atrás, adelante, deshacer y rehacer.
    if (nombre === "redo") return { tipo: "dock", accion: "rehacer" };
    const dock = ATAJO_DOCK[nombre];
    if (dock) return { tipo: "dock", accion: dock };
  }
  if (nombre === "redo") return null; // fuera de StarSeed rehacer no tiene un atajo único: lo decide el modelo
  if (SOLO_NAVEGADOR.has(nombre) && !esNavegador(op.app)) {
    // Ni aquí ni como otra cosa: «open the find bar» no debe volverse `open "find bar"`.
    return null;
  }
  return { tipo: "press", teclas: teclasAtajo(nombre, op.plataforma) };
}

/** La orden instantánea que pide `texto`, o `null` (va al planificador). Nunca lanza; < 5 ms. */
export function reconocerFrase(texto: string, op: OpcionesReflejo = {}): Intencion | null {
  if (typeof texto !== "string" || quitarEspacios(texto).includes("\n") || largo(texto) > MAX_CARACTERES_TYPE + 16) return null;
  // Si la frase es una palabra de parada, ir al planificador (no ejecutar orden)
  if (esPalabraDeParada(texto)) return null;
  // Antes de quitar la puntuación final: un punto o un «!» pueden ser parte de la dirección.
  let peticion = quitarEspacios(texto).replace(CORTESIA, "");
  peticion = cortesiaEspanol(peticion);
  const fin = POR_FAVOR_FINAL.exec(peticion) ?? sufijoCortesiaEspanol(peticion);
  if (fin) {
    peticion = quitarEspaciosDerecha(peticion.slice(0, fin.index));
    if (peticion.endsWith(",")) peticion = peticion.slice(0, -1);
  }
  const abrir = ABRIR_RESTO.exec(peticion);
  if (abrir) {
    const resto = abrir[1];
    const citado = entreComillas(resto);
    const dictado = citado === null ? enlaceDictado(resto) : null;
    if (dictado) return { tipo: "open", texto: dictado };
    if (citado !== null || !HAY_ESPACIO.test(resto)) {
      let enlace = enlaceInstantaneo(citado || resto);
      // Una frase dictada acaba en punto: «Open Amazon.com.». Se reintenta sin un punto final y
      // solo vale si sale un enlace https a un host con dominio real. Los nombres de app ganan.
      if (citado === null && resto.endsWith(".") && !/[/#?]/.test(resto) && (enlace === null || !enlace.startsWith("https://"))) {
        const otro = enlaceInstantaneo(resto.slice(0, -1));
        if (otro !== null && otro.startsWith("https://")) enlace = otro;
      }
      if (enlace) return { tipo: "open", texto: enlace };
    }
  }
  const s = quitarEspacios(quitarCaracteres(peticion.split("’").join("'"), " .!", "der"));
  if (!s) return null;
  const bajo = s.toLowerCase();
  // Se separa el verbo por cualquier espacio (tabulador, espacio duro), no solo uno literal.
  const vm = VERBO_RESTO.exec(s);
  if (!vm) return null;
  const verbo = vm[1].toLowerCase();
  const resto = quitarEspacios(vm[2] ?? "");

  // Las palabras entre comillas son texto, nunca un atajo («search 'undo'»).
  if (!/["'“”‘«»]/.test(s)) {
    const atajo = atajoDe(bajo, op);
    if (atajo !== undefined) return atajo;
  }

  if (verbo === "type" && resto) {
    const q = entreComillas(resto);
    let cuerpo: string;
    if (q !== null) cuerpo = q;
    else {
      // Sin comillas: texto literal solo si no parece una tarea («type a reply to Anna» va al modelo).
      cuerpo = resto;
      if (ARTICULO.test(cuerpo) || PARECE_TAREA.test(cuerpo)) return null;
    }
    if (!cuerpo || largo(cuerpo) > MAX_CARACTERES_TYPE || cuerpo.includes("\n") || !esImprimible(cuerpo)) return null;
    return { tipo: "type", texto: cuerpo };
  }

  if (verbo === "open" && resto) {
    let nombre = quitarEspacios(resto.replace(rx(`^(?:the|my)${S}+`, "i"), ""));
    nombre = quitarEspacios(nombre.replace(rx(`${S}(?:app|application)$`, "i"), ""));
    nombre = quitarEspacios(nombre.replace(rx(`${S}folder$`, "i"), ""));
    if (
      !nombre ||
      largo(nombre) > MAX_CARACTERES_ABRIR ||
      dividirEspacios(nombre).length > 4 ||
      !NOMBRE_ABRIR.test(nombre) ||
      ARTICULO.test(nombre) ||
      PARECE_TAREA.test(nombre) ||
      ["tab", "window", "it", "this", "that", "up", "a new tab", "new tab"].includes(nombre.toLowerCase())
    ) {
      return null;
    }
    return { tipo: "open", texto: nombre };
  }

  let m = SCROLL.exec(bajo);
  if (m) {
    const signo = m[1] === "down" ? 1 : -1;
    let muescas = MUESCAS_POR_DEFECTO;
    if (m[2]) {
      muescas = Number(digitosAscii(m[2]));
      if (!(muescas >= 1 && muescas <= MAX_MUESCAS)) return null;
    } else if (m[3]) {
      const palabra = m[3];
      muescas = palabra.includes("lot") ? 8 : palabra === "more" ? MUESCAS_POR_DEFECTO : 1;
    }
    return scrollDe(signo * muescas * PX_MUESCA);
  }

  m = SCROLL_PAGINA.exec(bajo);
  if (m) {
    const signo = m[1] === "down" ? 1 : -1;
    if (m[2]) return scrollDe(0, signo * 0.5);
    const n = NUMEROS[m[3]] ?? Number(digitosAscii(m[3]));
    if (!(n >= 1 && n <= MAX_PAGINAS)) return null;
    return scrollDe(0, signo * n);
  }

  m = TECLA_PAGINA.exec(bajo);
  if (m) return scrollDe(0, m[1] === "down" ? 1 : -1);

  if (OTRA_PAGINA.test(bajo)) {
    const rep = repeticion(op, 1);
    if (rep) return rep;
    if (bajo.startsWith("another") && !bajo.includes("page") && !bajo.includes("screen")) return null; // «another» solo no dice nada sin un scroll antes
    return scrollDe(0, 1);
  }

  m = PESTANA.exec(bajo);
  if (m) return { tipo: "press", teclas: m[1] === "next" ? ["control", "tab"] : ["control", "shift", "tab"] };

  m = ZOOM.exec(bajo);
  if (m) return { tipo: "press", teclas: teclasZoom(m[1] === "in", op.plataforma) };

  if (verbo === "press" && resto) {
    let combo = resto.replace(rx(`^the${S}+`, "i"), "");
    combo = quitarEspacios(combo.replace(rx(`${S}(?:key|keys)$`, "i"), ""));
    const palabras = dividirEspacios(combo.split("+").join(" "));
    if (palabras.length === 0 || palabras.length > 5) return null;
    const teclas = parsearCombo(palabras.join("+"), { plataforma: op.plataforma });
    if (teclas === null) return null;
    return { tipo: "press", teclas };
  }

  m = CLIC.exec(bajo);
  if (m) {
    if (m[1] && m[1].toLowerCase() === "double") return { tipo: "click", boton: "left", cuenta: 2 };
    if (m[1] && m[1].toLowerCase() === "right") return { tipo: "click", boton: "right", cuenta: 1 };
    return { tipo: "click", boton: "left", cuenta: 1 };
  }

  m = REPETIR.exec(bajo);
  if (m) return repeticion(op, m[2] ? 0.5 : 1);

  return reconocerEspanol(s, bajo, op);
}

/** `v` por `k`, al menos una línea de 40 px y en la misma dirección. */
function escalado(v: number, k: number): number {
  if (!v) return 0;
  const r = Math.max(40, redondear(Math.abs(v) * k));
  return v < 0 ? -r : r;
}

export type PlanReflejo =
  | { tipo: "lineas"; lineas: string[] }
  | { tipo: "dock"; accion: Extract<Intencion, { tipo: "dock" }>["accion"] }
  | { tipo: "error"; motivo: string };

/**
 * Líneas de la gramática para `intencion` en un cuadro de `ancho` × `alto` píxeles. `puntero` es
 * el puntero de la persona en ese cuadro, o `null`. Los scrolls caen bajo el puntero si se sabe
 * (así el puntero no salta) o en el centro; un clic necesita el puntero. Nunca lanza.
 */
export function planificarReflejo(intencion: Intencion, ancho: number, alto: number, puntero: [number, number] | null = null): PlanReflejo {
  if (intencion.tipo === "dock") return { tipo: "dock", accion: intencion.accion };
  if (!(ancho > 0 && alto > 0)) return { tipo: "error", motivo: "Todavía no hay cuadro de pantalla." };
  let p = puntero;
  if (p !== null && !(p[0] >= 0 && p[0] < ancho && p[1] >= 0 && p[1] < alto)) p = null;
  const [x, y] = p ?? [Math.floor(ancho / 2), Math.floor(alto / 2)];
  switch (intencion.tipo) {
    case "scroll": {
      let dy = intencion.dy;
      if (intencion.paginas) {
        const v = Math.max(PX_MUESCA, redondear(Math.abs(intencion.paginas) * alto * FRACCION_PAGINA));
        dy = intencion.paginas < 0 ? -v : v;
      }
      return { tipo: "lineas", lineas: [`scroll ${x} ${y} ${intencion.dx} ${dy}`] };
    }
    case "repeat":
      return { tipo: "lineas", lineas: [`scroll ${x} ${y} ${escalado(intencion.dx, intencion.escala)} ${escalado(intencion.dy, intencion.escala)}`] };
    case "press":
      return { tipo: "lineas", lineas: ["press " + intencion.teclas.join("+")] };
    case "type":
      return { tipo: "lineas", lineas: ["type " + entrecomillar(intencion.texto)] };
    case "open": {
      const error = errorDeEnlace(intencion.texto);
      if (error) return { tipo: "error", motivo: error };
      if (largo(intencion.texto) > MAX_CARACTERES_OPEN) return { tipo: "error", motivo: `open address exceeds ${MAX_CARACTERES_OPEN} characters` };
      return { tipo: "lineas", lineas: ["open " + entrecomillar(intencion.texto)] };
    }
    case "click":
      if (p === null) {
        return {
          tipo: "error",
          motivo: "Señala lo que quieres pulsar y luego di «clic»: el puntero no está sobre la pantalla que ve Astraura.",
        };
      }
      if (intencion.cuenta === 2) return { tipo: "lineas", lineas: [`double ${x} ${y}`] };
      return { tipo: "lineas", lineas: [`click ${x} ${y}` + (intencion.boton === "right" ? " right" : "")] };
  }
}

/** `round()` de Python (al par en los empates). */
function redondear(v: number): number {
  const piso = Math.floor(v);
  const d = v - piso;
  return d > 0.5 ? piso + 1 : d < 0.5 ? piso : piso % 2 === 0 ? piso : piso + 1;
}

/** Variante que lanza `ErrorReflejo` como `instant.plan` de Freefall (para quien prefiera excepciones). */
export function planificarReflejoOLanzar(intencion: Intencion, ancho: number, alto: number, puntero: [number, number] | null = null): string[] {
  const p = planificarReflejo(intencion, ancho, alto, puntero);
  if (p.tipo === "error") throw new ErrorReflejo(p.motivo);
  if (p.tipo === "dock") throw new ErrorReflejo(`«${p.accion}» usa el historial del dock, no una línea de la gramática.`);
  return p.lineas;
}

export interface Cuadro {
  ancho: number;
  alto: number;
  /** Región recortada (captura de una app) en puntos globales: [x, y, ancho, alto]. */
  region?: [number, number, number, number] | null;
  /** Pantalla del cuadro entero. */
  pantalla?: string | number | null;
}

export interface Pantalla {
  origen: [number, number];
  anchoPt: number;
  altoPt: number;
}

/** Punto global (puntos de pantalla) → píxeles del cuadro, o `null` si cae fuera. */
export function punteroEnCuadro(gx: number, gy: number, cuadro: Cuadro, pantallas: Record<string, Pantalla>): [number, number] | null {
  if (!Number.isFinite(gx) || !Number.isFinite(gy)) return null;
  let ox: number;
  let oy: number;
  let wPt: number;
  let hPt: number;
  if (cuadro.region && cuadro.region.length === 4 && cuadro.region.every((v) => typeof v === "number")) {
    [ox, oy, wPt, hPt] = cuadro.region;
  } else {
    const d = cuadro.pantalla === null || cuadro.pantalla === undefined ? undefined : pantallas[String(cuadro.pantalla)];
    if (!d) return null;
    [ox, oy] = d.origen;
    wPt = d.anchoPt;
    hPt = d.altoPt;
    if (![ox, oy, wPt, hPt].every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  }
  if (!(wPt > 0 && hPt > 0)) return null;
  const lx = gx - ox;
  const ly = gy - oy;
  if (!(lx >= 0 && lx < wPt && ly >= 0 && ly < hPt)) return null;
  return [Math.trunc((lx * cuadro.ancho) / wPt), Math.trunc((ly * cuadro.alto) / hPt)];
}

/** Resultado del reflejo con su tiempo medido, para el registro y el objetivo de < 5 ms. */
export interface ResultadoReflejo {
  intencion: Intencion | null;
  ms: number;
}

/** `reconocerFrase` midiendo cuánto tarda. */
export function reflejo(texto: string, op: OpcionesReflejo = {}, reloj: () => number = ahoraMs): ResultadoReflejo {
  const t0 = reloj();
  const intencion = reconocerFrase(texto, op);
  return { intencion, ms: reloj() - t0 };
}

function ahoraMs(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}
