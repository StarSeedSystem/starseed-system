import { describe, it, expect } from 'vitest'
import { agruparPorFamilia, pruebasDeNeurona, pruebasSinManos, resumirCatalogo, type PruebaCatalogo } from './resumen-catalogo'

describe('resumen-catalogo', () => {
  const catalogoBase: PruebaCatalogo[] = [
    { id: 't1', familia: 'cognitiva', quienPuede: ['oraculo', 'astra'], requiereManos: false },
    { id: 't2', familia: 'cognitiva', quienPuede: ['oraculo'], requiereManos: true },
    { id: 't3', familia: 'motora', quienPuede: ['oraculo'], requiereManos: true },
    { id: 't4', familia: 'sensorial', quienPuede: [], requiereManos: false },
    { id: 't1', familia: 'cognitiva', quienPuede: ['oraculo', 'astra'], requiereManos: false },
  ]

  it('agrupa por familia correctamente', () => {
    const res = agruparPorFamilia(catalogoBase)
    expect(res).toEqual({
      cognitiva: 3,
      motora: 1,
      sensorial: 1,
    })
  })

  it('filtra pruebas de neurona', () => {
    const res = pruebasDeNeurona(catalogoBase, 'astra')
    expect(res.map(p => p.id)).toEqual(['t1', 't1'])
  })

  it('filtra pruebas sin manos', () => {
    const res = pruebasSinManos(catalogoBase)
    expect(res.map(p => p.id)).toEqual(['t1', 't4', 't1'])
  })

  it('resume catalogo detectando duplicados y huerfanas', () => {
    const res = resumirCatalogo(catalogoBase)
    expect(res).toEqual({
      total: 5,
      familias: 3,
      sinManos: 3,
      huerfanas: ['t4'],
      duplicadas: ['t1'],
    })
  })

  it('no muta la entrada', () => {
    const copia = JSON.parse(JSON.stringify(catalogoBase))
    agruparPorFamilia(catalogoBase)
    pruebasDeNeurona(catalogoBase, 'oraculo')
    pruebasSinManos(catalogoBase)
    resumirCatalogo(catalogoBase)
    expect(catalogoBase).toEqual(copia)
  })

  it('maneja catalogo vacio', () => {
    const res = resumirCatalogo([])
    expect(res).toEqual({
      total: 0,
      familias: 0,
      sinManos: 0,
      huerfanas: [],
      duplicadas: [],
    })
  })
})
