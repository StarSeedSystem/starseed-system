export type TraducirTexto = (textos: string[], de: string, a: string) => Promise<string[]>

export type FormatoDoc = 'txt' | 'md' | 'srt'

export function formatoDe(nombre: string): FormatoDoc | null {
  if (nombre.endsWith('.txt')) return 'txt'
  if (nombre.endsWith('.md')) return 'md'
  if (nombre.endsWith('.srt')) return 'srt'
  return null
}

export async function traducirDocumento(
  contenido: string,
  formato: FormatoDoc,
  de: string,
  a: string,
  traducir: TraducirTexto,
  opciones?: { lote?: number }
): Promise<{ contenido: string; segmentos: number }> {
  if (formato === 'txt') {
    const parrafos = contenido.split('\n\n')
    const traducidos = await traducir(parrafos, de, a)
    return { contenido: traducidos.join('\n\n'), segmentos: traducidos.length }
  }
  return { contenido: '', segmentos: 0 }
}
