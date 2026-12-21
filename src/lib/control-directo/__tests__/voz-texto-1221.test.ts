// Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)

import { describe, it, expect } from "vitest"
import { limpiarTranscripcion, esPalabraDeParada } from "../voz-texto"

describe("voz-texto-1221", () => {
  it("limpiarTranscripcion quita ruido y marcas", () => {
    expect(limpiarTranscripcion("[ruido] baja ♪ un poco (risas)")).toBe("baja un poco")
    expect(limpiarTranscripcion("[BLANK_AUDIO] <|nospeech|>")).toBe("")
    expect(limpiarTranscripcion("")).toBe("")
  })

  it("esPalabraDeParada reconoce palabras de parada exactas ES/EN", () => {
    expect(esPalabraDeParada("¡Para!")).toBe(true)
    expect(esPalabraDeParada("stop.")).toBe(true)
    expect(esPalabraDeParada("basta")).toBe(true)
    expect(esPalabraDeParada("detente")).toBe(true)
    expect(esPalabraDeParada("alto")).toBe(true)
    expect(esPalabraDeParada("cancel")).toBe(true)

    // No debe ser palabra de parada si va en frase larga
    expect(esPalabraDeParada("para qué sirve esto")).toBe(false)
    expect(esPalabraDeParada("para abrir el archivo")).toBe(false)
    expect(esPalabraDeParada("")).toBe(false)
  })
})
