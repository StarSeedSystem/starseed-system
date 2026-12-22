/**
 * Redactor común de secretos: una sola regla para todo lo que el control directo enseña o guarda
 * (registro, errores de proveedores, informe de diagnóstico). Cambia cada secreto por «[oculto]» y
 * deja lo demás (códigos, tipos de error, mensajes) para que el texto siga sirviendo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `redact.py`.
 * Diferencia: no lee variables de entorno; quien conoce un valor secreto lo pasa en `conocidos`.
 * Puro: sin DOM, red ni efectos al importar.
 */

import { pareceSecreto } from "../portapapeles/historial-portapapeles";
import { pareceClave } from "./campo-seguro";

export const MARCA_OCULTO = "[oculto]";
/** Solo se mira (y se devuelve) este principio del texto: un error enorme no puede costar segundos. */
export const MAX_REDACTAR = 64 * 1024;
/** Un valor conocido más corto no es una clave y taparía palabras corrientes. */
const MIN_CONOCIDO = 8;

const ESQUEMAS = "(?:Token|ApiKey|API-Key|OAuth|Digest|Negotiate|Hawk|Mutual|HOBA|MAC|HMAC|AWS4-HMAC-SHA256|SCRAM-SHA-[0-9]+)";
const VALOR = `[^\\s"',;&}]{6,}`;

