import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { createSalaTestHarness, createSalaTestHarnessConMutacion, type SalaHarness, type TestJugadorSala } from "@/test/harness/sala-harness"

describe("Sala cooperativa: estado compartido", () => {
  let harness: SalaHarness

  beforeEach(() => {
    harness = createSalaTestHarness({ jugadores: 2, mapa: "sala-base" })
  })

  afterEach(async () => {
    await harness.limpiar()
  })

  it("dos jugadores ven el mismo estado inicial", async () => {
    const { jugador1, jugador2 } = await harness.iniciar()

    expect(jugador1.estaEnCoop()).toBe(true)
    expect(jugador2.estaEnCoop()).toBe(true)
    expect(jugador1.obtenerCuentaJugadores()).toBe(2)

    const estado1 = await jugador1.leerEstadoCompartido()
    const estado2 = await jugador2.leerEstadoCompartido()
    expect(estado1).toEqual(estado2)
  })

  it("acciones de un jugador se reflejan en el otro", async () => {
    const { jugador1, jugador2 } = await harness.iniciar()

    await jugador1.moverA({ x: 100, y: 200 })
    await harness.esperarSync()

    const pos1 = await jugador1.leerPosicion()
    const pos2 = await jugador2.leerPosicionRemota(jugador1.id)
    expect(pos1).toEqual(pos2)
  })

  it("reconexión mantiene estado compartido", async () => {
    const { jugador1, jugador2 } = await harness.iniciar()
    await jugador1.moverA({ x: 50, y: 50 })
    await harness.esperarSync()

    await jugador1.desconectar()
    await jugador1.reconectar()
    await harness.esperarSync()

    const pos = await jugador2.leerPosicionRemota(jugador1.id)
    expect(pos).toEqual({ x: 50, y: 50 })
  })
})

describe("Sala cooperativa: test de mutación (fix de sync)", () => {
  let harness: SalaHarness

  beforeEach(() => {
    harness = createSalaTestHarnessConMutacion({ jugadores: 2, mapa: "sala-base", fixSyncActivo: false })
  })

  afterEach(async () => {
    await harness.limpiar()
  })

  it("test de mutación: con fix desactivado detecta desync", async () => {
    const { jugador1, jugador2 } = await harness.iniciar()

    await jugador1.moverA({ x: 1000, y: 1000 })
    await harness.esperarSync(1000)

    const diff = await harness.compararEstados(jugador1, jugador2)
    expect(diff.desync).toBe(true)
  })

  it("test gemelo: con fix activado no hay desync", async () => {
    const harnessConFix = createSalaTestHarnessConMutacion({ jugadores: 2, mapa: "sala-base", fixSyncActivo: true })

    try {
      const { jugador1, jugador2 } = await harnessConFix.iniciar()

      await jugador1.moverA({ x: 1000, y: 1000 })
      await harnessConFix.esperarSync(1000)

      const diff = await harnessConFix.compararEstados(jugador1, jugador2)
      expect(diff.desync).toBe(false)
    } finally {
      await harnessConFix.limpiar()
    }
  })
})