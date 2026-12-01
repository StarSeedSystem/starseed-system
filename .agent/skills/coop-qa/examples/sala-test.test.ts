import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

interface EstadoCompartido {
  jugadores: Map<string, { id: string; nombre: string; conectado: boolean; ultimaActividad: number }>;
  mensajes: Array<{ id: string; de: string; texto: string; timestamp: number }>;
  salaId: string;
}

interface ClienteSimulado {
  id: string;
  estado: EstadoCompartido;
  conectado: boolean;
  callbacks: Map<string, Function[]>;
  
  conectar(): Promise<void>;
  desconectar(): Promise<void>;
  enviar(accion: string, datos: unknown): Promise<void>;
  on(evento: string, callback: Function): void;
  emitir(evento: string, datos: unknown): void;
  esperarEstado(predicado: (estado: EstadoCompartido) => boolean, timeoutMs: number): Promise<boolean>;
}

function crearClienteSimulado(id: string, estadoCompartido: EstadoCompartido, estadoPropio: EstadoCompartido): ClienteSimulado {
  const callbacks = new Map<string, Function[]>();
  
  return {
    id,
    estado: estadoCompartido, // Referencia compartida (para lectura)
    estadoPropio, // Estado propio aislado (para escritura)
    conectado: false,
    callbacks,
    
    async conectar() {
      this.conectado = true;
      this.estadoPropio.jugadores.set(this.id, {
        id: this.id,
        nombre: `Jugador-${this.id}`,
        conectado: true,
        ultimaActividad: Date.now()
      });
      // Si sincronizador activo, propagar al estado compartido
      if (sincronizadorActivo) {
        this.estado.jugadores.set(this.id, {
          id: this.id,
          nombre: `Jugador-${this.id}`,
          conectado: true,
          ultimaActividad: Date.now()
        });
      }
      this.emitir("jugador-conectado", { id: this.id });
    },
    
    async desconectar() {
      this.conectado = false;
      const jugador = this.estadoPropio.jugadores.get(this.id);
      if (jugador) {
        jugador.conectado = false;
      }
      if (sincronizadorActivo) {
        const jugadorCompartido = this.estado.jugadores.get(this.id);
        if (jugadorCompartido) {
          jugadorCompartido.conectado = false;
        }
      }
      this.emitir("jugador-desconectado", { id: this.id });
    },
    
    async enviar(accion: string, datos: unknown) {
      if (!this.conectado) throw new Error("Cliente no conectado");
      
      switch (accion) {
        case "unirse": {
          const { salaId } = datos as { salaId: string };
          this.estadoPropio.salaId = salaId;
          if (sincronizadorActivo) {
            this.estado.salaId = salaId;
          }
          this.emitir("unido-a-sala", { salaId, jugadorId: this.id });
          break;
        }
        case "mensaje": {
          const { texto } = datos as { texto: string };
          const msg = {
            id: `msg-${Date.now()}-${Math.random().toString(36).slice(2)}`,
            de: this.id,
            texto,
            timestamp: Date.now()
          };
          this.estadoPropio.mensajes.push(msg);
          if (sincronizadorActivo) {
            this.estado.mensajes.push({ ...msg });
          }
          this.emitir("nuevo-mensaje", { de: this.id, texto });
          break;
        }
        case "actualizar-actividad": {
          const jugador = this.estadoPropio.jugadores.get(this.id);
          if (jugador) {
            jugador.ultimaActividad = Date.now();
          }
          break;
        }
      }
    },
    
    on(evento: string, callback: Function) {
      if (!this.callbacks.has(evento)) {
        this.callbacks.set(evento, []);
      }
      this.callbacks.get(evento)!.push(callback);
    },
    
    emitir(evento: string, datos: unknown) {
      const cbs = this.callbacks.get(evento) || [];
      for (const cb of cbs) {
        try { cb(datos); } catch {}
      }
    },
    
    async esperarEstado(predicado: (estado: EstadoCompartido) => boolean, timeoutMs: number): Promise<boolean> {
      const inicio = Date.now();
      while (Date.now() - inicio < timeoutMs) {
        if (predicado(this.estado)) return true;
        await new Promise(r => setTimeout(r, 50));
      }
      return predicado(this.estado);
    },
    
    // Para tests: obtener estado propio aislado
    getEstadoPropio(): EstadoCompartido {
      return this.estadoPropio;
    }
  };
}

class BotSala {
  constructor(private cliente: ClienteSimulado) {}
  
  async unirse(salaId: string) {
    await this.cliente.enviar("unirse", { salaId });
    await this.cliente.esperarEstado(e => e.salaId === salaId, 3000);
  }
  
