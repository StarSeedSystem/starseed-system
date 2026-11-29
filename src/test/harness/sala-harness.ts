import { vi } from "vitest"

export interface TestJugadorSala {
  id: string
  estaEnCoop: () => boolean
  obtenerCuentaJugadores: () => number
  leerEstadoCompartido: () => Promise<Record<string, unknown>>
  leerPosicion: () => Promise<{ x: number; y: number }>
  leerPosicionRemota: (id: string) => Promise<{ x: number; y: number }>
  moverA: (pos: { x: number; y: number }) => Promise<void>
  desconectar: () => Promise<void>
  reconectar: () => Promise<void>
  cerrar: () => Promise<void>
  _recibirActualizacion?: (fromId: string, pos: { x: number; y: number }) => void
}

export interface SalaHarness {
  iniciar: () => Promise<{ jugador1: TestJugadorSala; jugador2: TestJugadorSala }>
  esperarSync: (timeout?: number) => Promise<void>
  compararEstados: (a: TestJugadorSala, b: TestJugadorSala) => Promise<{ desync: boolean; diferencias: string[] }>
  limpiar: () => Promise<void>
}

export function createSalaTestHarness(config: { jugadores: number; mapa: string }): SalaHarness {
  const instancias: TestJugadorSala[] = []
  let hostIniciado = false

  const crearJugador = async (index: number): Promise<TestJugadorSala> => {
    const id = `jugador-${index}`
    const estadoLocal = { posicion: { x: 0, y: 0 }, mapa: config.mapa }
    const estadosRemotos = new Map<string, { x: number; y: number }>()
    let conectado = true

    const jugador: TestJugadorSala = {
      id,
      estaEnCoop: () => conectado && instancias.length >= 2,
      obtenerCuentaJugadores: () => instancias.length,
      leerEstadoCompartido: async () => ({
        jugadores: instancias.map((j, i) => ({
          id: j.id,
          posicion: i === index ? estadoLocal.posicion : estadosRemotos.get(j.id) || { x: 0, y: 0 },
        })),
        mapa: config.mapa,
      }),
      leerPosicion: async () => estadoLocal.posicion,
      leerPosicionRemota: async (targetId: string) => estadosRemotos.get(targetId) || { x: 0, y: 0 },
      moverA: async (pos: { x: number; y: number }) => {
        estadoLocal.posicion = pos
        if (hostIniciado) {
          for (const inst of instancias) {
            if (inst.id !== id) {
              await new Promise(r => setTimeout(r, 10))
              inst._recibirActualizacion?.(id, pos)
            }
          }
        }
      },
      desconectar: async () => {
        conectado = false
      },
      reconectar: async () => {
        conectado = true
        await new Promise(r => setTimeout(r, 50))
      },
      cerrar: async () => {
        conectado = false
      },
      _recibirActualizacion: (fromId: string, pos: { x: number; y: number }) => {
        estadosRemotos.set(fromId, pos)
      },
    }

    return jugador
  }

  return {
    async iniciar() {
      for (let i = 0; i < config.jugadores; i++) {
        const instancia = await crearJugador(i)
        if (i === 0) hostIniciado = true
        instancias.push(instancia)
      }
      await new Promise(r => setTimeout(r, 100))
      return { jugador1: instancias[0], jugador2: instancias[1] }
    },

    async esperarSync(timeout = 3000) {
      await new Promise(r => setTimeout(r, Math.min(100, timeout)))
    },

    async compararEstados(a: TestJugadorSala, b: TestJugadorSala) {
      const [ea, eb] = await Promise.all([a.leerEstadoCompartido(), b.leerEstadoCompartido()])
      const jsonA = JSON.stringify(ea)
      const jsonB = JSON.stringify(eb)
      return {
        desync: jsonA !== jsonB,
        diferencias: jsonA !== jsonB ? [`Estado A: ${jsonA}`, `Estado B: ${jsonB}`] : [],
      }
    },

    async limpiar() {
      await Promise.all(instancias.map(i => i.cerrar()))
      instancias.length = 0
      hostIniciado = false
    },
  }
}

export function createSalaTestHarnessConMutacion(config: { jugadores: number; mapa: string; fixSyncActivo: boolean }): SalaHarness {
  const baseHarness = createSalaTestHarness({ jugadores: config.jugadores, mapa: config.mapa })
  const originalIniciar = baseHarness.iniciar

  return {
    ...baseHarness,
    async iniciar() {
      const resultado = await originalIniciar()
      if (!config.fixSyncActivo) {
        ;(resultado.jugador2 as any)._recibirActualizacion = vi.fn()
      }
      return resultado
    },
  }
}