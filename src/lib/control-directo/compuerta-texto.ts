/**
 * Reglas de texto de la compuerta de seguridad: lo que nunca se teclea y lo que se pregunta antes.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `safety/gate.py`.
 *
 * - Se deniega el texto de shell peligroso en cualquier terminal (de StarSeed, de esta neurona o de
 *   otra): `rm -rf`, `sudo`, `mkfs`, `dd if=`, la bomba de procesos, un script bajado de la red y
 *   pasado a un intérprete (`curl x | sh` y sus mil disfraces), `diskutil erase`, `csrutil disable`.
 * - En Windows además: borrar, formatear, apagar, matar procesos, `iex`, PowerShell con
 *   `-EncodedCommand` y apagar Defender. Cambiar Defender sin apagarlo pregunta.
 * - Teclear un comando que arranca otro agente pregunta; si además le quita las comprobaciones, se deniega.
 * - Un `$'…'` cuyos escapes deletrean una letra o un dígito (`$'\x73'udo`) pregunta.
 *
 * Cada regla lee el texto como lo leería el shell: comillas partidas (`ba''sh`), `$IFS`, barras
 * invertidas, continuaciones de línea, `$'…'` de bash (con y sin respetar el entrecomillado), y en
 * Windows `^` de cmd, comillas invertidas de PowerShell, variables `%x%` y nombres armados con `+`.
 * Leerlo de otra manera solo puede añadir denegaciones. Las fuentes de las expresiones son las de
 * Freefall (`compuerta-patrones.ts`); la prueba de paridad compara miles de textos con el original.
 * Puro, sin `node:*`, nunca lanza.
 */

import { PATRONES } from "./compuerta-patrones";
import { py, busca, sustituir } from "./compuerta-regex";
import { esEspacio } from "./gramatica-unicode";
import type { Plataforma } from "./gramatica-teclas";

const P = (k: keyof typeof PATRONES, g = false) => py(PATRONES[k].fuente, { ...PATRONES[k], g });

export const DENY_TEXT = P("DENY_TEXT");
export const WINDOWS_DENY_TEXT = P("WINDOWS_DENY_TEXT");
export const WINDOWS_ASK_TEXT = P("WINDOWS_ASK_TEXT");
export const WINDOWS_DENY_TEXT_ANYWHERE = P("WINDOWS_DENY_TEXT_ANYWHERE");
export const WINDOWS_DENY_COMMAND = P("WINDOWS_DENY_COMMAND");
export const WINDOWS_DENY_LAUNCH = P("WINDOWS_DENY_LAUNCH");
export const WIN_COMMAND_WORD = P("WIN_COMMAND_WORD");
export const WIN_SHELL_WORD = P("WIN_SHELL_WORD");
const WIN_SPLIT_VAR = P("WIN_SPLIT_VAR", true);
const PS_BUILT_CALL = P("PS_BUILT_CALL", true);
const PS_STRING = py(String.raw`(?:'([\w./-]*+)'|"([\w./-]*+)")`, { g: true });
const FREEFALL_AGENT = P("FREEFALL_AGENT", true);
const CHECKS_OFF = P("CHECKS_OFF");
const QUOTED = P("QUOTED", true);
const COMMAND_END = P("COMMAND_END", true);
const CONTINUATION = P("CONTINUATION", true);
const MARKS = P("MARKS", true);
const CARET = P("CARET", true);
const CMD_QUOTE_CARET = P("CMD_QUOTE_CARET", true);
const ANSI_C_V1 = P("ANSI_C_V1", true);
const ANSI_C_V1_ESCAPE = P("ANSI_C_V1_ESCAPE", true);
const COMILLAS_PALABRA = py(String.raw`(['"])([\w./-]*)\1`, { g: true });
const ANSI_C_KEEP = py(String.raw`^[\w./-]$`);

export const DEFENDER_REASON = "changes Microsoft Defender's protection";
export const ESCAPED_REASON = "types text spelled in escape codes";
export const DANGEROUS_REASON = "dangerous shell text";
export const AGENT_DENY_REASON = "starts another Freefall agent with its checks off";
export const AGENT_CONFIRM_REASON = "starts another Freefall agent";