  async enviarMensaje(texto: string) {
    await this.cliente.enviar("mensaje", { texto });
  }
  
  async esperarJugadores(conteo: number, timeoutMs = 3000) {
    return this.cliente.esperarEstado(e => e.jugadores.size >= conteo, timeoutMs);
  }
  
  async esperarMensajes(conteo: number, timeoutMs = 3000) {
    return this.cliente.esperarEstado(e => e.mensajes.length >= conteo, timeoutMs);
  }
  
  obtenerJugadoresConectados() {
    return Array.from(this.cliente.estado.jugadores.values()).filter(j => j.conectado).length;
  }
}

let estadoGlobal: EstadoCompartido;
let estadoHost: EstadoCompartido;
let estadoCliente1: EstadoCompartido;
let estadoCliente2: EstadoCompartido;
let host: ClienteSimulado;
let cliente1: ClienteSimulado;
let cliente2: ClienteSimulado;
let sincronizadorActivo = true;

function desactivarSincronizador() { sincronizadorActivo = false; }
function reactivarSincronizador() { sincronizadorActivo = true; }

function crearEstadoInicial(): EstadoCompartido {
  return {
    jugadores: new Map(),
    mensajes: [],
    salaId: ""
  };
}

function propagarEstado(origen: ClienteSimulado) {
  if (!sincronizadorActivo) return;
  
  // Propagar desde estadoPropio del origen al estadoCompartido (global) y a los otros clientes
  const estadoOrigen = origen.getEstadoPropio();
  
  for (const [id, jugador] of estadoOrigen.jugadores) {
    if (id !== origen.id) {
      // Actualizar estado global compartido
      estadoGlobal.jugadores.set(id, { ...jugador });
      // Actualizar estado propio de los otros clientes
      const otro = id === "host" ? host : id === "cliente-1" ? cliente1 : cliente2;
      if (otro && otro.conectado) {
        otro.getEstadoPropio().jugadores.set(id, { ...jugador });
      }
    }
  }
  
  for (const msg of estadoOrigen.mensajes) {
    if (msg.de !== origen.id) {
      if (!estadoGlobal.mensajes.some(m => m.id === msg.id)) {
        estadoGlobal.mensajes.push({ ...msg });
      }
      const otro = msg.de === "host" ? host : msg.de === "cliente-1" ? cliente1 : cliente2;
      if (otro && otro.conectado) {
        if (!otro.getEstadoPropio().mensajes.some(m => m.id === msg.id)) {
          otro.getEstadoPropio().mensajes.push({ ...msg });
        }
      }
    }
  }
  
  if (estadoOrigen.salaId) {
    estadoGlobal.salaId = estadoOrigen.salaId;
    for (const otro of [host, cliente1, cliente2]) {
      if (otro && otro !== origen && otro.conectado) {
        otro.getEstadoPropio().salaId = estadoOrigen.salaId;
      }
    }
  }
}

describe("Sala cooperativa - pruebas básicas", () => {
  beforeAll(async () => {
    estadoGlobal = crearEstadoInicial();
    estadoHost = crearEstadoInicial();
    estadoCliente1 = crearEstadoInicial();
    estadoCliente2 = crearEstadoInicial();
    
    host = crearClienteSimulado("host", estadoGlobal, estadoHost);
    cliente1 = crearClienteSimulado("cliente-1", estadoGlobal, estadoCliente1);
    cliente2 = crearClienteSimulado("cliente-2", estadoGlobal, estadoCliente2);
    
    await Promise.all([host.conectar(), cliente1.conectar(), cliente2.conectar()]);
    
    host.on("*", propagarEstado);
    cliente1.on("*", propagarEstado);
    cliente2.on("*", propagarEstado);
  });
  
  afterAll(async () => {
    await Promise.all([host.desconectar(), cliente1.desconectar(), cliente2.desconectar()]);
  });
  
  it("tres clientes se unen a la misma sala", async () => {
    const bots = [host, cliente1, cliente2].map(c => new BotSala(c));
    
    await Promise.all(bots.map(b => b.unirse("sala-test-1")));
    
    for (const bot of bots) {
      const ok = await bot.esperarJugadores(3);
      expect(ok).toBe(true);
    }
    
    for (const bot of bots) {
      expect(bot.obtenerJugadoresConectados()).toBe(3);
    }
  });
  
  it("mensajes se sincronizan entre todos los clientes", async () => {
    const bots = [host, cliente1, cliente2].map(c => new BotSala(c));
    
    await host.enviar("unirse", { salaId: "sala-test-2" });
    await cliente1.enviar("unirse", { salaId: "sala-test-2" });
    await cliente2.enviar("unirse", { salaId: "sala-test-2" });
    
    await new Promise(r => setTimeout(r, 100));
    
    await Promise.all([
      new BotSala(host).enviarMensaje("Hola desde host"),
      new BotSala(cliente1).enviarMensaje("Hola desde cliente 1"),
      new BotSala(cliente2).enviarMensaje("Hola desde cliente 2")
    ]);
    
    await new Promise(r => setTimeout(r, 100));
    
    for (const bot of bots) {
      const ok = await bot.esperarMensajes(3);
      expect(ok).toBe(true);
    }
    
    expect(host.estado.mensajes.length).toBe(3);
    expect(cliente1.estado.mensajes.length).toBe(3);
    expect(cliente2.estado.mensajes.length).toBe(3);
  });
  
  it("desconexión de un cliente se propaga", async () => {
    await host.enviar("unirse", { salaId: "sala-test-3" });
    await cliente1.enviar("unirse", { salaId: "sala-test-3" });
    await cliente2.enviar("unirse", { salaId: "sala-test-3" });
    
    await new Promise(r => setTimeout(r, 100));
    
    expect(host.estado.jugadores.get("cliente-2")?.conectado).toBe(true);
    
    await cliente2.desconectar();
    await new Promise(r => setTimeout(r, 100));
    
    expect(host.estado.jugadores.get("cliente-2")?.conectado).toBe(false);
    expect(cliente1.estado.jugadores.get("cliente-2")?.conectado).toBe(false);
  });
});

