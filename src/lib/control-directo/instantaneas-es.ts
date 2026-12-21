/**
 * Reflejo en español: las mismas órdenes instantáneas de Freefall dichas como las dice una persona
 * hispanohablante, sin modelo y en < 5 ms.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `instant.py`.
 *
 *     baja | baja un poco | baja mucho | baja 5 | sube | más abajo | sigue bajando
 *     baja una página | sube media página | baja dos pantallas | página abajo | otra página
 *     otra vez | de nuevo | más | un poco más              (repite el último scroll si fue hace < 15 s)
 *     siguiente pestaña | pestaña anterior | acerca | aleja
 *     pulsa cmd+t | pulsa control más t | presiona intro | clic | doble clic | clic derecho
 *     escribe hola mundo | escribe «nos vemos» | abre Documentos | abre la carpeta Descargas
 *     abre example punto com                               (enlace dictado → https://example.com)
 *     vuelve | regresa | busca en la página | refresca | rehacer (rehacer solo dentro de StarSeed)
 *
 * Con el mismo filtro «parece una tarea» que Freefall: «abre el archivo y mándalo a Ana» o
 * «escribe una respuesta a Ana» van al planificador. La cortesía («por favor», «oye Astraura»,
 * «puedes…») se quita antes de mirar la frase.
 */

import { enlaceInstantaneo } from "./gramatica-enlaces";
import { parsearCombo } from "./gramatica-teclas";
import { S, W, digitosAscii, dividirEspacios, esImprimible, largo, quitarEspacios, rx } from "./gramatica-unicode";
import {
  FRONTERA,
  MAX_CARACTERES_ABRIR,
  MAX_MUESCAS,
  MAX_PAGINAS,
  MUESCAS_POR_DEFECTO,
  PX_MUESCA,
  entreComillas,
  repeticion,
  scrollDe,
  teclasZoom,
  type Atajo,
  type Intencion,
  type OpcionesReflejo,
} from "./instantaneas-base";

const MAX_TEXTO = 2_000;
const ESP_CLASE = S.slice(1, -1);
const B = FRONTERA;

const CORTESIA = rx(
  `^(?:por${S}+favor[,${ESP_CLASE}]+|porfa(?:vor)?[,${ESP_CLASE}]+|oye${S}+astraura[,${ESP_CLASE}]+|oye[,${ESP_CLASE}]+|` +
    `hola${S}+astraura[,${ESP_CLASE}]+|hey${S}+astraura[,${ESP_CLASE}]+|astraura[,${ESP_CLASE}]+|puedes${S}+|podr[ií]as${S}+)+`,
  "i",
);
const CORTESIA_FINAL = rx(`${S}(?:por${S}+favor|porfa(?:vor)?|gracias)[.!]*$`, "i");

/** Quita la cortesía del principio («por favor», «oye Astraura,», «puedes…»). */
export function cortesiaEspanol(peticion: string): string {
  return peticion.replace(CORTESIA, "");
}

/** La cortesía del final («…, por favor.»), para cortarla como `please` en inglés. */
export function sufijoCortesiaEspanol(peticion: string): RegExpExecArray | null {
  return CORTESIA_FINAL.exec(peticion);
}

const DICTADO = rx(`^[\\p{L}\\p{N}-]+(?:${S}+(?:punto|dot)${S}+[\\p{L}\\p{N}-]+)+$`, "i");

/** Enlace dictado: «starseed punto mx» o «example dot com» → https://starseed.mx, si el dominio existe.
 * «x punto app» se queda como nombre de app (Safari.app), igual que en Freefall. */
export function enlaceDictado(resto: string): string | null {
  const r = quitarEspacios(resto);
  if (!DICTADO.test(r)) return null;
  const junto = r.replace(rx(`${S}+(?:punto|dot)${S}+`, "gi"), ".").toLowerCase();
  const enlace = enlaceInstantaneo(junto);
  return enlace !== null && enlace.startsWith("https://") ? enlace : null;
}

// ── Atajos con frase exacta (además de los de Freefall) ─────────────────────────

