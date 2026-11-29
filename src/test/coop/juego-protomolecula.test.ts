import { describe, it, expect, beforeEach, afterEach, vi } from "vitest"
import { createJuegoTestHarness, type JuegoHarness, type TestJugadorJuego } from "@/test/harness/juego-harness"
import { caosRed, registrarHarnessCaos, desregistrarHarnessCaos } from "@/test/caos/red"

describe("Juego Protomolécula: sync bajo caos", () => {
  let harness: JuegoHarness

  beforeEach(() => {
    harness = createJuegoTestHarness({ jugadores: 3, escenario: "combate-basico" })
    registrarHarnessCaos(harness)
  })

  afterEach(async () => {
    await caosRed.limpiar()
    await harness.limpiar()
    desregistrarHarnessCaos()
  })

  it("invariantes de posición se mantienen con lag 150ms / loss 5%", async () => {
    const { jugadores } = await harness.iniciar()

    await caosRed.aplicar({ lagMs: 150, lossPct: 5, duplicados: 1 })

    for (const j of jugadores) {
      await j.moverA({ x: Math.random() * 1000, y: Math.random() * 1000 })
    }
    await harness.esperarSync(5000)

    for (const j of jugadores) {
      const estado = await j.leerEstadoCompleto()
      expect(estado.posicion).toBeDefined()
    }

    for (let i = 0; i < jugadores.length; i++) {
      for (let k = i + 1; k < jugadores.length; k++) {
        const diff = await harness.compararEstados(jugadores[i], jugadores[k])
        expect(diff.desync).toBe(false)
        expect(diff.diferencias).toHaveLength(0)
      }
    }
  })

  it("test de mutación: desactivar fix de sync → test falla (desync detectado)", async () => {
    const { jugadores } = await harness.iniciar({ fixSyncActivo: false })

    await jugadores[0].moverA({ x: 1000, y: 1000 })
    await harness.esperarSync(1000)

    const diff = await harness.compararEstados(jugadores[0], jugadores[1])
    expect(diff.desync).toBe(true)
  })
})

describe("Juego Protomolécula: monitor de invariantes (estilo Gothic 3)", () => {
  let harness: JuegoHarness

  beforeEach(() => {
    harness = createJuegoTestHarness({ jugadores: 2, escenario: "exploracion" })
    registrarHarnessCaos(harness)
  })

  afterEach(async () => {
    await harness.limpiar()
    desregistrarHarnessCaos()
  })

  it("comparar estados compartidos en múltiples muestras segundos después", async () => {
    const { jugadores } = await harness.iniciar()

    const muestras: Array<{ t: number; diffs: string[] }> = []

    for (let muestra = 0; muestra < 5; muestra++) {
      await jugadores[0].moverA({ x: muestra * 100, y: muestra * 50 })
      await jugadores[1].moverA({ x: muestra * 100 + 10, y: muestra * 50 + 10 })
      await harness.esperarSync(1000)

      const diff = await harness.compararEstados(jugadores[0], jugadores[1])
      muestras.push({ t: Date.now(), diffs: diff.diferencias })
    }

    const siempreEnSync = muestras.every(m => m.diffs.length === 0)
    expect(siempreEnSync).toBe(true)
  })

  it("auto-test del monitor: romper sync a propósito → debe ser detectado", async () => {
    const { jugadores } = await harness.iniciar()

    await jugadores[0].moverA({ x: 100, y: 100 })
    await harness.esperarSync()

    ;(jugadores[1] as any)._recibirPosicion = vi.fn()

    await jugadores[0].moverA({ x: 200, y: 200 })
    await harness.esperarSync()

    const diff = await harness.compararEstados(jugadores[0], jugadores[1])
    expect(diff.desync).toBe(true)
    expect(diff.diferencias.length).toBeGreaterThan(0)
  })
})

describe("Juego Protomolécula: test de mutación explícito (cada fix tiene su twin)", () => {
  let harnessConFix: JuegoHarness
  let harnessSinFix: JuegoHarness

  beforeEach(() => {
    harnessConFix = createJuegoTestHarness({ jugadores: 2, escenario: "combate-basico" })
    harnessSinFix = createJuegoTestHarness({ jugadores: 2, escenario: "combate-basico" })
    registrarHarnessCaos(harnessConFix)
    registrarHarnessCaos(harnessSinFix)
  })

  afterEach(async () => {
    await harnessConFix.limpiar()
    await harnessSinFix.limpiar()
    desregistrarHarnessCaos()
  })

  it("CON fix: ataque sincronizado no produce desync", async () => {
    const { jugadores } = await harnessConFix.iniciar({ fixSyncActivo: true })

    await jugadores[0].atacarObjetivo(jugadores[1].id)
    await harnessConFix.esperarSync()

    const diff = await harnessConFix.compararEstados(jugadores[0], jugadores[1])
    expect(diff.desync).toBe(false)
  })

  it("SIN fix (mutación): mismo ataque produce desync detectable", async () => {
    const { jugadores } = await harnessSinFix.iniciar({ fixSyncActivo: false })

    await jugadores[0].atacarObjetivo(jugadores[1].id)
    await harnessSinFix.esperarSync()

    const diff = await harnessSinFix.compararEstados(jugadores[0], jugadores[1])
    expect(diff.desync).toBe(true)
  })
})