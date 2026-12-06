import { describe, it, expect } from "vitest"
import { validarCompatibilidad, ModeloMetadato } from "../model-compat"

describe("validarCompatibilidad", () => {
  const catalogoMock: ModeloMetadato[] = [
    {
      id: "model-small",
      nombre: "Small Model",
      ramMinGB: 4,
      ramMaxGB: 8,
    },
    {
      id: "model-large",
      nombre: "Large Model",
      ramMinGB: 16,
      ramMaxGB: 32,
    },
  ]

  it("devuelve cabe true cuando la RAM disponible es suficiente", () => {
    const resultado = validarCompatibilidad(catalogoMock, "model-small", 8)
    expect(resultado.cabe).toBe(true)
    expect(resultado.ramNecesaria).toBe(4)
    expect(resultado.mensaje).toContain("es compatible")
  })

  it("devuelve cabe false cuando la RAM disponible es insuficiente", () => {
    const resultado = validarCompatibilidad(catalogoMock, "model-large", 8)
    expect(resultado.cabe).toBe(false)
    expect(resultado.ramNecesaria).toBe(16)
    expect(resultado.mensaje).toContain("RAM insuficiente")
  })

  it("maneja modelos inexistentes correctamente", () => {
    const resultado = validarCompatibilidad(catalogoMock, "model-unknown", 16)
    expect(resultado.cabe).toBe(false)
    expect(resultado.ramNecesaria).toBe(0)
    expect(resultado.mensaje).toContain("no encontrado")
  })

  it("maneja RAM disponible negativa", () => {
    const resultado = validarCompatibilidad(catalogoMock, "model-small", -2)
    expect(resultado.cabe).toBe(false)
    expect(resultado.ramNecesaria).toBe(0)
    expect(resultado.mensaje).toContain("negativa")
  })

  it("maneja catálogo nulo o inválido", () => {
    const resultado = validarCompatibilidad(null as any, "model-small", 8)
    expect(resultado.cabe).toBe(false)
    expect(resultado.ramNecesaria).toBe(0)
    expect(resultado.mensaje).toContain("inválido")
  })
})
