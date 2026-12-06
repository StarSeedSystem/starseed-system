import { describe, it, expect } from "vitest"
import { RESERVA_FRACCION, disponibleParaGastar, puedeLanzar, ordenarPorHolgura, type EstadoCuota } from "./reserva-cuota"

describe("reserva-cuota", () => {
  describe("disponibleParaGastar", () => {
    it("calcula holgura normal por encima de la reserva", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 50 }
      expect(disponibleParaGastar(estado)).toBe(30)
    })

    it("devuelve 0 cuando el uso está justo en la reserva", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 80 }
      expect(disponibleParaGastar(estado)).toBe(0)
    })

    it("devuelve 0 cuando el uso ya pasó la reserva", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 90 }
      expect(disponibleParaGastar(estado)).toBe(0)
    })

    it("usa reserva personalizada", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 50 }
      expect(disponibleParaGastar(estado, 0.1)).toBe(40)
    })

    it("lanza RangeError si limite no es mayor que 0", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 0, usado: 0 }
      expect(() => disponibleParaGastar(estado)).toThrow(RangeError)
    })

    it("lanza RangeError si usado es negativo", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: -1 }
      expect(() => disponibleParaGastar(estado)).toThrow(RangeError)
    })

    it("lanza RangeError si reserva no está entre 0 y 1", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 50 }
      expect(() => disponibleParaGastar(estado, 1.5)).toThrow(RangeError)
      expect(() => disponibleParaGastar(estado, -0.1)).toThrow(RangeError)
    })
  })

  describe("puedeLanzar", () => {
    it("permite lanzar cuando el coste cabe en la holgura", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 50 }
      const resultado = puedeLanzar(estado, 20)
      expect(resultado.permitido).toBe(true)
      expect(resultado.motivo).toBe("")
    })

    it("no permite lanzar cuando el coste se comería la reserva", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 50 }
      const resultado = puedeLanzar(estado, 40)
      expect(resultado.permitido).toBe(false)
      expect(resultado.motivo).toContain("reserva")
    })

    it("usa reserva personalizada", () => {
      const estado: EstadoCuota = { modelo: "modelo-a", limite: 100, usado: 50 }
      const resultado = puedeLanzar(estado, 35, 0.1)
      expect(resultado.permitido).toBe(true)
    })
  })

  describe("ordenarPorHolgura", () => {
    it("ordena de más a menos disponible relativo al límite", () => {
      const estados: EstadoCuota[] = [
        { modelo: "b", limite: 100, usado: 80 },
        { modelo: "a", limite: 100, usado: 50 },
        { modelo: "c", limite: 100, usado: 90 },
      ]
      const ordenado = ordenarPorHolgura(estados)
      expect(ordenado.map(e => e.modelo)).toEqual(["a", "b", "c"])
    })

    it("desempata por nombre de modelo", () => {
      const estados: EstadoCuota[] = [
        { modelo: "b", limite: 100, usado: 50 },
        { modelo: "a", limite: 100, usado: 50 },
      ]
      const ordenado = ordenarPorHolgura(estados)
      expect(ordenado.map(e => e.modelo)).toEqual(["a", "b"])
    })

    it("no modifica el arreglo original", () => {
      const estados: EstadoCuota[] = [
        { modelo: "b", limite: 100, usado: 80 },
        { modelo: "a", limite: 100, usado: 50 },
      ]
      const original = [...estados]
      ordenarPorHolgura(estados)
      expect(estados).toEqual(original)
    })
  })
})