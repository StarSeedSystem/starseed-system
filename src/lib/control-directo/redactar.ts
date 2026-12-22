/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 * Redactor común de secretos para registros, errores e informes.
 */

import { pareceClave, nombraSecreto } from "./campo-seguro";

const JWT_PATTERN = /eyJ[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]{8,}\.[0-9A-Za-z_-]{8,}/g;
const BEARER_PATTERN = /Authorization:\s*Bearer\s+[A-Za-z0-9\-_=.]+/gi;
const KEY_PARAM_PATTERN = /(?:key|token|password|secret|apikey|access_token|refresh_token)=([A-Za-z0-9\-_=]{8,})/gi;

export function redactar(texto: string): string {
  if (!texto || typeof texto !== "string") return texto;
  
  let resultado = texto;
  
  // 1. JWT
  resultado = resultado.replace(JWT_PATTERN, "[oculto]");
  
  // 2. Bearer Tokens
  resultado = resultado.replace(BEARER_PATTERN, "Authorization: Bearer [oculto]");
  
  // 3. Query params
  resultado = resultado.replace(KEY_PARAM_PATTERN, (match, p1) => {
    return match.replace(p1, "[oculto]");
  });
  
  // 4. Claves basadas en pareceClave
  const palabras = resultado.split(/\s+/);
  const redactadas = palabras.map(palabra => {
    if (pareceClave(palabra) || nombraSecreto(palabra)) {
        // Simple heuristic: redacta si parece clave, 
        // pero cuidado con nombraSecreto que podría ser un título
        if (pareceClave(palabra)) return "[oculto]";
    }
    return palabra;
  });
  
  return redactadas.join(" ");
}