/** Caracteres que se teclean como Return (`LINE_BREAKS`). */
export const SALTOS_LINEA: ReadonlySet<string> = new Set([
  "\n", "\r", "\x03", "\x0b", "\x0c", "\x1c", "\x1d", "\x1e", "\x85", "\u2028", "\u2029",
]);

export function tieneSaltoLinea(texto: string): boolean {
  for (const c of texto) if (SALTOS_LINEA.has(c)) return true;
  return false;
}

/** `re.sub(patrón, "\2", …)`-like: el grupo `g2` de las comillas alrededor de una palabra. */
function sinComillasPalabra(t: string): string {
  return sustituir(COMILLAS_PALABRA, t, (m) => m.groups?.g2 ?? "");
}

// ── Windows ────────────────────────────────────────────────────────────────────

function sinCaret(t: string): string {
  return sustituir(CARET, sustituir(CMD_QUOTE_CARET, t, (m) => m.groups?.g1 ?? ""), () => "");
}

/** El patrón sobre el texto y sin los `^` de cmd; y lo mismo sin marcas invisibles. */
function buscarWindows(re: RegExp, texto: string): boolean {
  const textos = busca(MARKS, texto) ? [texto, sustituir(MARKS, texto, () => "")] : [texto];
  for (const t of textos) {
    if (busca(re, t) || (t.includes("^") && busca(re, sinCaret(t)))) return true;
  }
  return false;
}

const PROSA = new Set(Array.from(".,!?'-:\\/"));
const NO_PROSA_ANTES_DE_START = new Set([
  "start", "saps", "start-process", "return", "throw", "exit", "call", "do", "else", "if", "then", "elif",
  "time", "exec", "nohup", "env", "command", "winpty",
]);
const ALNUM = /[\p{L}\p{N}]/u;
const DECIMAL = /\p{Nd}/u;
const PALABRAS = /[\p{L}\p{N}]+/gu;

