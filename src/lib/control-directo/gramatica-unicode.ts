/**
 * Texto «a la manera de Python» para la gramática de control directo.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 *
 * La gramática original está escrita en Python, donde `\s`, `\d`, `\w`, `\b`, `strip()`,
 * `split()` e `isprintable()` siguen Unicode. JavaScript no hace lo mismo (`\s` incluye U+FEFF
 * y no U+001C..U+001F ni U+0085; `\d` y `\b` son solo ASCII; `trim()` quita U+FEFF). Estas
 * piezas reproducen el comportamiento de Python para que una línea se lea igual en los dos
 * cerebros (los vectores de paridad de Freefall lo comprueban). Puro, sin `node:*`.
 */

/** Caracteres que Python considera espacio (`str.isspace`, `\s` de `re`). */
export const ESP = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
/** `\s` de Python como clase de expresión regular. */
export const S = `[${ESP}]`;
/** `\S` de Python. */
export const NS = `[^${ESP}]`;
/** `\d` de Python (dígitos decimales Unicode, categoría Nd). */
export const D = "\\p{Nd}";
/** `\w` de Python: letras, números y guion bajo. */
export const W = "[\\p{L}\\p{N}_]";
/** `\b` de Python (frontera de palabra Unicode). */
export const B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;

/** Compila una expresión con la bandera `u` (y las que se pidan). */
export function rx(fuente: string, banderas = ""): RegExp {
  return new RegExp(fuente, `u${banderas}`);
}

const ES_ESPACIO = rx(`^${S}$`);
const NO_IMPRIMIBLE = rx("[\\p{Cc}\\p{Cf}\\p{Cs}\\p{Co}\\p{Cn}\\p{Zl}\\p{Zp}\\p{Zs}]");
const ES_DIGITO = rx(`^${D}$`);

/** `c.isspace()` para un carácter. */
export function esEspacio(c: string): boolean {
  return ES_ESPACIO.test(c);
}

/** `str.strip()` de Python (sin argumentos). */
export function quitarEspacios(s: string): string {
  return quitarEspaciosDerecha(quitarEspaciosIzquierda(s));
}

/** `str.lstrip()` de Python. */
export function quitarEspaciosIzquierda(s: string): string {
  let i = 0;
  while (i < s.length && esEspacio(s[i])) i++;
  return s.slice(i);
}

/** `str.rstrip()` de Python. */
export function quitarEspaciosDerecha(s: string): string {
  let f = s.length;
  while (f > 0 && esEspacio(s[f - 1])) f--;
  return s.slice(0, f);
}

/** `str.strip(chars)` / `lstrip(chars)` / `rstrip(chars)` con un juego de caracteres. */
export function quitarCaracteres(s: string, juego: string, lado: "ambos" | "izq" | "der" = "ambos"): string {
  const cps = Array.from(s);
  let i = 0;
  let f = cps.length;
  if (lado !== "der") while (i < f && juego.includes(cps[i])) i++;
  if (lado !== "izq") while (f > i && juego.includes(cps[f - 1])) f--;
  return cps.slice(i, f).join("");
}

/** `str.split()` de Python (sin argumentos): trozos separados por espacio Unicode. */
export function dividirEspacios(s: string): string[] {
  return s.split(rx(`${S}+`)).filter((t) => t.length > 0);
}

/** `" ".join(s.split())`: colapsa todo espacio en uno solo. */
export function colapsarEspacios(s: string): string {
  return dividirEspacios(s).join(" ");
}

/** `str.isprintable()` de Python. */
export function esImprimible(s: string): boolean {
  for (const c of s) {
    if (c !== " " && NO_IMPRIMIBLE.test(c)) return false;
  }
  return true;
}

/** Longitud en puntos de código (`len()` de Python). */
export function largo(s: string): number {
  let n = 0;
  for (const _ of s) n++;
  return n;
}

