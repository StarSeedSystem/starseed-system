/**
 * Expresiones regulares «a la manera de Python» para la compuerta de seguridad.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `safety/gate.py`.
 *
 * Las reglas de denegación de Freefall están escritas para el motor `re` de Python 3.11+: usan
 * cuantificadores posesivos (`*+`, `++`), grupos atómicos (`(?>…)`), el modo detallado (`re.X`) y
 * clases Unicode (`\w`, `\s`, `\b`, `\d`). JavaScript no tiene posesivos ni atómicos, y sus clases
 * son ASCII. Este traductor convierte la fuente de Python en una expresión de JavaScript equivalente:
 *
 * - `X*+`, `X++`, `X?+`, `X{n,m}+` y `(?>X)` pasan a `(?=(?<aN>X…))\k<aN>`: la anticipación busca
 *   una vez y la referencia consume lo encontrado sin poder devolverlo, que es lo que hace un grupo
 *   atómico. Así las reglas siguen siendo lineales con textos hostiles (la prueba de retroceso lo mide).
 * - `\w`, `\W`, `\s`, `\S`, `\d`, `\D`, `\b`, `\B`, `\A`, `\Z`, `.`, `^` y `$` se leen como en Python.
 * - En modo detallado se quitan los espacios y los comentarios fuera de las clases.
 * - Los grupos de captura pasan a tener nombre (`g1`, `g2`…, en el orden de Python) y `\1` pasa a
 *   `\k<g1>`: los grupos atómicos añadidos no cambian así a qué grupo se refiere el código.
 * - Los escapes que Python admite y la bandera `u` no (`\-`, `\"`, `\'` fuera de clase) se reescriben.
 *
 * Puro, sin `node:*`. Si una fuente no se puede traducir, lanza al cargar el módulo (lo detectan las
 * pruebas), nunca al comprobar un texto.
 */

import { ESP } from "./gramatica-unicode";

// `\w` de Python. U+0345 (iota suscrita, una marca) se pliega a «ι» con la bandera `i` de JavaScript
// y entonces contaría como letra; en Python nunca es `\w`, así que se excluye a mano.
const W = "(?:(?!\\u0345)[\\p{L}\\p{N}_])";
const NO_W = "(?:\\u0345|[^\\p{L}\\p{N}_])";
const FRONTERA = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;
const NO_FRONTERA = `(?:(?<=${W})(?=${W})|(?<!${W})(?!${W}))`;
const SINTAXIS = new Set(Array.from("^$\\.*+?()[]{}|/"));

let contadorAtomos = 0;

export interface OpcionesPy {
  /** `re.I`. */
  i?: boolean;
  /** `re.M`: `^` y `$` también en cada salto de línea `\n`. */
  m?: boolean;
  /** `re.X`: modo detallado. */
  x?: boolean;
  /** `re.S`: el punto también casa el salto de línea. */
  s?: boolean;
}

function atomico(cuerpo: string): string {
  const nombre = `at${++contadorAtomos}`;
  return `(?=(?<${nombre}>${cuerpo}))\\k<${nombre}>`;
}

function esDigito(c: string | undefined): boolean {
  return c !== undefined && c >= "0" && c <= "9";
}

/** Lee un cuantificador `{n}`, `{n,}`, `{,m}` o `{n,m}` en `src[i]`; devuelve su fin o -1. */
function finLlaves(src: string, i: number): number {
  let j = i + 1;
  let digitos = 0;
  while (esDigito(src[j])) {
    j++;
    digitos++;
  }
  if (src[j] === ",") {
    j++;
    while (esDigito(src[j])) {
      j++;
      digitos++;
    }
  }
  return src[j] === "}" && digitos > 0 ? j + 1 : -1;
}

