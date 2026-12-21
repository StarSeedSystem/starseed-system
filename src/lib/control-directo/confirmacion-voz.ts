/** Responde 'si' | 'no' | null a frases de confirmación o cancelación.
 * Tolerante a cortesía y signos. No acepta frases ambiguas.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
export function respuestaSiNo(texto: string): "si" | "no" | null {
  if (!texto) return null;

  const t = texto.trim().toLowerCase();

  // Frases ambiguas que nunca aprueban
  if (t.includes("sí pero no") || t.includes("quizá") || t.includes("maybe")) return null;

  // Patrón: frase que empieza con palabra afirmativa (puede tener más texto después)
  const afirmi: RegExp = /^(sí|si|vale|adelante|hazlo|yes|go ahead|de acuerdo|naturalmente|claro|por supuesto)\s/;
  // Patrón: frase que empieza con palabra negativa (puede tener más texto después)
  const nega: RegExp = /^(no|no lo hagas|no gracias|stop|cancel|para|never mind)\s/;

  // Quita signos de puntuación para chequeo puro de la palabra
  const limpio = t.replace(/[.,;!?]/g, "");

  // Chequeo de palabra exacta suelta al final o inicio
  const exactoAfirmi = /^(sí|si|vale|adelante|hazlo|yes|go ahead|de acuerdo|naturalmente|claro|por supuesto)$/.test(limpio);
  const exactoNege = /^(no|no lo hagas|no gracias|stop|cancel|para|never mind)$/.test(limpio);

  if (exactoAfirmi || afirmi.test(t)) return "si";
  if (exactoNege || nega.test(t)) return "no";

  // Busca si la frase completa empieza con uno de los patrones
  const palabras = limpio.split(/\s+/);
  if (palabras.length > 0) {
    const primera = palabras[0];
    if (/^(sí|si|vale|adelante|hazlo|yes|go ahead|de acuerdo|naturalmente|claro|por supuesto)$/.test(primera)) return "si";
    if (/^(no|no lo hagas|no gracias|stop|cancel|para|never mind)$/.test(primera)) return "no";
  }

  return null;
}