const ATAJOS_EXTRA: ReadonlyArray<[Atajo | "redo", RegExp]> = [
  ["back", rx(`^(?:vuelve|regresa|retrocede|ve${S}+(?:hacia${S}+)?atr[aá]s|ir${S}+hacia${S}+atr[aá]s|p[aá]gina${S}+anterior|vuelve${S}+a${S}+la${S}+p[aá]gina${S}+anterior)$`)],
  ["forward", rx(`^(?:avanza|ve${S}+(?:hacia${S}+)?adelante|ir${S}+hacia${S}+adelante)$`)],
  ["find", rx(`^(?:buscar|busca${S}+en${S}+(?:la|esta)${S}+p[aá]gina|abre${S}+buscar)$`)],
  ["reload", rx(`^(?:refresca|refrescar)(?:${S}+(?:la|esta)${S}+p[aá]gina)?$`)],
  ["new_tab", rx(`^(?:(?:abr[ea]${S}+)?(?:una${S}+)?pesta[nñ]a${S}+nueva)$`)],
  ["redo", rx(`^(?:redo|rehacer|rehaz|rehazlo)$`)],
];

/** Un atajo de frase exacta que no está en la lista de Freefall, o `null`. */
export function atajoEspanolExtra(frase: string): Atajo | "redo" | null {
  for (const [nombre, re] of ATAJOS_EXTRA) if (re.test(frase)) return nombre;
  return null;
}

// ── Filtro «parece una tarea» ───────────────────────────────────────────────────

const PARECE_TAREA = rx(
  `${B}(?:y|e|luego|despu[eé]s|entonces|en|a|al|con|para|por|de|del|desde|hasta|sobre|que|si|cuando|mientras|antes|tras|pero)${B}|[,;:!?¿¡]`,
  "i",
);
const ARTICULO = rx(`^(?:un|una|unos|unas|el|la|los|las|lo|mi|mis|tu|tus|su|sus|este|esta|ese|esa|nuevo|nueva|algo|alg[uú]n|alguna)(?!${W})`, "i");
const NOMBRE_ABRIR = rx(`^(?:${W}|[ .'&+~/-])+$`);

// ── Scroll ──────────────────────────────────────────────────────────────────────

const ABAJO =
  `baja|bajar|desciende|descender|abajo|m[aá]s${S}+abajo|sigue${S}+bajando|contin[uú]a${S}+bajando|` +
  `despl[aá]za(?:te)?${S}+(?:hacia${S}+)?abajo|scroll${S}+(?:hacia${S}+)?abajo`;
const ARRIBA =
  `sube|subir|asciende|ascender|arriba|m[aá]s${S}+arriba|sigue${S}+subiendo|contin[uú]a${S}+subiendo|` +
  `despl[aá]za(?:te)?${S}+(?:hacia${S}+)?arriba|scroll${S}+(?:hacia${S}+)?arriba`;
const ES_ABAJO = rx(`^(?:${ABAJO})$`, "i");
const NUMEROS: Readonly<Record<string, number>> = {
  un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
};
const PALABRAS_NUMERO = Object.keys(NUMEROS).join("|");
const SCROLL = rx(
  `^(${ABAJO}|${ARRIBA})` +
    `(?:${S}+(\\p{Nd}{1,3}|${PALABRAS_NUMERO})(?:${S}+(?:veces|muescas|pasos|l[ií]neas))?` +
    `|${S}+(un${S}+poco|un${S}+poquito|poco|poquito|un${S}+pel[ií]n|algo|mucho|bastante|m[aá]s))?$`,
  "i",
);
const SCROLL_PAGINA = rx(
  `^(${ABAJO}|${ARRIBA})${S}+(?:(media)${S}+(?:p[aá]gina|pantalla)|(\\p{Nd}{1,2}|${PALABRAS_NUMERO})${S}+(?:p[aá]ginas?|pantallas?))` +
    `(?:${S}+(?:enteras?|completas?))?$`,
  "i",
);
const TECLA_PAGINA = rx(`^(?:p[aá]gina${S}+(abajo|arriba)|(avanza|retrocede)${S}+p[aá]gina)$`, "i");
const OTRA_PAGINA = rx(
  `^(?:otra${S}+(?:p[aá]gina|pantalla)|una${S}+(?:p[aá]gina|pantalla)${S}+m[aá]s|siguiente${S}+(?:p[aá]gina|pantalla))$|^(otra(?:${S}+m[aá]s)?)$`,
  "i",
);
const REPETIR = rx(
  `^(?:(otra${S}+vez|de${S}+nuevo|una${S}+vez${S}+m[aá]s|repite|rep[ií]telo|sigue|contin[uú]a|m[aá]s)` +
    `|((?:un${S}+)?(?:poco|poquito|pel[ií]n)${S}+m[aá]s|algo${S}+m[aá]s))$`,
  "i",
);