/** Cada patrón conserva su grupo 1 (la etiqueta) y tapa el resto. El orden importa. */
const PATRONES: readonly RegExp[] = [
  /\b((?:Bearer|Basic)\s+)[A-Za-z0-9._~+/=-]{6,}/gi,
  // Esquema conocido: se conserva su nombre y se tapa el token que lo sigue.
  new RegExp(`(authorization"?\\s*[:=]\\s*"?${ESQUEMAS}\\s+)${VALOR}`, "gi"),
  // Esquema desconocido: no se distingue del token, así que se tapa la línea entera.
  new RegExp(`(authorization"?\\s*[:=]\\s*"?)(?!\\s*(?:Bearer|Basic|${ESQUEMAS})\\b)[^\\r\\n"']+`, "gi"),
  // Parámetros de una URL, también la firma de una URL firmada.
  /([?&;#](?:key|api[_-]?key|(?:access|refresh|id)[_-]?token|token|secret|client[_-]?secret|password|sig|signature|x-(?:amz|goog)-(?:signature|security-token|credential))=)[^&\s"'<>]+/gi,
  new RegExp(`((?:x-goog-api-key|x-api-key|api[_-]?key|(?:access|refresh)[_-]?token)"?\\s*[:=]\\s*"?)(?!(?:Bearer|Basic|${ESQUEMAS})\\b)${VALOR}`, "gi"),
  new RegExp(`(\\b(?:signature|accountkey|sharedaccesskey|sharedaccesssignature)"?\\s*=\\s*"?)${VALOR}`, "gi"),
  // `password=…` o `"password": "…"`; con dos puntos sin comillas sería una frase («contraseña: incorrecta»).
  new RegExp(`((?<![\\p{L}\\p{N}])(?:password|passwd|contraseña|clave|token|secret)(?:"?\\s*=\\s*"?|"\\s*:\\s*"))${VALOR}`, "giu"),
  // Claves con prefijo conocido, estén donde estén.
  /()\b(?:(?:sk|pk|rk)[-_]|gh[opsu]_|github_pat_|glpat-|xox[abposr]-|gsk_|nvapi-|hf_|vck_)[A-Za-z0-9_-]{8,}/g,
  /()\b(?:AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{30,})/g,
  /()(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}/g,
  /()-----BEGIN [A-Z ]*PRIVATE KEY-----[^-]*(?:-----END [A-Z ]*PRIVATE KEY-----)?/g,
];

/** `usuario:contraseña@` de una URL; la contraseña puede llevar «/» o «@»: hasta la última «@». */
function taparCredencialesUrl(palabra: string): string {
  const inicio = palabra.indexOf("://");
  const arroba = palabra.lastIndexOf("@");
  if (inicio < 0 || arroba < inicio + 3) return palabra;
  return palabra.slice(0, inicio + 3) + MARCA_OCULTO + palabra.slice(arroba);
}

/** ¿Parece la parte aleatoria de una clave? Larga, con letras y cifras y muchos caracteres distintos. */
function pareceAleatorio(trozo: string): boolean {
  const cifras = trozo.replace(/[^0-9]/g, "").length;
  return trozo.length >= 16 && cifras >= 2 && trozo.length - cifras >= 2 && new Set(trozo).size >= 10;
}

/** ¿Es un secreto en base64 con «/»? El tipo de carácter cambia a menudo; en una ruta de palabras, no. */
function pareceBase64(palabra: string): boolean {
  const junto = palabra.replace(/[^A-Za-z0-9]/g, "");
  if (junto.length < 20 || !pareceAleatorio(junto)) return false;
  const tipos = junto.replace(/[0-9]/g, "#").replace(/[A-Z]/g, "+").replace(/[a-z]/g, "-");
  let cambios = 0;
  for (let i = 1; i < tipos.length; i++) if (tipos[i] !== tipos[i - 1]) cambios++;
  return cambios >= 0.3 * junto.length;
}

const taparTrozos = (texto: string) =>
  texto.replace(/[A-Za-z0-9]{16,}/g, (t) => (t.length >= 32 || pareceAleatorio(t) ? MARCA_OCULTO : t));

/** Una URL entera, o una palabra sin comillas, paréntesis ni separadores. */
const PALABRA = /[a-z][a-z0-9+.-]{0,20}:\/\/[^\s"'`<>]+|[^\s"'`,;:()<>{}[\]|]{12,}/gi;

function taparPalabra(palabra: string): string {
  if (palabra.includes("://")) return taparTrozos(palabra);
  // «modelo=valor»: se juzga el valor y se conserva la etiqueta. El punto final no es de la clave.
  const etiqueta = /^[A-Za-z_.-]{1,24}=(?=[^=])/.exec(palabra)?.[0] ?? "";
  let fin = palabra.length;
  while (fin > etiqueta.length && ".!?…".includes(palabra[fin - 1])) fin--;
  const valor = palabra.slice(etiqueta.length, fin);
  const ruta = /[/\\]/.test(valor); // una ruta no es un secreto por ser larga
  const secreto = ruta ? pareceBase64(valor) : pareceClave(valor) || pareceSecreto(valor) || /\*{4}/.test(valor) && /[A-Za-z0-9]/.test(valor);
  return etiqueta + (secreto ? MARCA_OCULTO : taparTrozos(valor)) + palabra.slice(fin);
}

/** El principio que se mira, sin dejar una palabra (quizá una clave) partida en el corte. */
function recortar(texto: string): string {
  if (texto.length <= MAX_REDACTAR) return texto;
  const corte = texto.slice(0, MAX_REDACTAR);
  const hueco = Math.max(corte.lastIndexOf(" "), corte.lastIndexOf("\n"));
  return hueco > MAX_REDACTAR - 4096 ? corte.slice(0, hueco) : corte;
}

function pasada(texto: string): string {
  let t = texto.includes("://") ? texto.replace(/\S+/g, taparCredencialesUrl) : texto;
  for (const patron of PATRONES) t = t.replace(patron, `$1${MARCA_OCULTO}`);
  return t.replace(PALABRA, taparPalabra);
}

/**
 * `texto` con los secretos cambiados por «[oculto]». `conocidos`: valores secretos que quien llama
 * ya conoce (la clave configurada, la contraseña del proxy) y que pueden no tener forma de clave.
 */
export function redactar(texto: string, conocidos: readonly string[] = []): string {
  if (!texto) return texto;
  let t = recortar(texto);
  // Los más largos primero: tapar antes un prefijo dejaría a la vista la cola del largo.
  const valores = conocidos.filter((v) => v.length >= MIN_CONOCIDO).sort((a, b) => b.length - a.length);
  for (const v of valores) t = t.split(v).join(MARCA_OCULTO);
  // Al tapar un trozo, lo que queda pegado a él puede ser el resto de la clave: se repite hasta que
  // nada cambia (casi siempre a la segunda), y por eso redactar dos veces da lo mismo que una.
  for (let i = 0, antes = ""; i < 6 && antes !== t; i++) {
    antes = t;
    t = pasada(t);
  }
  return recortar(t);
}
