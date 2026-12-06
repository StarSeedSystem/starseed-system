export interface VersionParseada {
  mayor: number
  menor: number
  parche: number
  etiqueta: string | null
  numeroEtiqueta: number | null
}

/** Parsea una versión (p. ej. "0.5.1", "0.5.1-prueba.86", "v2.5.0"). Devuelve null si el formato no es válido. */
export function analizarVersion(texto: string): VersionParseada | null {
  const limpio = texto.startsWith("v") ? texto.slice(1) : texto
  const match = limpio.match(/^(\d+)\.(\d+)\.(\d+)(?:-([a-zA-Z]+)\.(\d+))?$/)
  if (!match) return null

  const [, mayor, menor, parche, etiqueta, numeroEtiqueta] = match
  return {
    mayor: Number.parseInt(mayor, 10),
    menor: Number.parseInt(menor, 10),
    parche: Number.parseInt(parche, 10),
    etiqueta: etiqueta ?? null,
    numeroEtiqueta: numeroEtiqueta ? Number.parseInt(numeroEtiqueta, 10) : null,
  }
}

/** Compara dos versiones ya parseadas. Versión con etiqueta va antes que la misma sin etiqueta. */
function compararPartes(a: VersionParseada, b: VersionParseada): -1 | 0 | 1 {
  if (a.mayor !== b.mayor) return a.mayor < b.mayor ? -1 : 1
  if (a.menor !== b.menor) return a.menor < b.menor ? -1 : 1
  if (a.parche !== b.parche) return a.parche < b.parche ? -1 : 1

  if (a.etiqueta && !b.etiqueta) return -1
  if (!a.etiqueta && b.etiqueta) return 1
  if (a.etiqueta && b.etiqueta) {
    if (a.numeroEtiqueta !== null && b.numeroEtiqueta !== null) {
      if (a.numeroEtiqueta !== b.numeroEtiqueta)
        return a.numeroEtiqueta < b.numeroEtiqueta ? -1 : 1
    }
    if (a.etiqueta !== b.etiqueta) return a.etiqueta < b.etiqueta ? -1 : 1
  }
  return 0
}

/** Compara dos versiones. Lanza Error en español si alguna es inválida. */
export function compararVersiones(a: string, b: string): -1 | 0 | 1 {
  const va = analizarVersion(a)
  const vb = analizarVersion(b)
  if (!va) throw new Error(`Versión inválida: ${a}`)
  if (!vb) throw new Error(`Versión inválida: ${b}`)
  return compararPartes(va, vb)
}

/** Devuelve la mayor versión disponible posterior a la instalada, ignorando inválidas. */
export function hayNueva(instalada: string, disponibles: string[]): string | null {
  const vInstalada = analizarVersion(instalada)
  if (!vInstalada) return null

  let mayor: string | null = null
  let mayorParseada: VersionParseada | null = null

  for (const v of disponibles) {
    const parseada = analizarVersion(v)
    if (!parseada) continue
    if (compararPartes(parseada, vInstalada) > 0) {
      if (!mayor || compararPartes(parseada, mayorParseada!) > 0) {
        mayor = v
        mayorParseada = parseada
      }
    }
  }
  return mayor
}