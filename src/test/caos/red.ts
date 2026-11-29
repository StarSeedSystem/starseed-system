export interface CaosConfig {
  lagMs: number
  lossPct: number
  duplicados: number
}

let harnessGlobal: { _configurarCaos: (cfg: CaosConfig) => void; _limpiarCaos: () => void } | null = null

export function registrarHarnessCaos(harness: { _configurarCaos: (cfg: CaosConfig) => void; _limpiarCaos: () => void }) {
  harnessGlobal = harness
}

export function desregistrarHarnessCaos() {
  harnessGlobal = null
}

export const caosRed = {
  async aplicar(config: CaosConfig) {
    if (harnessGlobal) {
      harnessGlobal._configurarCaos(config)
    } else {
      console.warn("[caosRed] No hay harness registrado para aplicar caos")
    }
  },

  async limpiar() {
    if (harnessGlobal) {
      harnessGlobal._limpiarCaos()
    }
  },

  async conCaos<T>(config: CaosConfig, fn: () => Promise<T>): Promise<T> {
    await this.aplicar(config)
    try {
      return await fn()
    } finally {
      await this.limpiar()
    }
  },
}

export function createCaosProxy(fetchImpl: typeof fetch = globalThis.fetch): typeof fetch {
  let config: CaosConfig | null = null

  const proxyFn = async (input: RequestInfo | URL, init?: RequestInit) => {
    const currentConfig = config
    if (!currentConfig) {
      return fetchImpl(input, init)
    }

    const url = input instanceof Request ? input.url : String(input)

    if (Math.random() * 100 < currentConfig.lossPct) {
      throw new Error(`Simulated packet loss for ${url}`)
    }

    const delay = currentConfig.lagMs + Math.random() * 20
    await new Promise(r => setTimeout(r, delay))

    const response = await fetchImpl(input, init)

    if (currentConfig.duplicados > 0 && Math.random() < 0.1) {
      setTimeout(() => fetchImpl(input, init), delay)
    }

    return response
  }

  proxyFn.setConfig = (cfg: CaosConfig | null) => { config = cfg }
  return proxyFn
}

export function createWebSocketCaos(
  WebSocketImpl: typeof WebSocket = globalThis.WebSocket
): typeof WebSocket {
  let config: CaosConfig | null = null

  class WebSocketCaos extends WebSocketImpl {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols)
      if (!config) return

      const originalOnMessage = this.onmessage
      this.onmessage = (event: MessageEvent) => {
        if (Math.random() * 100 < (config?.lossPct || 0)) {
          return
        }
        originalOnMessage?.call(this, event)
      }
    }

    static setCaosConfig(cfg: CaosConfig | null) {
      config = cfg
    }
  }

  return WebSocketCaos
}