// ── Pestañas, zoom, clic ────────────────────────────────────────────────────────

const PESTANA = rx(
  `^(?:(?:ve|ir|cambia|pasa|vete)${S}+a${S}+)?(?:la${S}+)?(?:(siguiente|pr[oó]xima)${S}+pesta[nñ]a|pesta[nñ]a${S}+(siguiente|anterior)|(anterior)${S}+pesta[nñ]a)$`,
  "i",
);
const ACERCA = rx(`^(?:acerca|acercar|ac[eé]rcate|ampl[ií]a|ampliar|aumenta${S}+(?:el${S}+)?zoom|m[aá]s${S}+zoom|haz${S}+zoom)$`, "i");
const ALEJA = rx(`^(?:aleja|alejar|al[eé]jate|reduce${S}+(?:el${S}+)?zoom|disminuye${S}+(?:el${S}+)?zoom|menos${S}+zoom|quita${S}+zoom)$`, "i");
const CLIC = rx(
  `^(?:haz${S}+|dale${S}+|da${S}+)?(?:(doble)${S}+)?(?:clic|click|clik)` +
    `(?:${S}+(derecho|con${S}+el${S}+bot[oó]n${S}+derecho))?(?:${S}+(?:aqu[ií]|ah[ií]|all[ií]|en${S}+esto))?$` +
    `|^(?:pincha|toca|pulsa|presiona)(?:${S}+(?:aqu[ií]|ah[ií]|all[ií]))?$`,
  "i",
);

// ── Teclas ──────────────────────────────────────────────────────────────────────

const PULSA = rx(`^(?:pulsa|pulsar|presiona|presionar|oprime|oprimir|aprieta|apretar)${S}+([^]+)$`, "i");
/** Nombres de tecla en español → nombre de la gramática. */
export const TECLAS_ES: Readonly<Record<string, string>> = {
  intro: "return", entrar: "return", retorno: "return", entra: "return",
  espacio: "space", tabulador: "tab",
  borrar: "delete", retroceso: "delete", suprimir: "forwarddelete", supr: "forwarddelete",
  arriba: "up", abajo: "down", izquierda: "left", derecha: "right",
  inicio: "home", fin: "end", "repág": "pageup", repag: "pageup", "avpág": "pagedown", avpag: "pagedown",
  "mayúsculas": "shift", "mayúscula": "shift", mayusculas: "shift", mayuscula: "shift", "mayús": "shift", mayus: "shift",
  comando: "cmd", "opción": "option", opcion: "option", escape: "escape",
};

function teclasDeFrase(texto: string, op: OpcionesReflejo): string[] | null {
  let t = quitarEspacios(texto).toLowerCase();
  t = t.replace(rx(`^(?:la|las|el)${S}+`), "").replace(rx(`^teclas?${S}+`), "").replace(rx(`${S}+teclas?$`), "");
  t = t.replace(rx(`barra${S}+espaciadora`, "g"), "espacio").replace(rx(`(?:^|${S})flechas?${S}+`, "g"), " ");
  const palabras = dividirEspacios(t.split("+").join(" ")).filter((p) => p !== "más" && p !== "mas" && p !== "y");
  if (palabras.length === 0 || palabras.length > 5) return null;
  const nombres = palabras.map((p) => TECLAS_ES[p] ?? p);
  return parsearCombo(nombres.join("+"), { plataforma: op.plataforma });
}

// ── Escribir y abrir ────────────────────────────────────────────────────────────

const ESCRIBE = rx(`^(?:escribe|escribir|teclea|teclear|dicta)${S}+([^]+)$`, "i");
const ABRE = rx(`^(?:abre|abrir|abra|inicia|iniciar|lanza|lanzar|arranca|arrancar)${S}+([^]+)$`, "i");
const NO_SE_ABRE = new Set(["pestaña", "pestana", "ventana", "eso", "esto", "esa", "ese", "una nueva pestaña", "nueva pestaña", "pestaña nueva"]);

function nombreParaAbrir(resto: string): string | null {
  let nombre = quitarEspacios(resto.replace(rx(`^(?:el|la|los|las|mi|mis)${S}+`, "i"), ""));
  nombre = quitarEspacios(nombre.replace(rx(`^(?:app|aplicaci[oó]n|programa|carpeta)${S}+(?:de${S}+)?`, "i"), ""));
  nombre = quitarEspacios(nombre.replace(rx(`${S}(?:app|aplicaci[oó]n|carpeta)$`, "i"), ""));
  if (
    !nombre ||
    largo(nombre) > MAX_CARACTERES_ABRIR ||
    dividirEspacios(nombre).length > 4 ||
    !NOMBRE_ABRIR.test(nombre) ||
    ARTICULO.test(nombre) ||
    PARECE_TAREA.test(nombre) ||
    NO_SE_ABRE.has(nombre.toLowerCase())
  ) {
    return null;
  }
  return nombre;
}

