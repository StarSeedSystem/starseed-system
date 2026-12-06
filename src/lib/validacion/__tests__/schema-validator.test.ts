import { describe, it, expect } from 'vitest'
import { validarSchema, EsquemaCampo } from '../schema-validator'

describe('validarSchema', () => {
  it('valida correctamente un objeto que cumple el esquema', () => {
    const esquema: Record<string, EsquemaCampo> = {
      nombre: { tipo: 'string', obligatorio: true },
      edad: { tipo: 'number', obligatorio: true },
      activo: { tipo: 'boolean' }
    }

    const datos = { nombre: 'Juan', edad: 25, activo: true }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toEqual([])
    expect(resultado.datos).toEqual(datos)
  })

  it('rechaza tipos incorrectos', () => {
    const esquema: Record<string, EsquemaCampo> = {
      nombre: { tipo: 'string', obligatorio: true }
    }

    const datos = { nombre: 123 }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toContain('Campo "nombre" tiene tipo incorrecto')
  })

  it('lista campos obligatorios faltantes', () => {
    const esquema: Record<string, EsquemaCampo> = {
      nombre: { tipo: 'string', obligatorio: true },
      email: { tipo: 'string', obligatorio: true }
    }

    const datos = { nombre: 'Ana' }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toContain('Campo "email" es obligatorio')
  })

  it('valida arrays con items', () => {
    const esquema: Record<string, EsquemaCampo> = {
      numeros: { tipo: 'array', items: { tipo: 'number' } }
    }

    const datos = { numeros: [1, 2, 3] }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toEqual([])
  })

  it('valida objetos con propiedades', () => {
    const esquema: Record<string, EsquemaCampo> = {
      direccion: {
        tipo: 'object',
        propiedades: {
          calle: { tipo: 'string', obligatorio: true },
          ciudad: { tipo: 'string', obligatorio: true }
        }
      }
    }

    const datos = { direccion: { calle: 'Av. Siempre Viva', ciudad: 'Springfield' } }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toEqual([])
  })

  it('rechaza tipos incorrectos en arrays', () => {
    const esquema: Record<string, EsquemaCampo> = {
      numeros: { tipo: 'array', items: { tipo: 'number' } }
    }

    const datos = { numeros: [1, 'dos', 3] }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toContain('Campo "numeros[1]" tiene tipo incorrecto')
  })

  it('rechaza propiedades obligatorias faltantes en objetos anidados', () => {
    const esquema: Record<string, EsquemaCampo> = {
      direccion: {
        tipo: 'object',
        propiedades: {
          calle: { tipo: 'string', obligatorio: true },
          ciudad: { tipo: 'string', obligatorio: true }
        }
      }
    }

    const datos = { direccion: { calle: 'Av. Siempre Viva', ciudad: 123 } }
    const resultado = validarSchema(datos, esquema)

    expect(resultado.errores).toContain('Campo "direccion.ciudad" tiene tipo incorrecto')
  })
})