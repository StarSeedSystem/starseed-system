/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 */

import { pareceClave, nombraSecreto } from "./campo-seguro";
import { pareceSecreto } from "../portapapeles/historial-portapapeles";

const PATRONES_JWTS = /(?:eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})/g;
const PATRONES_CLAVES = /(?:(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}|(?:ghp|gho|ghs|ghu|github_pat)_[A-Za-z0-9_]{16,}|xox[abpors]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16}|(?:gsk|nvapi|hf)_[A-Za-z0-9_-]{16,})/g;

/**
 * Sustituye secretos detectados por "[oculto]".
 * Idempotente y seguro: no toca texto normal.
 */
export function redactar(texto: string): string {
  if (typeof texto !== "string") return texto;
  
  let resultado = texto;

  // 1. Secretos detectados por patrones (JWTs y Claves conocidas)
  resultado = resultado.replace(PATRONES_JWTS, "[oculto]");
  resultado = resultado.replace(PATRONES_CLAVES, "[oculto]");

  // 2. Palabras sospechosas basadas en heurísticas
  const palabras = resultado.split(/\s+/);
  const redactadas = palabras.map((palabra) => {
    if (pareceClave(palabra) || pareceSecreto(palabra)) {
      return "[oculto]";
    }
    return palabra;
  });

  return redactadas.join(" ");
}