/** Traduce un escape fuera de una clase; devuelve [traducción, longitud leída]. */
function escapeFuera(src: string, i: number): [string, number] {
  const c = src[i + 1];
  switch (c) {
    case "w":
      return [W, 2];
    case "W":
      return [NO_W, 2];
    case "s":
      return [`[${ESP}]`, 2];
    case "S":
      return [`[^${ESP}]`, 2];
    case "d":
      return ["\\p{Nd}", 2];
    case "D":
      return ["\\P{Nd}", 2];
    case "b":
      return [FRONTERA, 2];
    case "B":
      return [NO_FRONTERA, 2];
    case "A":
      return ["(?<![\\s\\S])", 2];
    case "Z":
      return ["(?![\\s\\S])", 2];
    case "x":
      return [src.slice(i, i + 4), 4];
    case "u":
      return [src.slice(i, i + 6), 6];
    case "p":
    case "P":
    case "k": {
      const fin = src.indexOf(c === "k" ? ">" : "}", i);
      return [src.slice(i, fin + 1), fin + 1 - i];
    }
    case "n":
    case "r":
    case "t":
    case "f":
    case "v":
      return ["\\" + c, 2];
    case undefined:
      throw new Error("escape sin carácter al final de la expresión");
  }
  if (esDigito(c)) {
    // Referencia a un grupo de Python: los grupos de captura se traducen con nombre (`g1`, `g2`…).
    let j = i + 1;
    while (esDigito(src[j])) j++;
    return [`\\k<g${src.slice(i + 1, j)}>`, j - i];
  }
  if (/[A-Za-z]/.test(c)) throw new Error(`escape de Python no traducido: \\${c}`);
  return [SINTAXIS.has(c) ? "\\" + c : c, 2];
}

/** Traduce una clase `[…]` que empieza en `src[i]`; devuelve [traducción, fin]. */
function clase(src: string, i: number): [string, number] {
  let out = "[";
  let j = i + 1;
  let negada = false;
  let conW = false;
  if (src[j] === "^") {
    out += "^";
    negada = true;
    j++;
  }
  let primero = true;
  for (;;) {
    const c = src[j];
    if (c === undefined) throw new Error("clase sin cerrar");
    if (c === "]" && !primero) {
      const t = out + "]";
      if (!conW) return [t, j + 1];
      return [negada ? `(?:\\u0345|${t})` : `(?:(?!\\u0345)${t})`, j + 1];
    }
    primero = false;
    if (c === "\\") {
      const e = src[j + 1];
      if (e === "s") out += ESP;
      else if (e === "w") {
        out += "\\p{L}\\p{N}_";
        conW = true;
      }
      else if (e === "d") out += "\\p{Nd}";
      else if (e === "S" || e === "W" || e === "D") throw new Error(`\\${e} dentro de una clase no se traduce`);
      else if (e === "x") {
        out += src.slice(j, j + 4);
        j += 4;
        continue;
      } else if (e === "u") {
        out += src.slice(j, j + 6);
        j += 6;
        continue;
      } else if (e === "p" || e === "P") {
        const fin = src.indexOf("}", j);
        out += src.slice(j, fin + 1);
        j = fin + 1;
        continue;
      } else if (e === "-" || e === "]" || e === "\\" || e === "^" || e === "[" || /[nrtfv0]/.test(e)) out += "\\" + e;
      else if (SINTAXIS.has(e)) out += "\\" + e;
      else if (/[A-Za-z]/.test(e)) throw new Error(`escape de Python no traducido en clase: \\${e}`);
      else out += e;
      j += 2;
      continue;
    }
    // Con la bandera `u`, un `[` suelto dentro de la clase es un carácter; los demás también.
    out += c;
    j++;
  }
}

