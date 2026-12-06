import { describe, it, expect } from "vitest"
import { normalizarMetadatos } from "../../../scripts/transformacion/normalizar-metadatos"

describe("normalizarMetadatos", () => {
  it("debe devolver el mismo objeto cuando está normalizado", () => {
    const input = { titulo: "hola", activo: true }
    const result = normalizarMetadatos(input)
    expect(result).toEqual({ titulo: "hola", activo: "true" })
  })

  it("debe eliminar espacios en blanco alrededor de strings", () => {
    const input = { nombre: "  juan  ", ciudad: "  madrid " }
    const result = normalizarMetadatos(input)
    expect(result).toEqual({ nombre: "juan", ciudad: "madrid" })
  })

  it("debe convertir booleanos mixtos a minúsculas true/false", () => {
    const input = { activo: true, inactivo: false, pendiente: true }
    const result = normalizarMetadatos(input)
    expect(result).toEqual({ activo: "true", inactivo: "false", pendiente: "true" })
  })

  it("debe comprimir arrays anidados a formato plano", () => {
    const input = { etiquetas: ["a", ["b", ["c"]]], numeros: [1, [2, [3]]] }
    const result = normalizarMetadatos(input)
    expect(result).toEqual({ etiquetas: ["a", "b", "c"], numeros: [1, 2, 3] })
  })
})