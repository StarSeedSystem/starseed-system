import { describe, it, expect } from "vitest"
import { analizarVersion, compararVersiones, hayNueva } from "./comparar-versiones"

describe("analizarVersion", () => {
  it("parsea versión simple sin etiqueta", () => {
    expect(analizarVersion("0.5.1")).toEqual({
      mayor: 0,
      menor: 5,
      parche: 1,
      etiqueta: null,
      numeroEtiqueta: null,
    })
  })

  it("parsea versión con etiqueta y número", () => {
    expect(analizarVersion("0.5.1-prueba.86")).toEqual({
      mayor: 0,
      menor: 5,
      parche: 1,
      etiqueta: "prueba",
      numeroEtiqueta: 86,
    })
  })

  it("parsea versión con prefijo v", () => {
    expect(analizarVersion("v2.5.0")).toEqual({
      mayor: 2,
      menor: 5,
      parche: 0,
      etiqueta: null,
      numeroEtiqueta: null,
    })
  })

  it("devuelve null para formato inválido", () => {
    expect(analizarVersion("no-es-version")).toBeNull()
    expect(analizarVersion("1.2")).toBeNull()
    expect(analizarVersion("1.2.3.4")).toBeNull()
    expect(analizarVersion("")).toBeNull()
  })
})

describe("compararVersiones", () => {
  it("compara versiones simples", () => {
    expect(compararVersiones("1.0.0", "2.0.0")).toBe(-1)
    expect(compararVersiones("2.0.0", "1.0.0")).toBe(1)
    expect(compararVersiones("1.0.0", "1.0.0")).toBe(0)
  })

  it("versión con etiqueta va antes que la misma sin etiqueta", () => {
    expect(compararVersiones("1.0.0-alpha.1", "1.0.0")).toBe(-1)
    expect(compararVersiones("1.0.0", "1.0.0-alpha.1")).toBe(1)
  })

  it("compara etiquetas por número: .86 va después de .9", () => {
    expect(compararVersiones("1.0.0-prueba.9", "1.0.0-prueba.86")).toBe(-1)
    expect(compararVersiones("1.0.0-prueba.86", "1.0.0-prueba.9")).toBe(1)
  })

  it("compara etiquetas con mismo número", () => {
    expect(compararVersiones("1.0.0-alpha.5", "1.0.0-beta.5")).toBe(-1)
    expect(compararVersiones("1.0.0-beta.5", "1.0.0-alpha.5")).toBe(1)
  })

  it("lanza Error en español para versión inválida", () => {
    expect(() => compararVersiones("invalida", "1.0.0")).toThrow(
      "Versión inválida: invalida"
    )
    expect(() => compararVersiones("1.0.0", "invalida")).toThrow(
      "Versión inválida: invalida"
    )
  })
})

describe("hayNueva", () => {
  it("devuelve la mayor versión posterior a la instalada", () => {
    expect(hayNueva("1.0.0", ["1.0.1", "1.1.0", "2.0.0"])).toBe("2.0.0")
    expect(hayNueva("1.0.0", ["1.0.1", "0.9.0"])).toBe("1.0.1")
  })

  it("devuelve null si no hay versión posterior", () => {
    expect(hayNueva("2.0.0", ["1.0.0", "1.5.0"])).toBeNull()
    expect(hayNueva("1.0.0", ["1.0.0"])).toBeNull()
  })

  it("ignora versiones inválidas en la lista", () => {
    expect(hayNueva("1.0.0", ["invalida", "1.0.1", "tambien-invalida"])).toBe("1.0.1")
  })

  it("devuelve null para lista vacía", () => {
    expect(hayNueva("1.0.0", [])).toBeNull()
  })

  it("maneja versiones con etiquetas", () => {
    expect(hayNueva("1.0.0-alpha.1", ["1.0.0-alpha.2", "1.0.0"])).toBe("1.0.0")
    expect(hayNueva("1.0.0", ["1.0.1-alpha.1"])).toBe("1.0.1-alpha.1")
  })
})