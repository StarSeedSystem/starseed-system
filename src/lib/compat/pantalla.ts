/*
 * Programas de otros sistemas (CMP1223A) · pantalla de texto mínima para el Linux integrado. Puro.
 * Entiende retroceso, retorno de carro, borrar línea y pantalla; ignora colores y demás órdenes.
 */

export interface Pantalla {
  lineas: readonly string[];
  columna: number;
  /** Orden de escape que llegó a medias. */
  resto: string;
}

export const MAX_LINEAS = 2000;
export const PANTALLA_VACIA: Pantalla = { lineas: [""], columna: 0, resto: "" };

export function escribirEnPantalla(p: Pantalla, texto: string): Pantalla {
  const lineas = [...p.lineas];
  let col = p.columna;
  const t = p.resto + texto;
  let i = 0;
  const pon = (s: string) => { lineas[lineas.length - 1] = s; };
  while (i < t.length) {
    const c = t[i];
    const actual = lineas[lineas.length - 1];
    if (c === "\x1b") {
      const m = /^\x1b(?:\[([0-9;?]*)([A-Za-z])|[^[])/.exec(t.slice(i, i + 32));
      if (!m) {
        // Sin terminar: espera al trozo siguiente (o la suelta si ya es demasiado larga).
        if (t.length - i < 32) return { lineas, columna: col, resto: t.slice(i) };
        i += 1;
        continue;
      }
      const n = Number.parseInt(m[1] || "0", 10) || 0;
      if (m[2] === "K") pon(n === 2 ? "" : n === 1 ? " ".repeat(col) + actual.slice(col) : actual.slice(0, col));
      else if (m[2] === "J" && n >= 2) { lineas.splice(0, lineas.length, ""); col = 0; }
      else if (m[2] === "J") pon(actual.slice(0, col));
      else if (m[2] === "D") col = Math.max(0, col - (n || 1));
      else if (m[2] === "C") col += n || 1;
      i += m[0].length;
      continue;
    }
    if (c === "\n") { lineas.push(""); col = 0; }
    else if (c === "\r") col = 0;
    else if (c === "\b") col = Math.max(0, col - 1);
    else if (c === "\t") { const hasta = (Math.floor(col / 8) + 1) * 8; pon(actual.padEnd(hasta)); col = hasta; }
    else if (c >= " ") { pon(actual.slice(0, col).padEnd(col) + c + actual.slice(col + 1)); col += 1; }
    i += 1;
  }
  return { lineas: lineas.length > MAX_LINEAS ? lineas.slice(-MAX_LINEAS) : lineas, columna: col, resto: "" };
}
