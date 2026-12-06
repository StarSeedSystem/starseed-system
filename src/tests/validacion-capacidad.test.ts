import { describe, it, expect } from "vitest"
import { validar } from "../lib/validacion-capacidad"

describe("validar capacidad-1002", () => {
  it("debe validar datos correctos con todos los campos requeridos", () => {
    const datos = {
      id: "cap-1002-001",
      nombre: "Capacidad de prueba",
      tipo: "procesamiento",
      valor: 100,
      unidad: "ops/s",
      activa: true,
      metadata: {
        version: "1.0.0",
        origen: "sistema",
      },
    }
    const resultado = validar(datos)
    expect(resultado.válido).toBe(true)
    expect(resultado.errores).toHaveLength(0)
  })

  it("debe rechazar datos nulos", () => {
    const resultado = validar(null)
    expect(resultado.válido).toBe(false)
    expect(resultado.errores).toContain("Los datos no pueden ser nulos ni indefinidos")
  })

  it("debe rechazar datos indefinidos", () => {
    const resultado = validar(undefined)
    expect(resultado.válido).toBe(false)
    expect(resultado.errores).toContain("Los datos no pueden ser nulos ni indefinidos")
  })

  it("debe rechazar tipos incorrectos en campos requeridos", () => {
    const datos = {
      id: 123,
      nombre: "Capacidad de prueba",
      tipo: "procesamiento",
      valor: "cien",
      unidad: "ops/s",
      activa: "sí",
      metadata: "no-es-objeto",
    }
    const resultado = validar(datos)
    expect(resultado.válido).toBe(false)
    expect(resultado.errores.length).toBeGreaterThan(0)
    expect(resultado.errores.some((e) => e.includes("id"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("valor"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("activa"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("metadata"))).toBe(true)
  })

  it("debe validar límites mínimos y máximos del valor numérico", () => {
    const datosMinimo = {
      id: "cap-1002-min",
      nombre: "Mínimo",
      tipo: "procesamiento",
      valor: 0,
      unidad: "ops/s",
      activa: true,
      metadata: { version: "1.0.0", origen: "sistema" },
    }
    const resultadoMin = validar(datosMinimo)
    expect(resultadoMin.válido).toBe(true)

    const datosMaximo = {
      id: "cap-1002-max",
      nombre: "Máximo",
      tipo: "procesamiento",
      valor: 1000000,
      unidad: "ops/s",
      activa: true,
      metadata: { version: "1.0.0", origen: "sistema" },
    }
    const resultadoMax = validar(datosMaximo)
    expect(resultadoMax.válido).toBe(true)

    const datosFueraRango = {
      id: "cap-1002-fuera",
      nombre: "Fuera de rango",
      tipo: "procesamiento",
      valor: -1,
      unidad: "ops/s",
      activa: true,
      metadata: { version: "1.0.0", origen: "sistema" },
    }
    const resultadoFuera = validar(datosFueraRango)
    expect(resultadoFuera.válido).toBe(false)
    expect(resultadoFuera.errores.some((e) => e.includes("valor") && e.includes("rango"))).toBe(true)
  })

  it("debe rechazar campos requeridos faltantes", () => {
    const datosIncompletos = {
      id: "cap-1002-incompleto",
      nombre: "Incompleto",
    }
    const resultado = validar(datosIncompletos)
    expect(resultado.válido).toBe(false)
    expect(resultado.errores.some((e) => e.includes("tipo"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("valor"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("unidad"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("activa"))).toBe(true)
    expect(resultado.errores.some((e) => e.includes("metadata"))).toBe(true)
  })

  it("debe validar que metadata sea un objeto con campos requeridos", () => {
    const datosMetadataInvalida = {
      id: "cap-1002-meta",
      nombre: "Metadata inválida",
      tipo: "procesamiento",
      valor: 100,
      unidad: "ops/s",
      activa: true,
      metadata: {
        version: "1.0.0",
      },
    }
    const resultado = validar(datosMetadataInvalida)
    expect(resultado.válido).toBe(false)
    expect(resultado.errores.some((e) => e.includes("metadata") && e.includes("origen"))).toBe(true)
  })
})