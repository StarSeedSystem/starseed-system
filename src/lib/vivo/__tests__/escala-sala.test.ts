import { describe, it, expect } from "vitest"
import {
  MAX_HABLANTES,
  MAX_CON_VIDEO,
  type Participante,
  modoDeSala,
  textoModo,
  asignarRoles,
  darLaPalabra,
  levantarMano,
  manosLevantadas,
} from "../escala-sala"

const crearParticipante = (id: string, rol: "habla" | "mira" = "mira", conVideo = false): Participante => ({
  id,
  rol,
  conVideo,
})

describe("escala-sala", () => {
  it("define MAX_HABLANTES = 4", () => {
    expect(MAX_HABLANTES).toBe(4)
  })

  it("define MAX_CON_VIDEO = 8", () => {
    expect(MAX_CON_VIDEO).toBe(8)
  })

  it("modoDeSala: ≤8 es reunion", () => {
    expect(modoDeSala(8)).toBe("reunion")
    expect(modoDeSala(7)).toBe("reunion")
    expect(modoDeSala(1)).toBe("reunion")
  })

  it("modoDeSala: >8 es evento", () => {
    expect(modoDeSala(9)).toBe("evento")
    expect(modoDeSala(20)).toBe("evento")
  })

  it("textoModo: reunion cuenta", () => {
    expect(textoModo(6)).toBe("Reunión de 6.")
    expect(textoModo(8)).toBe("Reunión de 8.")
  })

  it("textoModo: evento con tope de 4 hablantes", () => {
    expect(textoModo(10)).toBe("Evento: hablan 4, el resto mira.")
    expect(textoModo(20)).toBe("Evento: hablan 4, el resto mira.")
  })

  describe("asignarRoles", () => {
    it("en reunion, anfitrión empieza hablando", () => {
      const ps: Participante[] = [
        crearParticipante("a"), crearParticipante("b"),
      ]
      const result = asignarRoles(ps, "a")
      expect(result.find(p => p.id === "a")?.rol).toBe("habla")
      expect(result.find(p => p.id === "b")?.rol).toBe("mira")
    })

    it("en reunion con >1, solo anfitrión habla inicialmente", () => {
      const ps: Participante[] = [
        crearParticipante("a"), crearParticipante("b"),
        crearParticipante("c"), crearParticipante("d"),
        crearParticipante("e"),
      ]
      const result = asignarRoles(ps, "a")
      expect(result.find(p => p.id === "a")?.rol).toBe("habla")
      expect(result.filter(p => p.id !== "a" && p.rol === "habla").length).toBe(0)
    })

    it("en evento, anfitrión y 3 primeros hablantes conservan rol", () => {
      const ps: Participante[] = [
        crearParticipante("a"), crearParticipante("b"),
        crearParticipante("c"), crearParticipante("d"),
        crearParticipante("e"), crearParticipante("f"),
        crearParticipante("g"), crearParticipante("h"),
        crearParticipante("i"),
      ]
      const result = asignarRoles(ps, "a")
      const hablan = result.filter(p => p.rol === "habla")
      expect(hablan.map(p => p.id)).toEqual(["a", "b", "c", "d"])
    })

    it("en evento, sobrantes pasan a mira por orden inverso de llegada", () => {
      const ps: Participante[] = [
        crearParticipante("a"), crearParticipante("b"),
        crearParticipante("c"), crearParticipante("d"),
        crearParticipante("e"), crearParticipante("f"),
        crearParticipante("g"),
      ]
      const result = asignarRoles(ps, "a")
      expect(result.find(p => p.id === "e")?.rol).toBe("mira")
    })

    it("en reunion, todos pueden hablar (no hay tope de 4)", () => {
      const ps: Participante[] = [
        crearParticipante("a"),
      ]
      const result = asignarRoles(ps, "a")
      expect(result[0].rol).toBe("habla")
    })

    it("conVideo solo para quienes hablan y ≤ MAX_CON_VIDEO", () => {
      const ps: Participante[] = [
        crearParticipante("a"), crearParticipante("b"),
        crearParticipante("c"), crearParticipante("d"),
        crearParticipante("e"),
      ]
      const result = asignarRoles(ps, "a")
      const conVideo = result.filter(p => p.conVideo)
      expect(conVideo.length).toBeLessThanOrEqual(MAX_CON_VIDEO)
      expect(conVideo.every(p => p.rol === "habla")).toBe(true)
    })

    it("no muta la entrada", () => {
      const ps: Participante[] = [crearParticipante("a"), crearParticipante("b")]
      const copia = JSON.stringify(ps)
      asignarRoles(ps, "a")
      expect(JSON.stringify(ps)).toBe(copia)
    })
  })

  describe("darLaPalabra", () => {
    it("añade habla si hay < 4 hablantes", () => {
      const ps: Participante[] = [
        crearParticipante("a", "habla"),
        crearParticipante("b", "mira"),
      ]
      const result = darLaPalabra(ps, "b", "a")
      expect(result.ps.find(p => p.id === "b")?.rol).toBe("habla")
    })

    it("el más antiguo cede al nuevo cuando hay 4 hablantes", () => {
      const ps: Participante[] = [
        crearParticipante("a", "habla"),
        crearParticipante("b", "habla"),
        crearParticipante("c", "habla"),
        crearParticipante("d", "habla"),
        crearParticipante("e", "mira"),
      ]
      const result = darLaPalabra(ps, "e", "x")
      expect(result.cedeA).toBe("a")
    })

    it("el anfitrión nunca cede", () => {
      const ps: Participante[] = [
        crearParticipante("a", "habla"),
        crearParticipante("b", "habla"),
        crearParticipante("c", "habla"),
        crearParticipante("d", "habla"),
        crearParticipante("e", "mira"),
      ]
      const result = darLaPalabra(ps, "e", "a")
      expect(result.cedeA).toBe("b")
    })

    it("no muta la entrada", () => {
      const ps: Participante[] = [crearParticipante("a", "habla")]
      const copia = JSON.stringify(ps)
      darLaPalabra(ps, "b", "x")
      expect(JSON.stringify(ps)).toBe(copia)
    })
  })

  describe("levantarMano y manosLevantadas", () => {
    it("levantarMano establece número de mano", () => {
      const ps: Participante[] = [crearParticipante("a")]
      const result = levantarMano(ps, "a", 5)
      expect(result[0].levantoMano).toBe(5)
    })

    it("manosLevantadas devuelve IDs en orden de llegada", () => {
      const ps: Participante[] = [
        crearParticipante("a"),
        crearParticipante("b"),
      ]
      const conMano = [
        { ...ps[0], levantoMano: 10 },
        { ...ps[1], levantoMano: 5 },
      ]
      expect(manosLevantadas(conMano)).toEqual(["b", "a"])
    })
  })
})