import { describe, it, expect } from 'vitest'
import { traducirDocumento, formatoDe, type TraducirTexto } from '../documentos'

describe('traducirDocumento', () => {
  const traducirFalso: TraducirTexto = async (textos) => textos.map(t => `[es] ${t}`)

  it('traduce un documento simple', async () => {
    const resultado = await traducirDocumento('Hola', 'txt', 'en', 'es', traducirFalso)
    expect(resultado.segmentos).toBe(1)
})

describe('formatoDe', () => {
  it('detecta txt', () => expect(formatoDe('doc.txt')).toBe('txt'))
  it('detecta md', () => expect(formatoDe('doc.md')).toBe('md'))
  it('detecta srt', () => expect(formatoDe('doc.srt')).toBe('srt'))
  it('devuelve null si no coincide', () => expect(formatoDe('doc.pdf')).toBeNull())
})

})
