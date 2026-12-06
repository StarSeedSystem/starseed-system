import { describe, it, expect } from "vitest"
import {
  iniciarCronometro,
  detenerCronometro,
  verificarLimetasMemoria,
  generarReporteTiempo,
} from "./modulo-tiempo-ejecucion-TMP1202"

describe("modulo-tiempo-ejecucion-TMP1202", () => {
  it("inicia y detiene el cronometro correctamente", () => {
    const crono = iniciarCronometro(100)
    expect(crono.inicio).toBeTypeOf("number")
    expect(crono.memoriaMaximaMB).toBe(100)

    const detenido = detenerCronometro(crono, 200)
    expect(detenido.fin).toBeTypeOf("number")
    expect(detenido.duracionMs).toBeTypeOf("number")
    expect(detenido.duracionMs).toBeGreaterThanOrEqual(0)
    expect(detenido.memoriaMaximaMB).toBe(200)
    expect(detenido.memoriaPromedioMB).toBe(150)
  })

  it("verifica limites de memoria para los tres estados de salud", () => {
    const umbral = 100
    const saludable = verificarLimetasMemoria(80, umbral)
    expect(saludable.estado).toBe("saludable")
    expect(saludable.prioridad).toBe("baja")

    const advertencia = verificarLimetasMemoria(120, umbral)
    expect(advertencia.estado).toBe("advertencia")
    expect(advertencia.prioridad).toBe("media")

    const critico = verificarLimetasMemoria(160, umbral)
    expect(critico.estado).toBe("critico")
    expect(critico.prioridad).toBe("alta")
  })

  it("genera reporte de tiempo con recomendaciones adecuadas", () => {
    const crono = {
      inicio: Date.now() - 1000,
      fin: Date.now(),
      duracionMs: 1000,
      memoriaMaximaMB: 300,
      memoriaPromedioMB: 200,
    }
    const reporte = generarReporteTiempo(crono)
    expect(reporte.duracionMs).toBe(1000)
    expect(reporte.memoriaMaximaMB).toBe(300)
    expect(reporte.recomendaciones.length).toBeGreaterThan(0)
  })
})