function palabraProsaAntesDeStart(palabra: string): boolean {
  const conLetra = Array.from(palabra).some((c) => ALNUM.test(c) && !DECIMAL.test(c));
  return conLetra && !NO_PROSA_ANTES_DE_START.has(palabra.replace(/[.,!?:']+$/u, ""));
}

function separarPython(t: string): string[] {
  const out: string[] = [];
  let actual = "";
  for (const c of t) {
    if (esEspacio(c)) {
      if (actual) out.push(actual);
      actual = "";
    } else actual += c;
  }
  if (actual) out.push(actual);
  return out;
}

/** `start` dentro de una frase («Please start rm work»), donde la regla antigua denegaba (`prose_start`). */
export function inicioEnProsa(texto: string): boolean {
  const t = sustituir(MARKS, texto, () => "").replace(/ſ/g, "s").replace(/\u212a/g, "k");
  for (const c of t) if (!(esEspacio(c) || PROSA.has(c) || ALNUM.test(c))) return false;
  const bajo = t.toLowerCase();
  const enProsa: string[] = bajo.match(PALABRAS) ?? [];
  if (enProsa.includes("if")) return false;
  const palabras = separarPython(bajo);
  let hallado = false;
  for (let k = 0; k < palabras.length; k++) {
    const palabra = palabras[k];
    let i = palabra.indexOf("start");
    while (i >= 0) {
      const fin = i + 5;
      if ((i === 0 || !ALNUM.test(palabra[i - 1])) && (fin === palabra.length || !ALNUM.test(palabra[fin]))) {
        hallado = true;
        if (i > 0 || k === 0 || !palabraProsaAntesDeStart(palabras[k - 1])) return false;
      }
      i = palabra.indexOf("start", fin);
    }
  }
  return hallado;
}

/** Cambios de Defender que bajan la protección sin apagarla: preguntan (`windows_asks`). */
export function windowsPregunta(texto: string): boolean {
  return buscarWindows(WINDOWS_ASK_TEXT, texto);
}

function nombreArmado(m: RegExpExecArray): string {
  let out = "& ";
  PS_STRING.lastIndex = 0;
  for (const s of (m.groups?.g1 ?? "").matchAll(PS_STRING)) out += s.groups?.g1 ?? s.groups?.g2 ?? "";
  return out;
}

/** Deshace los escapes de cmd y PowerShell para la regla de Windows (`normalize_windows_for_deny`). */
export function normalizarWindows(texto: string, expandir = false): string {
  let out = texto.replace(/\^\r?\n/g, "").replace(/`\r?\n/g, " ");
  if (expandir) out = sustituir(PS_BUILT_CALL, out, nombreArmado);
  out = sinComillasPalabra(out);
  out = sustituir(CMD_QUOTE_CARET, out, (m) => m.groups?.g1 ?? "");
  out = out.replace(/(?<!["'/])\^(?=[A-Za-z0-9_.-])|`(?=[A-Za-z0-9_.-])/g, "");
  return expandir ? sustituir(WIN_SPLIT_VAR, out, () => "") : out;
}

/** Las lecturas que leen los patrones de Windows: tal cual, normalizada y expandida (`windows_deny_texts`). */
export function textosWindows(texto: string): string[] {
  return [...new Set([texto, normalizarWindows(texto), normalizarWindows(texto, true)])];
}

function lecturaCaret(texto: string): string {
  let out = texto.replace(/[\^`]\r?\n/g, " ");
  out = sinComillasPalabra(out);
  out = sinCaret(out);
  return out.replace(/`(?=[A-Za-z0-9_.-])/g, "");
}

/** ¿Es un comando de Windows que borra, formatea, apaga o ejecuta código oculto? (`windows_deny`) */
export function windowsDeniega(texto: string): boolean {
  if (buscarWindows(WINDOWS_DENY_TEXT, texto) || (buscarWindows(WINDOWS_DENY_TEXT_ANYWHERE, texto) && !inicioEnProsa(texto))) {
    return true;
  }
  if (/[\^`'"]/.test(texto)) {
    const caret = lecturaCaret(texto);
    if (caret !== texto && caret !== sinCaret(texto) && busca(WINDOWS_DENY_TEXT, caret)) return true;
  }
  return textosWindows(texto).some(
    (t) =>
      busca(WIN_COMMAND_WORD, t) &&
      (busca(WINDOWS_DENY_COMMAND, t) || (busca(WIN_SHELL_WORD, t) && busca(WINDOWS_DENY_LAUNCH, t))),
  );
}

// ── Otro agente tecleado en una terminal ────────────────────────────────────────

const ANTES_COMANDO = new Set([" ", "\t", "'", '"', "(", "`"]);

/** ¿Empieza un comando nuevo en `texto[inicio]`? (`at_command_position`) */
export function enPosicionDeComando(texto: string, inicio: number): boolean {
  let j = inicio;
  while (j > 0 && (ANTES_COMANDO.has(texto[j - 1]) || esEspacio(texto[j - 1]))) j--;
  if (j === 0 || ";&|".includes(texto[j - 1]) || SALTOS_LINEA.has(texto[j - 1])) return true;
  if (texto[j - 1] === "$" && texto[j] === "(") return true;
  for (let k = j; k < inicio; k++) if (SALTOS_LINEA.has(texto[k])) return true;
  return false;
}

function buscarDesde(re: RegExp, texto: string, desde: number): RegExpExecArray | null {
  re.lastIndex = desde;
  return re.exec(texto);
}

/** «deny» si el texto arranca otro agente sin comprobaciones, «confirm» si arranca uno, o `null`. */
export function arrancaAgente(texto: string): "deny" | "confirm" | null {
  let hallado: "confirm" | null = null;
  const textos = [...new Set([texto, normalizarParaDenegar(texto)].map((v) => sustituir(CONTINUATION, v, () => "")))];
  for (const t of textos) {
    const tapado = sustituir(QUOTED, t, (q) => q[0].replace(/[;&|`)]/g, " "));
    FREEFALL_AGENT.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = FREEFALL_AGENT.exec(t)) !== null) {
      const finM = m.index + m[0].length;
      const fin = buscarDesde(COMMAND_END, tapado, finM);
      const args = t.slice(finM, fin ? fin.index : t.length);
      if (enPosicionDeComando(t, m.index) && busca(CHECKS_OFF, args)) return "deny";
      hallado = "confirm";
      if (m[0].length === 0) FREEFALL_AGENT.lastIndex++;
    }
  }
  return hallado;
}

// ── $'…' de bash ───────────────────────────────────────────────────────────────

const ANSI_C_SIMPLE: Readonly<Record<string, number>> = {
  a: 7, b: 8, e: 27, E: 27, f: 12, n: 10, r: 13, t: 9, v: 11, "\\": 92, "'": 39, '"': 34, "?": 63,
};
const HEX = new Set(Array.from("0123456789abcdefABCDEF"));
const OCTAL = new Set(Array.from("01234567"));
const ANSI_C_DIGITOS: Readonly<Record<string, number>> = { x: 2, u: 4, U: 8 };

function digitos(t: readonly string[], i: number, permitidos: ReadonlySet<string>, max: number): number {
  let j = i;
  while (j < t.length && j - i < max && permitidos.has(t[j])) j++;
  return j;
}

function primerByteUtf8(c: string): number {
  const cp = c.codePointAt(0) ?? 0;
  if (cp < 0x80) return c.toUpperCase().charCodeAt(0);
  if (cp < 0x800) return 0xc0 | (cp >> 6);
  if (cp < 0x10000) return 0xe0 | (cp >> 12);
  return 0xf0 | (cp >> 18);
}

/** El escape en `cuerpo[i]` (una barra) de un `$'…'`: su punto de código, o el texto que bash deja. */
function escapeAnsiC(cuerpo: readonly string[], i: number): [number | string, number] {
  const c = i + 1 < cuerpo.length ? cuerpo[i + 1] : "";
  if (c in ANSI_C_SIMPLE) return [ANSI_C_SIMPLE[c], i + 2];
  if (c in ANSI_C_DIGITOS) {
    const j = digitos(cuerpo, i + 2, HEX, ANSI_C_DIGITOS[c]);
    return j > i + 2 ? [parseInt(cuerpo.slice(i + 2, j).join(""), 16), j] : ["\\" + c, i + 2];
  }
  if (OCTAL.has(c)) {
    const j = digitos(cuerpo, i + 1, OCTAL, 3);
    return [parseInt(cuerpo.slice(i + 1, j).join(""), 8) & 0xff, j];
  }
  if (c === "c" && i + 2 < cuerpo.length) {
    const x = cuerpo[i + 2];
    let j = i + 3;
    if (x === "\\" && cuerpo[j] === "\\") j++;
    return [primerByteUtf8(x) & 0x1f, j];
  }
  if (!c) return ["\\", i + 1];
  return ["\\" + c, i + 2];
}

function caracterAnsiC(code: number): string {
  if (code === 0) return "\0";
  if (code >= 0x80000000) return "";
  if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "_";
  const ch = String.fromCodePoint(code);
  return busca(ANSI_C_KEEP, ch) ? ch : "_";
}

function cuerpoAnsiC(cuerpo: readonly string[], cortar: boolean): string {
  let out = "";
  let i = 0;
  while (i < cuerpo.length) {
    let pieza: string;
    if (cuerpo[i] === "\\") {
      const [valor, j] = escapeAnsiC(cuerpo, i);
      i = j;
      pieza = typeof valor === "string" ? valor : caracterAnsiC(valor);
    } else {
      pieza = cuerpo[i];
      i++;
    }
    if (pieza === "\0") {
      if (cortar) break;
      pieza = "_";
    }
    out += pieza;
  }
  return out;
}

const INICIO_PALABRA = new Set([" ", "\t", "\n", ";", "&", "|", "(", ")", "<", ">"]);
const SEP_COMANDO = new Set([";", "&", "|", "(", ")", "\n"]);
const PALABRAS_INICIO = new Set(["if", "then", "else", "elif", "while", "until", "do", "time", "-p", "!", "{", "coproc"]);
const PALABRAS_FIN = new Set(["fi", "done", "}", "]]"]);

function palabraHeredoc(t: readonly string[], i: number, limite: number): [string, boolean, boolean, number] {
  const quitar = i < limite && t[i] === "-";
  if (quitar) i++;
  while (i < limite && (t[i] === " " || t[i] === "\t")) i++;
  let j = i;
  while (j < limite && !esEspacio(t[j]) && !";&|()<>".includes(t[j])) j++;
  const palabra = t.slice(i, j).join("");
  const entrecomillada = /['"\\]/.test(palabra);
  return [palabra.replace(/['"\\]/g, ""), entrecomillada, quitar, j];
}

type IndiceLineas = [Map<string, [number, number][]>, Map<string, [number, number][]>];

function indiceLineas(t: readonly string[]): IndiceLineas {
  const exacto = new Map<string, [number, number][]>();
  const tabs = new Map<string, [number, number][]>();
  const n = t.length;
  let i = 0;
  while (i <= n) {
    let j = i;
    while (j < n && t[j] !== "\n") j++;
    const linea = t.slice(i, j).join("");
    const poner = (m: Map<string, [number, number][]>, k: string) => {
      const l = m.get(k);
      if (l) l.push([i, j]);
      else m.set(k, [[i, j]]);
    };
    poner(exacto, linea);
    poner(tabs, linea.replace(/^\t+/, ""));
    if (j >= n) break;
    i = j + 1;
  }
  return [exacto, tabs];
}

function finHeredoc(lineas: IndiceLineas, i: number, limite: number, delim: string, quitar: boolean): [number, number] {
  const hallados = lineas[quitar ? 1 : 0].get(delim) ?? [];
  // bisect_left por (inicio, -1): el primero que empieza en `i` o después.
  let lo = 0;
  let hi = hallados.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (hallados[mid][0] < i) lo = mid + 1;
    else hi = mid;
  }
  if (lo < hallados.length && hallados[lo][1] <= limite) return hallados[lo];
  return [limite, limite];
}

function comillaInvertidaCierre(t: readonly string[], i: number, limite: number): number {
  let j = i + 1;
  while (j < limite && t[j] !== "`") j += t[j] === "\\" ? 2 : 1;
  return Math.min(j, limite);
}

function palabraSuelta(t: readonly string[], i: number, limite: number): string {
  let j = i;
  const fin = Math.min(limite, i + 9);
  while (j < fin && !INICIO_PALABRA.has(t[j])) j++;
  return j < fin || j === limite ? t.slice(i, j).join("") : "";
}

function parejasParentesis(t: readonly string[]): Map<number, number> {
  const parejas = new Map<number, number>();
  const abiertos: [number, boolean][] = [];
  const enDq: boolean[] = [false];
  const n = t.length;
  let k = 0;
  while (k < n) {
    const c = t[k];
    if (c === "\\") {
      k += 2;
      continue;
    }
    if (enDq[enDq.length - 1]) {
      if (c === '"') enDq.pop();
      else if (c === "$" && t[k + 1] === "(") {
        abiertos.push([k + 1, true]);
        enDq.push(false);
        k += 2;
        continue;
      }
    } else if (c === "'") {
      const escapes = k > 0 && t[k - 1] === "$";
      k++;
      while (k < n && t[k] !== "'") k += escapes && t[k] === "\\" ? 2 : 1;
    } else if (c === '"') enDq.push(true);
    else if (c === "(") abiertos.push([k, false]);
    else if (c === ")" && abiertos.length) {
      const [o, dejoDq] = abiertos.pop()!;
      parejas.set(o, k);
      if (dejoDq) enDq.pop();
    }
    k++;
  }
  return parejas;
}

function aritmetica(parejas: Map<number, number>, i: number, limite: number): boolean {
  const dentro = parejas.get(i + 1);
  return dentro !== undefined && parejas.get(i) === dentro + 1 && dentro + 1 < limite;
}

function empiezaCon(t: readonly string[], s: string, i: number): boolean {
  for (let k = 0; k < s.length; k++) if (t[i + k] !== s[k]) return false;
  return true;
}

// [tipo, cierre, profundidad, límite, después, cases, posComando, posEsac, nombreFuncion]
type Contexto = [string, string, number, number, number, number, boolean, boolean, boolean];

/** `$'…'` decodificado solo donde bash lo decodifica (`_bash_reading`). Lineal. */
function lecturaBash(texto: string, cortar: boolean, legado = false): string {
  const t = Array.from(texto);
  const out: string[] = [];
  const n = t.length;
  const pila: Contexto[] = [["cmd", "", 0, n, n, 0, true, true, false]];
  let parejas: Map<number, number> | null = null;
  const pendientes: [string, boolean, boolean][] = [];
  let lineas: IndiceLineas | null = null;
  const trozo = (a: number, b: number) => t.slice(a, b).join("");
  let i = 0;
  for (;;) {
    while (pila.length > 1 && i >= pila[pila.length - 1][3]) {
      const ctx = pila.pop()!;
      if (i < ctx[4]) {
        out.push(trozo(i, ctx[4]));
        i = ctx[4];
      }
    }
    if (i >= n) break;
    const ctx = pila[pila.length - 1];
    const [tipo, cierre, , limite] = ctx;
    const c = t[i];
    let enCmd = false;
    let enEsac = false;
    if (tipo === "cmd") {
      enCmd = ctx[6];
      enEsac = ctx[7];
      if (c !== " " && c !== "\t") {
        const sep = SEP_COMANDO.has(c);
        ctx[6] = sep && !(ctx[5] && ";&".includes(c) && i > 0 && t[i - 1] === ";");
        ctx[7] = sep;
      }
    }
    if (c === "\\") {
      const fin = Math.min(i + 2, limite);
      out.push(trozo(i, fin));
      i = fin;
      continue;
    }
    if (c === "`") {
      const cerrar = comillaInvertidaCierre(t, i, limite);
      pila.push(["cmd", "`", 0, cerrar, Math.min(cerrar + 1, limite), 0, true, true, false]);
      out.push(c);
      i++;
      continue;
    }
    if (c === "$" && i + 1 < limite) {
      const sig = t[i + 1];
      if (sig === "$") {
        out.push("$$");
        i += 2;
        continue;
      }
      if (sig === "(" && empiezaCon(t, "$((", i)) {
        if (parejas === null && !legado) parejas = parejasParentesis(t);
        if (legado || aritmetica(parejas!, i + 1, limite)) {
          pila.push(["ar", "", 0, limite, limite, 0, false, false, false]);
          out.push("$((");
          i += 3;
          continue;
        }
      }
      if (sig === "(") {
        pila.push(["cmd", ")", 0, limite, limite, 0, true, true, false]);
        out.push("$(");
        i += 2;
        continue;
      }
      if (sig === "{") {
        pila.push(["par", "", 0, limite, limite, 0, false, false, false]);
        out.push("${");
        i += 2;
        continue;
      }
      if (sig === "'" && (tipo === "cmd" || tipo === "ar" || tipo === "par")) {
        let j = i + 2;
        while (j < limite && t[j] !== "'") j += t[j] === "\\" ? 2 : 1;
        if (j >= limite) {
          out.push(trozo(i, limite));
          i = limite;
          continue;
        }
        out.push(cuerpoAnsiC(t.slice(i + 2, j), cortar));
        i = j + 1;
        continue;
      }
      if (sig === '"' && (tipo === "cmd" || tipo === "par")) {
        i++;
        continue;
      }
    }
    if (tipo === "dq") {
      if (c === '"') pila.pop();
    } else if (tipo === "par") {
      if (c === "}") pila.pop();
      else if (c === '"') pila.push(["dq", "", 0, limite, limite, 0, false, false, false]);
      else if (c === "'") {
        let j = t.indexOf("'", i + 1);
        j = j < 0 || j >= limite ? limite : j + 1;
        out.push(trozo(i, j));
        i = j;
        continue;
      }
    } else if (tipo === "ar") {
      if (c === "(") ctx[2]++;
      else if (c === ")" && ctx[2]) ctx[2]--;
      else if (c === ")") {
        pila.pop();
        const fin = empiezaCon(t, "))", i) ? i + 2 : i + 1;
        out.push(trozo(i, fin));
        i = fin;
        continue;
      }
    } else if (tipo === "cmd") {
      if (c === "'") {
        let j = t.indexOf("'", i + 1);
        j = j < 0 || j >= limite ? limite : j + 1;
        out.push(trozo(i, j));
        i = j;
        continue;
      }
      const palabra = i === 0 || INICIO_PALABRA.has(t[i - 1]);
      if (palabra && !legado && !INICIO_PALABRA.has(c)) {
        if (ctx[8]) {
          let j = i;
          while (j < limite && !INICIO_PALABRA.has(t[j])) j++;
          out.push(trozo(i, j));
          i = j;
          ctx[6] = true;
          ctx[7] = true;
          ctx[8] = false;
          continue;
        }
        const w = palabraSuelta(t, i, limite);
        let reservada: [boolean, boolean, boolean] | null = null;
        if (enCmd && PALABRAS_INICIO.has(w)) reservada = [true, true, false];
        else if (enCmd && w === "function") reservada = [false, false, true];
        else if ((enCmd && PALABRAS_FIN.has(w)) || w === "]]" || (w === "in" && ctx[5] && !enCmd)) reservada = [false, true, false];
        else if (enEsac && w === "esac") {
          ctx[5] = Math.max(ctx[5] - 1, 0);
          reservada = [false, true, false];
        }
        if (reservada) {
          out.push(w);
          i += Array.from(w).length;
          [ctx[6], ctx[7], ctx[8]] = reservada;
          continue;
        }
      }
      const dparen = palabra && empiezaCon(t, "((", i);
      if (dparen && !legado && parejas === null) parejas = parejasParentesis(t);
      if (c === '"') pila.push(["dq", "", 0, limite, limite, 0, false, false, false]);
      else if (dparen && (legado || aritmetica(parejas!, i, limite))) {
        pila.push(["ar", "", 0, limite, limite, 0, false, false, false]);
        out.push("((");
        i += 2;
        continue;
      } else if (c === "(" && cierre === ")") ctx[2]++;
      else if (c === ")" && cierre === ")" && ctx[2]) ctx[2]--;
      else if (c === ")" && cierre === ")" && !ctx[5]) pila.pop();
      else if ((legado ? palabra : enCmd) && empiezaCon(t, "case", i) && i + 4 < n && esEspacio(t[i + 4])) ctx[5]++;
      else if (legado && palabra && empiezaCon(t, "esac", i) && (i + 4 >= n || ["", " ", "\t", "\n", ";", "&", "|", ")"].includes(t[i + 4]))) {
        ctx[5] = Math.max(ctx[5] - 1, 0);
      } else if (c === "#" && palabra) {
        let j = i;
        while (j < limite && !SALTOS_LINEA.has(t[j])) j++;
        out.push(trozo(i, j));
        i = j;
        continue;
      } else if (c === "<" && empiezaCon(t, "<<", i) && !empiezaCon(t, "<<<", i)) {
        const [delim, entrecomillada, quitar, j] = palabraHeredoc(t, i + 2, limite);
        if (delim) pendientes.push([delim, entrecomillada, quitar]);
        out.push(trozo(i, j));
        i = j;
        continue;
      } else if (c === "\n" && pendientes.length) {
        out.push(c);
        i++;
        const [delim, entrecomillada, quitar] = pendientes.shift()!;
        if (lineas === null) lineas = indiceLineas(t);
        const [finCuerpo, finLinea] = finHeredoc(lineas, i, limite, delim, quitar);
        if (entrecomillada) {
          out.push(trozo(i, finLinea));
          i = finLinea;
        } else {
          pila.push(["hd", "", 0, finCuerpo, finLinea, 0, false, false, false]);
        }
        continue;
      }
    }
    out.push(c);
    i++;
  }
  return out.join("");
}

/** Cada `$'…'` como lo deja bash en la palabra (`ansi_c_strings`). */
export function cadenasAnsiC(texto: string, comillas = true, cortar = true, legado = false): string {
  if (comillas) return lecturaBash(texto, cortar, legado);
  const t = Array.from(texto);
  let out = "";
  let i = 0;
  const n = t.length;
  while (i < n) {
    const c = t[i];
    const sig = c === "$" && i + 1 < n ? t[i + 1] : "";
    if (sig === '"') {
      i++;
      continue;
    }
    if (sig !== "'") {
      out += c;
      i++;
      continue;
    }
    let j = i + 2;
    while (j < n && t[j] !== "'") j += t[j] === "\\" ? 2 : 1;
    if (j >= n) {
      out += t.slice(i).join("");
      break;
    }
    out += cuerpoAnsiC(t.slice(i + 2, j), cortar);
    i = j + 1;
  }
  return out;
}

function caracterAnsiCV1(m: RegExpExecArray): string {
  const g = m.groups ?? {};
  const code = g.g1 ? parseInt(g.g1, 16) : parseInt(g.g2 ?? "0", 8);
  const ch = String.fromCodePoint(code);
  return ch === "\0" || busca(ANSI_C_KEEP, ch) ? ch : "_";
}

/** La lectura de `$'…'` anterior (se comprueba con las demás: la compuerta nunca es más laxa). */
export function cadenasAnsiCV1(texto: string): string {
  return sustituir(ANSI_C_V1, texto, (m) => sustituir(ANSI_C_V1_ESCAPE, m.groups?.g1 ?? "", caracterAnsiCV1).split("\0")[0]);
}

/** ¿Algún `$'…'` tiene un escape que deletrea una letra o un dígito ASCII? (`ansi_c_spells_command`) */
export function ansiCDeletreaComando(texto: string): boolean {
  const t = Array.from(texto);
  const n = t.length;
  const buscar = (desde: number) => {
    for (let k = desde; k + 1 < n; k++) if (t[k] === "$" && t[k + 1] === "'") return k;
    return -1;
  };
  let i = buscar(0);
  while (i >= 0) {
    let j = i + 2;
    while (j < n && t[j] !== "'") {
      if (t[j] !== "\\") {
        j++;
        continue;
      }
      if (j + 1 < n && "xuU01234567".includes(t[j + 1])) {
        const [valor, fin] = escapeAnsiC(t, j);
        j = fin;
        if (typeof valor === "number" && valor < 0x80 && /[A-Za-z0-9]/.test(String.fromCharCode(valor))) return true;
      } else j += 2;
    }
    i = buscar(Math.max(j - 1, i + 2));
  }
  return false;
}

// ── Normalización y reglas ───────────────────────────────────────────────────────

/** Separador entre lecturas: un salto termina cada comando y el «;» evita que `\s` las una. */
export const SEP_LECTURAS = "\n;\n";

/** El texto como lo lee el shell tras una barra antes de un salto: las dos cosas fuera (`join_continuations`). */
export function unirContinuaciones(texto: string): string {
  return sustituir(CONTINUATION, texto.replace(/\\\r\n/g, ""), () => "");
}

/** Deshace el disfraz del shell para la regla de denegación (`normalize_for_deny`). */
export function normalizarParaDenegar(texto: string): string {
  let out = texto.replace(/\$\{IFS\}|\$IFS/g, " ");
  out = out.replace(/\\\r?\n/g, " ");
  const lecturas = [
    cadenasAnsiCV1(out),
    cadenasAnsiC(out, true, true, false),
    cadenasAnsiC(out, true, false, false),
    cadenasAnsiC(out, true, true, true),
    cadenasAnsiC(out, true, false, true),
    cadenasAnsiC(out, false, true, false),
    cadenasAnsiC(out, false, false, false),
  ];
  const hechas = [...new Set(lecturas)].map((r) => sinComillasPalabra(r).replace(/\\(?=[A-Za-z0-9./-])/g, ""));
  return [...new Set(hechas)].join(SEP_LECTURAS);
}

/** ¿Deniega la regla de shell de Unix este texto? */
export function unixDeniega(texto: string): boolean {
  return busca(DENY_TEXT, normalizarParaDenegar(texto));
}

export interface VeredictoTexto {
  accion: "confirm" | "deny";
  razon: string;
}

/** Las reglas de texto, para una línea `type` o para la línea entera antes de Return (`text_rules`). */
export function reglasTexto(texto: string, plataforma: Plataforma): VeredictoTexto | null {
  const unido = unirContinuaciones(texto);
  if (
    unixDeniega(texto) ||
    (unido !== texto && unixDeniega(unido)) ||
    (plataforma === "windows" && windowsDeniega(texto))
  ) {
    return { accion: "deny", razon: DANGEROUS_REASON };
  }
  const agente = arrancaAgente(texto);
  if (agente === "deny") return { accion: "deny", razon: AGENT_DENY_REASON };
  if (plataforma === "windows" && windowsPregunta(texto)) return { accion: "confirm", razon: DEFENDER_REASON };
  if (agente === "confirm") return { accion: "confirm", razon: AGENT_CONFIRM_REASON };
  if (ansiCDeletreaComando(texto)) return { accion: "confirm", razon: ESCAPED_REASON };
  return null;
}
