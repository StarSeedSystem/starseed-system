/**
 * ════════════════════════════════════════════════════════════════════════════
 * (ACT1129) Notas de «Hay una versión nueva» PARA PERSONAS. Lógica PURA.
 *
 * Antes la ventana enseñaba el texto crudo de la compilación: «Commit 2fccfb2 · main · ejecución 72»
 * y los títulos de commit («nombre-maggasukha-1125 · NOM1125D-d6: … (parte 6 de 6)»). Eso no es una
 * nota: es un rastro interno. Ahora:
 *   (a) si la compilación trae una nota humana, va en un bloque marcado dentro de las notas del
 *       manifiesto (latest-prueba.json → `notes`, latest-prueba-android.json → `notas`):
 *           Para personas:
 *           - Las llamadas se conectan más rápido.
 *       (lo escribe el flujo native-build.yml desde la entrada `notas_personas` que `pedir compilar
 *       --nota "…"` manda al lanzar; ver scripts/puente/director_pruebas.py);
 *   (b) si no, un resumen genérico y honesto: «Mejoras y correcciones internas».
 * Jamás se enseña una línea cruda: cada línea del bloque pasa además por un filtro de rastro interno.
 * El detalle técnico (canal, commit, ejecución) se separa para un desplegable cerrado.
 * ════════════════════════════════════════════════════════════════════════════
 */

export const NOTA_GENERICA = "Mejoras y correcciones internas.";
export const MARCA_PERSONAS = "Para personas:";
const MAX_LINEAS = 3;
const MAX_LINEA = 160;

/** Cabecera del bloque: «Para personas:» / «Notas para personas:» (con o sin texto en la misma línea). */
const CABECERA = /^\s*(?:notas?\s+)?para\s+personas\s*:\s*(.*)$/i;

/** Rastro interno que nunca debe llegar a una persona. */
const RASTRO: RegExp[] = [
  /\b[A-Za-z]{2,6}\d{3,4}[A-Za-z]?(?:-[A-Za-z0-9]{1,4})?\b/, // NOM1125D-d6, VER1107B, ACT1129, DIR1124A
  /\bparte\s+\d+\s+de\s+\d+\b/i, // «parte 6 de 6»
  /\(\s*\d+\s*\/\s*\d+\s*\)/, // «(3/6)»
  /\bsalvavidas\b/i,
  /\bola\s+\d+\b/i, // «ola 12»
  /\b[a-z]+(?:-[a-z0-9]+)+-\d{3,4}\b/, // nombre-maggasukha-1125
  /\b(?=[0-9a-f]*\d)[0-9a-f]{7,40}\b/i, // hashes de commit
  /\bejecuci[oó]n\s+\d+\b/i,
  /^\s*commit\b/i,
  /\b(?:refs?|origin|dir)\/[\w./-]+/i,
  /^\s*(?:fix|feat|chore|docs|refactor|test|ci|build|perf|style|revert|wip|merge)(?:\([\w-]+\))?!?:\s/i, // conventional commit: «fix(ui): …»
  /^\s*(?:canal de pruebas|[uú]ltimos cambios)\b/i,
];

/** ¿La línea parece un título de commit, un identificador o un rastro de ola? Pura. */
export function esRastroInterno(linea: string): boolean {
  return RASTRO.some((r) => r.test(linea));
}

function limpiarLinea(l: string): string {
  return l
    .replace(/^\s*(?:[-*•·]|\d+[.)])\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Las líneas del bloque «Para personas:» de unas notas crudas (sin filtrar). Pura. */
function bloquePersonas(crudo: string): string[] {
  const lineas = crudo.split(/\r?\n/);
  const out: string[] = [];
  let dentro = false;
  for (const l of lineas) {
    const m = CABECERA.exec(l);
    if (!dentro) {
      if (m) {
        dentro = true;
        if (m[1].trim()) out.push(m[1]);
      }
      continue;
    }
    if (!l.trim()) {
      if (out.length) break; // el bloque acaba en la primera línea en blanco tras su texto
      continue;
    }
    out.push(l);
  }
  return out;
}

export interface NotasPersonas {
  /** 1 a 3 líneas para personas, ya limpias. */
  lineas: string[];
  /** «humana»: venía en el manifiesto; «generica»: resumen honesto. */
  origen: "humana" | "generica";
}

/**
 * Notas PARA PERSONAS de unas notas crudas de compilación. Nunca devuelve texto crudo:
 * solo el bloque «Para personas:» (cada línea filtrada) o la nota genérica. Pura.
 */
export function notasParaPersonas(crudo: string | null | undefined): NotasPersonas {
  const texto = typeof crudo === "string" ? crudo : "";
  const buenas = bloquePersonas(texto)
    .map(limpiarLinea)
    .filter((l) => l.length >= 3 && !esRastroInterno(l))
    .map((l) => (l.length > MAX_LINEA ? `${l.slice(0, MAX_LINEA - 1).trimEnd()}…` : l))
    .slice(0, MAX_LINEAS);
  return buenas.length ? { lineas: buenas, origen: "humana" } : { lineas: [NOTA_GENERICA], origen: "generica" };
}

/**
 * El detalle técnico para el desplegable «Detalles técnicos»: las líneas de cabecera de la compilación
 * (canal, commit · rama · ejecución). Sin la lista de títulos de commit ni el bloque para personas. Pura.
 */
export function detallesTecnicos(crudo: string | null | undefined): string[] {
  const texto = typeof crudo === "string" ? crudo : "";
  const out: string[] = [];
  let enBloque = false;
  for (const l of texto.split(/\r?\n/)) {
    if (/^\s*[uú]ltimos cambios\b/i.test(l)) break;
    if (enBloque) {
      if (!l.trim()) enBloque = false;
      continue;
    }
    if (CABECERA.test(l)) {
      enBloque = true;
      continue;
    }
    const t = l.replace(/\s+/g, " ").trim();
    if (t) out.push(t.length > 200 ? `${t.slice(0, 199)}…` : t);
    if (out.length >= 4) break;
  }
  return out;
}

/** Texto del bloque que escribe el flujo (misma forma que lee `notasParaPersonas`). Pura. */
export function bloqueParaManifiesto(nota: string | null | undefined): string {
  const lineas = String(nota ?? "")
    .split(/\r?\n/)
    .map(limpiarLinea)
    .filter((l) => l && !esRastroInterno(l));
  return lineas.length ? `${MARCA_PERSONAS}\n${lineas.map((l) => `- ${l}`).join("\n")}` : "";
}