/** Traduce la fuente de una expresión de Python a la de JavaScript (con bandera `u`). */
export function traducirPy(src: string, op: OpcionesPy = {}): string {
  const out: string[] = [];
  // Inicio en `out` de cada grupo abierto y si es atómico.
  const grupos: { inicio: number; atomico: boolean }[] = [];
  let inicioAtomo = -1;
  let capturas = 0;
  let i = 0;
  const largoSalida = () => out.length;
  while (i < src.length) {
    const c = src[i];
    if (op.x) {
      if (c === " " || c === "\t" || c === "\n" || c === "\r" || c === "\f" || c === "\v") {
        i++;
        continue;
      }
      if (c === "#") {
        while (i < src.length && src[i] !== "\n") i++;
        continue;
      }
    }
    if (c === "\\") {
      const [t, n] = escapeFuera(src, i);
      inicioAtomo = largoSalida();
      out.push(t);
      i += n;
      continue;
    }
    if (c === "[") {
      const [t, fin] = clase(src, i);
      inicioAtomo = largoSalida();
      out.push(t);
      i = fin;
      continue;
    }
    if (c === "(") {
      let cabeza = "(";
      let n = 1;
      let esAtomico = false;
      if (src[i + 1] !== "?") {
        // Grupo de captura: con nombre, para que los grupos atómicos añadidos no cambien su número.
        cabeza = `(?<g${++capturas}>`;
      } else {
        const resto = src.slice(i + 2, i + 4);
        if (resto.startsWith(":") || resto.startsWith("=") || resto.startsWith("!")) {
          cabeza = "(?" + resto[0];
          n = 3;
        } else if (resto === "<=" || resto === "<!") {
          cabeza = "(?" + resto;
          n = 4;
        } else if (resto.startsWith(">")) {
          cabeza = "(?:";
          n = 3;
          esAtomico = true;
        } else if (src.slice(i + 2, i + 4) === "P<") {
          cabeza = "(?<";
          n = 4;
        } else {
          throw new Error(`grupo de Python no traducido: ${src.slice(i, i + 6)}`);
        }
      }
      grupos.push({ inicio: largoSalida(), atomico: esAtomico });
      out.push(cabeza);
      i += n;
      inicioAtomo = -1;
      continue;
    }
    if (c === ")") {
      const g = grupos.pop();
      if (!g) throw new Error("paréntesis de cierre sin abrir");
      out.push(")");
      if (g.atomico) {
        const cuerpo = out.splice(g.inicio).join("");
        out.push(atomico(cuerpo));
      }
      inicioAtomo = g.inicio;
      i++;
      continue;
    }
    if (c === "*" || c === "+" || c === "?" || (c === "{" && finLlaves(src, i) > 0)) {
      if (inicioAtomo < 0) throw new Error(`cuantificador sin átomo en ${i}`);
      let fin = c === "{" ? finLlaves(src, i) : i + 1;
      let cuantificador = src.slice(i, fin);
      if (src[fin] === "?") {
        cuantificador += "?";
        fin++;
      } else if (src[fin] === "+") {
        // Posesivo: el átomo y su cuantificador, atómicos.
        const cuerpo = out.splice(inicioAtomo).join("") + cuantificador;
        out.push(atomico(cuerpo));
        i = fin + 1;
        continue;
      }
      out.push(cuantificador);
      i = fin;
      continue;
    }
    if (c === "|") {
      out.push("|");
      inicioAtomo = -1;
      i++;
      continue;
    }
    if (c === "^") {
      out.push(op.m ? "(?:(?<![\\s\\S])|(?<=\\n))" : "(?<![\\s\\S])");
      inicioAtomo = -1;
      i++;
      continue;
    }
    if (c === "$") {
      out.push(op.m ? "(?=\\n|(?![\\s\\S]))" : "(?=\\n?(?![\\s\\S]))");
      inicioAtomo = -1;
      i++;
      continue;
    }
    inicioAtomo = largoSalida();
    if (c === ".") out.push(op.s ? "[\\s\\S]" : "[^\\n]");
    else if (c === "{" || c === "}" || c === "]") out.push("\\" + c);
    else if (c === "/") out.push("\\/");
    else out.push(c);
    i++;
  }
  if (grupos.length) throw new Error("grupo sin cerrar");
  return out.join("");
}

/** Compila una expresión de Python como `RegExp` de JavaScript (bandera `u`; `g` si se pide). */
export function py(src: string, op: OpcionesPy & { g?: boolean } = {}): RegExp {
  const banderas = "u" + (op.i ? "i" : "") + (op.g ? "g" : "");
  return new RegExp(traducirPy(src, op), banderas);
}

/** `re.sub` con una función: todas las coincidencias, sin solaparse. */
export function sustituir(re: RegExp, texto: string, f: (m: RegExpExecArray) => string): string {
  const global = re.flags.includes("g") ? re : new RegExp(re.source, re.flags + "g");
  global.lastIndex = 0;
  let out = "";
  let ultimo = 0;
  let m: RegExpExecArray | null;
  while ((m = global.exec(texto)) !== null) {
    out += texto.slice(ultimo, m.index) + f(m);
    ultimo = m.index + m[0].length;
    if (m[0].length === 0) {
      // Como Python: tras una coincidencia vacía se avanza un carácter (un punto de código).
      const cp = texto.codePointAt(global.lastIndex);
      global.lastIndex += cp !== undefined && cp > 0xffff ? 2 : 1;
      if (global.lastIndex > texto.length) break;
      out += texto.slice(ultimo, Math.min(global.lastIndex, texto.length));
      ultimo = Math.min(global.lastIndex, texto.length);
    }
  }
  return out + texto.slice(ultimo);
}

/** `re.search(...) is not None`, sin estado entre llamadas. */
export function busca(re: RegExp, texto: string): boolean {
  re.lastIndex = 0;
  return re.test(texto);
}