/**
 * La orden instantánea de una frase en español, o `null`. `s` es la petición limpia (sin cortesía
 * ni puntuación final) y `bajo`, la misma en minúsculas. Lo llama `reconocerFrase` cuando la frase
 * no encaja en la gramática inglesa de Freefall.
 */
export function reconocerEspanol(s: string, bajo: string, op: OpcionesReflejo = {}): Intencion | null {
  const frase = bajo.normalize("NFC");

  let m = ESCRIBE.exec(s);
  if (m) {
    const resto = quitarEspacios(m[1]);
    const q = entreComillas(resto);
    let cuerpo: string;
    if (q !== null) cuerpo = q;
    else {
      // Sin comillas solo es texto literal si no parece una tarea («escribe una respuesta a Ana» va al modelo).
      cuerpo = resto;
      if (ARTICULO.test(cuerpo) || PARECE_TAREA.test(cuerpo)) return null;
    }
    if (!cuerpo || largo(cuerpo) > MAX_TEXTO || cuerpo.includes("\n") || !esImprimible(cuerpo)) return null;
    return { tipo: "type", texto: cuerpo };
  }

  m = ABRE.exec(s);
  if (m) {
    const nombre = nombreParaAbrir(m[1]);
    return nombre === null ? null : { tipo: "open", texto: nombre };
  }

  m = SCROLL.exec(frase);
  if (m) {
    const signo = ES_ABAJO.test(m[1]) ? 1 : -1;
    let muescas = MUESCAS_POR_DEFECTO;
    if (m[2]) {
      muescas = NUMEROS[m[2].toLowerCase()] ?? Number(digitosAscii(m[2]));
      if (!(muescas >= 1 && muescas <= MAX_MUESCAS)) return null;
    } else if (m[3]) {
      const palabra = m[3].toLowerCase();
      muescas = /mucho|bastante/.test(palabra) ? 8 : /^m[aá]s$/.test(palabra) ? MUESCAS_POR_DEFECTO : 1;
    }
    return scrollDe(signo * muescas * PX_MUESCA);
  }

  m = SCROLL_PAGINA.exec(frase);
  if (m) {
    const signo = ES_ABAJO.test(m[1]) ? 1 : -1;
    if (m[2]) return scrollDe(0, signo * 0.5);
    const n = NUMEROS[m[3].toLowerCase()] ?? Number(digitosAscii(m[3]));
    if (!(n >= 1 && n <= MAX_PAGINAS)) return null;
    return scrollDe(0, signo * n);
  }

  m = TECLA_PAGINA.exec(frase);
  if (m) return scrollDe(0, m[1] === "abajo" || m[2] === "avanza" ? 1 : -1);

  m = OTRA_PAGINA.exec(frase);
  if (m) {
    const rep = repeticion(op, 1);
    if (rep) return rep;
    if (m[1]) return null; // «otra» sola no dice nada sin un scroll justo antes
    return scrollDe(0, 1);
  }

  m = PESTANA.exec(frase);
  if (m) {
    const siguiente = !!m[1] || m[2] === "siguiente";
    return { tipo: "press", teclas: siguiente ? ["control", "tab"] : ["control", "shift", "tab"] };
  }

  if (ACERCA.test(frase)) return { tipo: "press", teclas: teclasZoom(true, op.plataforma) };
  if (ALEJA.test(frase)) return { tipo: "press", teclas: teclasZoom(false, op.plataforma) };

  m = CLIC.exec(frase);
  if (m) {
    if (m[1]) return { tipo: "click", boton: "left", cuenta: 2 };
    if (m[2]) return { tipo: "click", boton: "right", cuenta: 1 };
    return { tipo: "click", boton: "left", cuenta: 1 };
  }

  m = PULSA.exec(s);
  if (m) {
    const teclas = teclasDeFrase(m[1], op);
    return teclas === null ? null : { tipo: "press", teclas };
  }

  m = REPETIR.exec(frase);
  if (m) return repeticion(op, m[2] ? 0.5 : 1);

  return null;
}
