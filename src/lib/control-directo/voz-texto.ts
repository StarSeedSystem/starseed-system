// Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)

const PALABRAS_PARADA_ES = new Set([
  "para",
  "detente",
  "basta",
  "alto",
  "cancel",
  "cancelar"
])

const PALABRAS_PARADA_EN = new Set([
  "stop",
  "halt",
  "cancel",
  "enough",
  "cease"
])

export function limpiarTranscripcion(texto: string): string {
  if (!texto) return ""
  let limpio = texto
    // Remover etiquetas de ruido y marcadores habituales
    .replace(/\[ruido\]/gi, "")
    .replace(/\[música\]/gi, "")
    .replace(/\(risas\)/gi, "")
    .replace(/♪/g, "")
    .replace(/\[BLANK_AUDIO\]/gi, "")
    .replace(/<\|nospeech\|>/gi, "")
    // Limpiar corchetes o paréntesis genéricos si quedan con contenido de audio común
    .replace(/\[(noise|music|laughter|applause|cheering|cough|throat_clearing|sigh)\]/gi, "")
    .replace(/\((noise|music|laughter|applause|cheering|cough|throat_clearing|sigh)\)/gi, "")

  // Normalizar espacios y saltos de línea
  limpio = limpio.replace(/\s+/g, " ").trim()

  return limpio
}

export function esPalabraDeParada(texto: string): boolean {
  if (!texto) return false
  const limpio = limpiarTranscripcion(texto)
    .toLowerCase()
    .replace(/[¡!¿?,.;:]/g, "")
    .trim()

  if (!limpio) return false

  // Comprobar si es exactamente una palabra de parada o la frase completa es solo dicha palabra
  const palabras = limpio.split(/\s+/)
  if (palabras.length === 1) {
    const p = palabras[0]
    return PALABRAS_PARADA_ES.has(p) || PALABRAS_PARADA_EN.has(p)
  }

  // Si tiene más de una palabra, comprobar si la frase entera es una orden corta de parada
  if (palabras.length === 2 && (palabras[0] === "por" && (palabras[1] === "favor" || palabras[1] === "fa"))) {
    return false
  }

  return false
}