/** `s[:n]` de Python, por puntos de código. */
export function recortar(s: string, n: number): string {
  return Array.from(s).slice(0, n).join("");
}

const VALOR_DIGITO = new Map<string, number>();

/** Valor de un dígito Unicode (Nd), como `int()` de Python. */
function valorDigito(c: string): number {
  const visto = VALOR_DIGITO.get(c);
  if (visto !== undefined) return visto;
  const cp = c.codePointAt(0) ?? 0;
  // Los dígitos Nd vienen en bloques completos de 0 a 9; un tramo de bloques seguidos
  // (los matemáticos, por ejemplo) empieza siempre en un cero.
  let inicio = cp;
  while (inicio > 0 && ES_DIGITO.test(String.fromCodePoint(inicio - 1))) inicio--;
  const valor = (cp - inicio) % 10;
  VALOR_DIGITO.set(c, valor);
  return valor;
}

/** Pasa dígitos Unicode a ASCII («٣» → «3»), como hace `float()`/`int()` de Python. */
export function digitosAscii(s: string): string {
  let fuera = "";
  for (const c of s) fuera += c >= "0" && c <= "9" ? c : ES_DIGITO.test(c) ? String(valorDigito(c)) : c;
  return fuera;
}

/** `str.isdecimal()` de Python. */
export function esDecimal(s: string): boolean {
  if (!s) return false;
  for (const c of s) if (!ES_DIGITO.test(c)) return false;
  return true;
}

/** `round()` de Python para un número: redondeo al par más cercano en los empates. */
export function redondearPar(x: number): number {
  const piso = Math.floor(x);
  const resto = x - piso;
  let r: number;
  if (resto > 0.5) r = piso + 1;
  else if (resto < 0.5) r = piso;
  else r = piso % 2 === 0 ? piso : piso + 1;
  return r + 0; // nunca -0
}

/** Primera letra mayúscula (`palabra[0].isupper()` para una palabra ASCII). */
export function empiezaMayuscula(palabra: string): boolean {
  const c = palabra.charAt(0);
  return c !== c.toLowerCase() && c === c.toUpperCase();
}

// ── Comillas de la gramática ─────────────────────────────────────────────────

/** Entre comillas dobles, con los escapes que lee `desentrecomillar` (y el parser de Swift y Rust). */
export function entrecomillar(texto: string): string {
  const s = texto.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\t/g, "\\t");
  return `"${s}"`;
}

const ESCAPES: Readonly<Record<string, string>> = { n: "\n", t: "\t", '"': '"', "'": "'", "\\": "\\" };

/** Quita comillas iguales de los extremos y resuelve los escapes; si no hay comillas, devuelve el texto limpio (`_unquote`). */
export function desentrecomillar(texto: string): string {
  let s = quitarEspacios(texto);
  if (s.length >= 2 && s[0] === s[s.length - 1] && (s[0] === '"' || s[0] === "'")) {
    s = s.slice(1, -1);
    let fuera = "";
    let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === "\\" && i + 1 < s.length) {
        const sig = s[i + 1];
        fuera += Object.prototype.hasOwnProperty.call(ESCAPES, sig) ? ESCAPES[sig] : "\\" + sig;
        i += 2;
        continue;
      }
      fuera += c;
      i += 1;
    }
    return fuera;
  }
  return s;
}

/** `true` cuando el texto abre unas comillas que nunca cierra (una línea cortada). */
export function comillasSinCerrar(texto: string): boolean {
  const s = quitarEspacios(texto);
  if (!s || (s[0] !== '"' && s[0] !== "'")) return false;
  let i = 1;
  while (i < s.length) {
    if (s[i] === "\\") {
      i += 2;
      continue;
    }
    if (s[i] === s[0]) return false;
    i += 1;
  }
  return true;
}

/** `true` si el texto va entre dos comillas iguales (al menos dos caracteres). */
export function vaEntreComillas(t: string): boolean {
  return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0];
}
