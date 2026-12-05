import { describe, it, expect } from "vitest"
import { planificarSiguiente, haySolape, Franja, Planificacion } from "./cadencia-pruebas"

describe("haySolape", () => {
  it("devuelve false para intervalos disjuntos", () => {
    const a: Franja = { neurone: "test1", inicioMs: 0, finMs: 100 }
    const b: Franja = { neurone: "test2", inicioMs: 100, finMs: 200 }
    expect(haySolape(a, b)).toBe(false)
  })

  it("devuelve true para intervalos cruzados", () => {
    const a: Franja = { neurone: "test1", inicioMs: 50, finMs: 150 }
    const b: Franja = { neurone: "test2", inicioMs: 100, finMs: 200 }
    expect(haySolape(a, b)).toBe(true)
  })

  it("devuelve false cuando solo se tocan los extremos", () => {
    const a: Franja = { neurone: "test1", inicioMs: 0, finMs: 100 }
    const b: Franja = { neurone: "test2", inicioMs: 100, finMs: 200 }
    expect(haySolape(a, b)).toBe(false)
  })
})

describe("planificarSiguiente", () => {
  it("lanza cuando candidata está libre (sin franjas ni conflicto)", () => {
    const esquema: Planificacion = planificarSiguiente(1000, [])
    expect(esquema.lanzarEnMs).toBe(1000)
    expect(esquema.esperaMs).toBe(0)
    expect(esquema.conflicto).toBeNull()
  })

  it("lanza cuando candidata está libre y muy alejada", () => {
    const franjas: readonly Franja[] = [
      { neurone: "neuronA", inicioMs: 100000, finMs: 150000 }
    ]
    const esquema: Planificacion = planificarSiguiente(1000, franjas)
    expect(esquema.lanzarEnMs).toBe(1000)
    expect(esquema.esperaMs).toBe(0)
    expect(esquema.conflicto).toBeNull()
  })

  it("desplaza cuando candidata está dentro de una franja ocupada", () => {
    const franjas: readonly Franja[] = [
      { neurone: "neuronA", inicioMs: 0, finMs: 10000 }
    ]
    const esquema: Planificacion = planificarSiguiente(5000, franjas)
    expect(esquema.lanzarEnMs).toBe(75000)
    expect(esquema.esperaMs).toBe(70000)
    expect(esquema.conflicto).toBe("neuronA")
  })

  it("desplaza cuando candidata está a menos de separación del fin", () => {
    const franjas: readonly Franja[] = [
      { neurone: "neuronA", inicioMs: 0, finMs: 10000 }
    ]
    const esquema: Planificacion = planificarSiguiente(9000, franjas, 65000)
    expect(esquema.lanzarEnMs).toBe(75000)
    expect(esquema.esperaMs).toBe(66000)
    expect(esquema.conflicto).toBe("neuronA")
  })

  it("maneja dos franjas encadenadas", () => {
    const franjas: readonly Franja[] = [
      { neurone: "neuronA", inicioMs: 0, finMs: 10000 },
      { neurone: "neuronB", inicioMs: 10000, finMs: 20000 }
    ]
    const esquema: Planificacion = planificarSiguiente(5000, franjas, 65000)
    expect(esquema.lanzarEnMs).toBe(85000)
    expect(esquema.esperaMs).toBe(80000)
    expect(esquema.conflicto).toBe("neuronB")
  })

  it("lanza RangeError cuando separacion es negativa", () => {
    expect(() => planificarSiguiente(0, [], -1)).toThrow("La separación no puede ser negativa")
  })

  it("lanza RangeError cuando franja tiene finMenor que inicio", () => {
    const franjas: readonly Franja[] = [
      { neurone: "neuronA", inicioMs: 100, finMs: 50 }
    ]
    expect(() => planificarSiguiente(0, franjas)).toThrow("El finMs no puede ser menor que el inicioMs")
  })

  it("no modifica el array de franjas de entrada", () => {
    const franjas: readonly Franja[] = [
      { neurone: "neuronA", inicioMs: 0, finMs: 10000 }
    ]
    const original = JSON.stringify(franjas)
    planificarSiguiente(5000, franjas)
    expect(JSON.stringify(franjas)).toBe(original)
  })
})