import { vi } from "vitest"

export interface TestJugadorJuego {
  id: string
  vida: number
  posicion: { x: number; y: number }
  estaVivo: () => boolean
  atacarObjetivo: (targetId: string) => Promise<void>
  moverA: (pos: { x: number; y: number }) => Promise<void>
  leerEstadoCompleto: () => Promise<{ vida: number; posicion: { x: number; y: number }; vivo: boolean }>
  leerEstadoCompartido: () => Promise<{ jugadores: Array<{ id: string; vida: number; posicion: { x: number; y: number }; vivo: boolean }> }>
  cerrar: () => Promise<void>
  _recibirDanio: (cantidad: number) => void
  _recibirPosicion: (fromId: string, pos: { x: number; y: number }) => void
  _recibirVida: (fromId: string, vida: number, vivo: boolean) => void
}

export interface JuegoHarness {
  iniciar: (config?: { fixSyncActivo?: boolean }) => Promise<{ jugadores: TestJugadorJuego[] }>
  esperarSync: (timeout?: number) => Promise<void>
  compararEstados: (a: TestJugadorJuego, b: TestJugadorJuego) => Promise<{ desync: boolean; diferencias: string[] }>
  limpiar: () => Promise<void>
  _configurarCaos: (cfg: { lagMs: number; lossPct: number; duplicados: number }) => void
  _limpiarCaos: () => void
}

export function createJuegoTestHarness(config: { jugadores: number; escenario: string }): JuegoHarness {
  const instancias: TestJugadorJuego[] = []
  let fixSyncActivo = true
  let caosActivo = false
  let lagMs = 0
  let lossPct = 0

  const crearJugador = (index: number): TestJugadorJuego => {
    const id = `jugador-${index}`
    const estado = {
      vida: 100,
      posicion: { x: index * 100, y: index * 100 },
      vivo: true,
    }
    const posicionesRemotas = new Map<string, { x: number; y: number }>()
    const vidasRemotas = new Map<string, number>()
    const vivosRemotos = new Map<string, boolean>()

    return {
      id,
      get vida() { return estado.vida },
      get posicion() { return estado.posicion },
      estaVivo: () => estado.vivo,
      atacarObjetivo: async (targetId: string) => {
        const target = instancias.find(j => j.id === targetId)
        if (target && target.estaVivo()) {
          const danio = 10
          if (fixSyncActivo && !caosActivo) {
            target._recibirDanio(danio)
          } else if (caosActivo && Math.random() * 100 < lossPct) {
            return
          } else {
            target._recibirDanio(danio)
          }
        }
      },
      moverA: async (pos: { x: number; y: number }) => {
        estado.posicion = pos
        if (fixSyncActivo) {
          for (const inst of instancias) {
            if (inst.id !== id) {
              inst._recibirPosicion(id, pos)
            }
          }
        }
      },
      leerEstadoCompleto: async () => ({
        vida: estado.vida,
        posicion: estado.posicion,
        vivo: estado.vivo,
      }),
      leerEstadoCompartido: async () => ({
        jugadores: instancias.map(j => ({
          id: j.id,
          vida: j.id === id ? estado.vida : (vidasRemotas.get(j.id) ?? 100),
          posicion: j.id === id ? estado.posicion : (posicionesRemotas.get(j.id) ?? { x: 0, y: 0 }),
          vivo: j.id === id ? estado.vivo : (vivosRemotos.get(j.id) ?? true),
        })),
      }),
      cerrar: async () => {
        estado.vivo = false
      },
      _recibirDanio: (cantidad: number) => {
        const eraVivo = estado.vivo
        estado.vida = Math.max(0, estado.vida - cantidad)
        estado.vivo = estado.vida > 0
        if (fixSyncActivo && (eraVivo !== estado.vivo || cantidad > 0)) {
          for (const inst of instancias) {
            if (inst.id !== id) {
              inst._recibirVida(id, estado.vida, estado.vivo)
            }
          }
        }
      },
      _recibirPosicion: (fromId: string, pos: { x: number; y: number }) => {
        posicionesRemotas.set(fromId, pos)
      },
      _recibirVida: (fromId: string, vida: number, vivo: boolean) => {
        vidasRemotas.set(fromId, vida)
        vivosRemotos.set(fromId, vivo)
      },
    }
  }

  const harness: JuegoHarness = {
    async iniciar(overrideConfig = {}) {
      fixSyncActivo = overrideConfig.fixSyncActivo ?? true
      for (let i = 0; i < config.jugadores; i++) {
        instancias.push(crearJugador(i))
      }
      if (fixSyncActivo) {
        for (const inst of instancias) {
          for (const other of instancias) {
            if (other.id !== inst.id) {
              other._recibirPosicion(inst.id, inst.posicion)
            }
          }
        }
      }
      await new Promise(r => setTimeout(r, 50))
      return { jugadores: instancias }
    },

    async esperarSync(timeout = 3000) {
      const delay = caosActivo ? lagMs + 50 : 50
      await new Promise(r => setTimeout(r, Math.min(delay, timeout)))
    },

    async compararEstados(a: TestJugadorJuego, b: TestJugadorJuego) {
      const [ea, eb] = await Promise.all([a.leerEstadoCompartido(), b.leerEstadoCompartido()])
      const diffs: string[] = []
      const mapaA = new Map(ea.jugadores.map(j => [j.id, j]))
      const mapaB = new Map(eb.jugadores.map(j => [j.id, j]))
      for (const [id, ja] of mapaA) {
        const jb = mapaB.get(id)
        if (!jb) {
          diffs.push(`jugador ${id} falta en B`)
          continue
        }
        if (ja.vida !== jb.vida) diffs.push(`vida ${id}: ${ja.vida} vs ${jb.vida}`)
        if (ja.posicion.x !== jb.posicion.x || ja.posicion.y !== jb.posicion.y) {
          diffs.push(`pos ${id}: ${JSON.stringify(ja.posicion)} vs ${JSON.stringify(jb.posicion)}`)
        }
        if (ja.vivo !== jb.vivo) diffs.push(`vivo ${id}: ${ja.vivo} vs ${jb.vivo}`)
      }
      for (const [id] of mapaB) {
        if (!mapaA.has(id)) {
          diffs.push(`jugador ${id} falta en A`)
        }
      }
      return { desync: diffs.length > 0, diferencias: diffs }
    },

    async limpiar() {
      await Promise.all(instancias.map(i => i.cerrar()))
      instancias.length = 0
      caosActivo = false
      lagMs = 0
      lossPct = 0
    },

    _configurarCaos: (cfg: { lagMs: number; lossPct: number; duplicados: number }) => {
      caosActivo = true
      lagMs = cfg.lagMs
      lossPct = cfg.lossPct
    },

    _limpiarCaos: () => {
      caosActivo = false
      lagMs = 0
      lossPct = 0
    },
  }

  return harness
}