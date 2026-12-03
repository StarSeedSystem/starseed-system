export interface EstadoCliente {
  id: string;
  posicion: { x: number; y: number };
  datos: Record<string, unknown>;
}

export interface EstadoCompartido {
  posiciones: Record<string, { x: number; y: number }>;
  mapa: string;
  timestamp: number;
  version: number;
}

export interface ConfigSala {
  mapa: string;
  maxClientes: number;
}

export class SincroniaSala {
  private clientes = new Map<string, EstadoCliente>();
  private estadoCompartido: EstadoCompartido;
  private cerrada = false;
  private listeners = new Set<(estado: EstadoCompartido) => void>();
  private maxClientes: number;

  constructor(config: ConfigSala) {
    this.maxClientes = config.maxClientes;
    this.estadoCompartido = {
      posiciones: {},
      mapa: config.mapa,
      timestamp: Date.now(),
      version: 0,
    };
  }

  get clientesSize(): number {
    return this.clientes.size;
  }

  get clientesMap(): Map<string, EstadoCliente> {
    return this.clientes;
  }

  get estadoCompartidoActual(): EstadoCompartido {
    return { ...this.estadoCompartido };
  }

  conectar(clienteId: string): void {
    if (this.cerrada) throw new Error("Sala cerrada");
    if (this.clientes.size >= this.maxClientes) {
      throw new Error("Sala llena");
    }
    this.clientes.set(clienteId, {
      id: clienteId,
      posicion: { x: 0, y: 0 },
      datos: {},
    });
    this.actualizarEstadoCompartido();
  }

  desconectar(clienteId: string): void {
    this.clientes.delete(clienteId);
    delete this.estadoCompartido.posiciones[clienteId];
    this.actualizarEstadoCompartido();
  }

  aplicarEntrada(clienteId: string, accion: string, payload: unknown): void {
    if (this.cerrada) throw new Error("Sala cerrada");
    const cliente = this.clientes.get(clienteId);
    if (!cliente) throw new Error(`Cliente ${clienteId} no conectado`);

    switch (accion) {
      case "mover": {
        const { x, y } = payload as { x: number; y: number };
        cliente.posicion = { x, y };
        this.estadoCompartido.posiciones[clienteId] = { x, y };
        this.actualizarEstadoCompartido();
        break;
      }
      case "datos": {
        cliente.datos = { ...cliente.datos, ...(payload as Record<string, unknown>) };
        this.actualizarEstadoCompartido();
        break;
      }
      default:
        throw new Error(`Acción desconocida: ${accion}`);
    }
  }

  obtenerEstadoCompartido(): EstadoCompartido {
    return { ...this.estadoCompartido };
  }

  obtenerEstadoCliente(clienteId: string): EstadoCliente | undefined {
    return this.clientes.get(clienteId);
  }

  private actualizarEstadoCompartido(): void {
    this.estadoCompartido = {
      ...this.estadoCompartido,
      timestamp: Date.now(),
      version: this.estadoCompartido.version + 1,
    };
    this.listeners.forEach((l) => l(this.estadoCompartido));
  }

  suscribir(listener: (estado: EstadoCompartido) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  cerrar(): void {
    this.cerrada = true;
    this.clientes.clear();
    this.estadoCompartido.posiciones = {};
    this.listeners.clear();
  }
}

export function crearSala(config: ConfigSala): SincroniaSala {
  return new SincroniaSala(config);
}