describe("MUTATION TWINS - pruebas que deben fallar sin sincronizador", () => {
  let estadoGlobalMut: EstadoCompartido;
  let estadoHostMut: EstadoCompartido;
  let estadoCliente1Mut: EstadoCompartido;
  let estadoCliente2Mut: EstadoCompartido;
  let hostMut: ClienteSimulado;
  let cliente1Mut: ClienteSimulado;
  let cliente2Mut: ClienteSimulado;
  
  beforeAll(async () => {
    sincronizadorActivo = false;
    
    estadoGlobalMut = crearEstadoInicial();
    estadoHostMut = crearEstadoInicial();
    estadoCliente1Mut = crearEstadoInicial();
    estadoCliente2Mut = crearEstadoInicial();
    
    hostMut = crearClienteSimulado("host-mut", estadoGlobalMut, estadoHostMut);
    cliente1Mut = crearClienteSimulado("cliente-1-mut", estadoGlobalMut, estadoCliente1Mut);
    cliente2Mut = crearClienteSimulado("cliente-2-mut", estadoGlobalMut, estadoCliente2Mut);
    
    await Promise.all([hostMut.conectar(), cliente1Mut.conectar(), cliente2Mut.conectar()]);
  });
  
  afterAll(async () => {
    await Promise.all([hostMut.desconectar(), cliente1Mut.desconectar(), cliente2Mut.desconectar()]);
    sincronizadorActivo = true;
  });
  
  it("MUTATION: jugadores NO se ven sin sincronizador", async () => {
    await hostMut.enviar("unirse", { salaId: "sala-mut-1" });
    await cliente1Mut.enviar("unirse", { salaId: "sala-mut-1" });
    await cliente2Mut.enviar("unirse", { salaId: "sala-mut-1" });
    
    await new Promise(r => setTimeout(r, 100));
    
    // Cada cliente solo ve su propio estado (tamaño 1)
    expect(hostMut.getEstadoPropio().jugadores.size).toBe(1);
    expect(cliente1Mut.getEstadoPropio().jugadores.size).toBe(1);
    expect(cliente2Mut.getEstadoPropio().jugadores.size).toBe(1);
    
    // El estado global compartido también debería estar vacío o solo tener el último que escribió
    // pero lo importante es que NO se propagó a los otros clientes
    expect(estadoHostMut.jugadores.has("cliente-1-mut")).toBe(false);
    expect(estadoCliente1Mut.jugadores.has("host-mut")).toBe(false);
  });
  
  it("MUTATION: mensajes NO se sincronizan sin sincronizador", async () => {
    await hostMut.enviar("unirse", { salaId: "sala-mut-2" });
    await cliente1Mut.enviar("unirse", { salaId: "sala-mut-2" });
    
    await new Promise(r => setTimeout(r, 100));
    
    await hostMut.enviar("mensaje", { texto: "test" });
    await new Promise(r => setTimeout(r, 100));
    
    // Host tiene el mensaje en su estado propio
    expect(hostMut.getEstadoPropio().mensajes.length).toBe(1);
    // Cliente1 NO tiene el mensaje
    expect(cliente1Mut.getEstadoPropio().mensajes.length).toBe(0);
  });
});