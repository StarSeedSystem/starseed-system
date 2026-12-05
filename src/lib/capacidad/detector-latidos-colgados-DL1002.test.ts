import { describe, it, expect } from "vitest"
import { evaluarLatidos, resumirLatidos } from "./detector-latidos-colgados-DL1002"

describe("evaluarLatidos", () => {
  const ahoraMs = 1000000

  it("devuelve 'sin-datos' con lista vacía", () => {
    const r = evaluarLatidos("agente1", [], { ahoraMs })
    expect(r.veredicto).toBe("sin-datos")
    expect(r.evidencia).toBe("Sin latidos recibidos")
  })

  it("devuelve 'terminado' cuando el último estado es 'terminado'", () => {
    const latidos = [{ timestampMs: 999000, bytes: 100, load: 0.1, estado: "terminado" as const }]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs })
    expect(r.veredicto).toBe("terminado")
    expect(r.evidencia).toBe("Proceso terminado correctamente")
  })

  it("detecta 'colgado-por-silencio' cuando supera el umbral", () => {
    const latidos = [{ timestampMs: 700000, bytes: 1000, load: 0.5, estado: "escribiendo" as const }]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs, umbralSilencioMs: 180000 })
    expect(r.veredicto).toBe("colgado-por-silencio")
    expect(r.msSinLatido).toBe(300000)
    expect(r.evidencia).toContain("sin latido desde hace 300000 ms")
  })

  it("detecta 'api-colgada' con bytes quietos y load bajo", () => {
    const latidos = [
      { timestampMs: 999900, bytes: 100, load: 0.1, estado: "escribiendo" as const },
      { timestampMs: 999950, bytes: 100, load: 0.1, estado: "escribiendo" as const },
      { timestampMs: 999990, bytes: 100, load: 0.1, estado: "escribiendo" as const }
    ]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs, loadBajo: 0.2 })
    expect(r.veredicto).toBe("api-colgada")
    expect(r.evidencia).toContain("API colgada")
  })

  it("detecta 'lento-por-carga' con bytes quietos y load alto", () => {
    const latidos = [
      { timestampMs: 999900, bytes: 100, load: 0.8, estado: "escribiendo" as const },
      { timestampMs: 999950, bytes: 100, load: 0.9, estado: "escribiendo" as const },
      { timestampMs: 999990, bytes: 100, load: 0.7, estado: "escribiendo" as const }
    ]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs })
    expect(r.veredicto).toBe("lento-por-carga")
    expect(r.evidencia).toContain("lento por carga")
  })

  it("detecta 'escribiendo' cuando los bytes crecen", () => {
    const latidos = [
      { timestampMs: 999900, bytes: 100, load: 0.5, estado: "escribiendo" as const },
      { timestampMs: 999950, bytes: 500, load: 0.5, estado: "escribiendo" as const },
      { timestampMs: 999990, bytes: 1000, load: 0.5, estado: "escribiendo" as const }
    ]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs })
    expect(r.veredicto).toBe("escribiendo")
    expect(r.evidencia).toContain("escribiendo")
  })

  it("usa umbrales configurables", () => {
    const latidos = [{ timestampMs: 990000, bytes: 100, load: 0.3, estado: "escribiendo" as const }]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs, umbralSilencioMs: 50000, loadBajo: 0.2 })
    expect(r.veredicto).toBe("colgado-por-silencio")
  })

  it("detecta timestamps futuros como 'sin-datos'", () => {
    const latidos = [{ timestampMs: 2000000, bytes: 100, load: 0.5, estado: "escribiendo" as const }]
    const r = evaluarLatidos("agente1", latidos, { ahoraMs })
    expect(r.veredicto).toBe("sin-datos")
  })
})

describe("resumirLatidos", () => {
  const ahoraMs = 1000000

  it("cuenta correctamente los estados", () => {
    const agentes = [
      {
        agenteId: "a1",
        latidos: [{ timestampMs: 999000, bytes: 1000, load: 0.8, estado: "escribiendo" as const }]
      },
      {
        agenteId: "a2",
        latidos: [{ timestampMs: 500000, bytes: 100, load: 0.4, estado: "colgado-por-silencio" as const }]
      },
      {
        agenteId: "a3",
        latidos: [{ timestampMs: 999500, bytes: 100, load: 0.1, estado: "api-colgada" as const }]
      }
    ]
    const r = resumirLatidos(agentes, { ahoraMs })
    expect(r.total).toBe(3)
    expect(r.escribiendo).toContain("a1")
    expect(r.colgados).toContain("a2")
    expect(r.lentos).toContain("a3")
  })
})