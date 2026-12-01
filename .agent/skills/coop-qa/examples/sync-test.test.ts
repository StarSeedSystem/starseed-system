import { describe, it, expect, beforeAll, afterAll } from "vitest";

type TipoEstado = "presencia" | "documento" | "cursor" | "seleccion" | "configuracion";

interface EstadoSincronizado {
  tipo: TipoEstado;
  clave: string;
  valor: unknown;
  version: number;
  origen: string;
  timestamp: number;
}

interface ClienteSync {
  id: string;
  estadoLocal: Map<string, EstadoSincronizado>;
  estadoRemoto: Map<string, EstadoSincronizado>;
  pendientes: Map<string, EstadoSincronizado>;
  conectado: boolean;
  callbacks: Map<string, Function[]>;
  
  conectar(): Promise<void>;
  desconectar(): Promise<void>;
  escribir(tipo: TipoEstado, clave: string, valor: unknown): Promise<void>;
  leer(tipo: TipoEstado, clave: string): EstadoSincronizado | undefined;
  on(evento: string, callback: Function): void;
  emitir(evento: string, datos: unknown): void;
  esperarSincronizado(clave: string, versionEsperada: number, timeoutMs: number): Promise<boolean>;
  getVersion(clave: string): number;
}

function crearClienteSync(id: string): ClienteSync {
  const estadoLocal = new Map<string, EstadoSincronizado>();
  const estadoRemoto = new Map<string, EstadoSincronizado>();
  const pendientes = new Map<string, EstadoSincronizado>();
  const callbacks = new Map<string, Function[]>();
  let conectado = false;
  let versionGlobal = 0;
  
  function claveCompuesta(tipo: TipoEstado, clave: string): string {
    return `${tipo}:${clave}`;
  }
  
  return {
    id,
    estadoLocal,
    estadoRemoto,
    pendientes,
    conectado: false,
    callbacks,
    
    async conectar() {
      conectado = true;
      this.emitir("conectado", { id: this.id });
    },
    
    async desconectar() {
      conectado = false;
      this.emitir("desconectado", { id: this.id });
    },
    
    async escribir(tipo: TipoEstado, clave: string, valor: unknown) {
      if (!conectado) throw new Error("Cliente no conectado");
      
      const k = claveCompuesta(tipo, clave);
      versionGlobal++;
      
      const entrada: EstadoSincronizado = {
        tipo,
        clave,
        valor,
        version: versionGlobal,
        origen: this.id,
        timestamp: Date.now()
      };
      
      this.estadoLocal.set(k, entrada);
      this.pendientes.set(k, entrada);
      this.emitir("escrito-local", { entrada });
    },
    
    leer(tipo: TipoEstado, clave: string) {
      const k = claveCompuesta(tipo, clave);
      return this.estadoLocal.get(k) || this.estadoRemoto.get(k);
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
    
    async esperarSincronizado(clave: string, versionEsperada: number, timeoutMs: number): Promise<boolean> {
      const inicio = Date.now();
      while (Date.now() - inicio < timeoutMs) {
        const entrada = this.estadoRemoto.get(clave) || this.estadoLocal.get(clave);
        if (entrada && entrada.version >= versionEsperada) return true;
        await new Promise(r => setTimeout(r, 50));
      }
      const entrada = this.estadoRemoto.get(clave) || this.estadoLocal.get(clave);
      return entrada !== undefined && entrada.version >= versionEsperada;
    },
    
    getVersion(clave: string): number {
      const entrada = this.estadoLocal.get(clave) || this.estadoRemoto.get(clave);
      return entrada?.version || 0;
    },
    
    recibirRemoto(entrada: EstadoSincronizado) {
      const k = claveCompuesta(entrada.tipo, entrada.clave);
      const actual = this.estadoRemoto.get(k);
      if (!actual || entrada.version > actual.version) {
        this.estadoRemoto.set(k, entrada);
        this.emitir("actualizacion-remota", { entrada });
      }
    },
    
    confirmarEnviado(clave: string) {
      this.pendientes.delete(clave);
    }
  };
}

let clienteA: ClienteSync;
let clienteB: ClienteSync;
let clienteC: ClienteSync;
let sincronizadorActivo = true;

function propagarSync(origen: ClienteSync, entrada: EstadoSincronizado) {
  if (!sincronizadorActivo) return;
  
  for (const destino of [clienteA, clienteB, clienteC]) {
    if (destino && destino !== origen && destino.conectado) {
      destino.recibirRemoto(entrada);
    }
  }
  
  origen.confirmarEnviado(`${entrada.tipo}:${entrada.clave}`);
}

describe("Sincronización de estado compartido", () => {
  beforeAll(async () => {
    sincronizadorActivo = true;
    
    clienteA = crearClienteSync("A");
    clienteB = crearClienteSync("B");
    clienteC = crearClienteSync("C");
    
    await Promise.all([clienteA.conectar(), clienteB.conectar(), clienteC.conectar()]);
    
    clienteA.on("escrito-local", ({ entrada }) => propagarSync(clienteA, entrada));
    clienteB.on("escrito-local", ({ entrada }) => propagarSync(clienteB, entrada));
    clienteC.on("escrito-local", ({ entrada }) => propagarSync(clienteC, entrada));
  });
  
  afterAll(async () => {
    await Promise.all([clienteA.desconectar(), clienteB.desconectar(), clienteC.desconectar()]);
  });
  
  it("escritura de presencia se sincroniza en todos los clientes", async () => {
    await clienteA.escribir("presencia", "usuario-1", { 
      nombre: "Ana", 
      estado: "activo", 
      ultimaVez: Date.now() 
    });
    
    await clienteB.esperarSincronizado("presencia:usuario-1", 1, 2000);
    await clienteC.esperarSincronizado("presencia:usuario-1", 1, 2000);
    
    const estadoB = clienteB.leer("presencia", "usuario-1");
    const estadoC = clienteC.leer("presencia", "usuario-1");
    
    expect(estadoB).toBeDefined();
    expect(estadoC).toBeDefined();
    expect(estadoB!.valor).toEqual({ nombre: "Ana", estado: "activo", ultimaVez: expect.any(Number) });
    expect(estadoC!.valor).toEqual({ nombre: "Ana", estado: "activo", ultimaVez: expect.any(Number) });
    expect(estadoB!.version).toBe(1);
    expect(estadoC!.version).toBe(1);
  });
  
  it("escrituras concurrentes: gana la de mayor versión", async () => {
    await clienteA.escribir("documento", "doc-1", { contenido: "versión A", autor: "A" });
    await new Promise(r => setTimeout(r, 50));
    
    await clienteB.escribir("documento", "doc-1", { contenido: "versión B", autor: "B" });
    await new Promise(r => setTimeout(r, 50));
    
    await clienteC.escribir("documento", "doc-1", { contenido: "versión C", autor: "C" });
    
    await clienteA.esperarSincronizado("documento:doc-1", 3, 2000);
    await clienteB.esperarSincronizado("documento:doc-1", 3, 2000);
    await clienteC.esperarSincronizado("documento:doc-1", 3, 2000);
    
    const finalA = clienteA.leer("documento", "doc-1");
    const finalB = clienteB.leer("documento", "doc-1");
    const finalC = clienteC.leer("documento", "doc-1");
    
    expect(finalA!.version).toBe(3);
    expect(finalB!.version).toBe(3);
    expect(finalC!.version).toBe(3);
    
    expect(finalA!.valor).toEqual(finalB!.valor);
    expect(finalB!.valor).toEqual(finalC!.valor);
  });
  
  it("cursor y selección se sincronizan independientemente", async () => {
    await Promise.all([
      clienteA.escribir("cursor", "doc-1", { posicion: 100, longitud: 0 }),
      clienteB.escribir("seleccion", "doc-1", { inicio: 50, fin: 75 })
    ]);
    
    await clienteC.esperarSincronizado("cursor:doc-1", 1, 2000);
    await clienteC.esperarSincronizado("seleccion:doc-1", 1, 2000);
    
    const cursorC = clienteC.leer("cursor", "doc-1");
    const seleccionC = clienteC.leer("seleccion", "doc-1");
    
    expect(cursorC).toBeDefined();
    expect(seleccionC).toBeDefined();
    expect(cursorC!.valor).toEqual({ posicion: 100, longitud: 0 });
    expect(seleccionC!.valor).toEqual({ inicio: 50, fin: 75 });
  });
  
  it("reconexión: cliente recupera estado al conectar", async () => {
    await clienteA.escribir("configuracion", "tema", { modo: "oscuro", fuente: "Inter" });
    await clienteB.esperarSincronizado("configuracion:tema", 1, 2000);
    
    await clienteC.desconectar();
    await new Promise(r => setTimeout(r, 50));
    
    await clienteA.escribir("configuracion", "tema", { modo: "claro", fuente: "Inter" });
    await clienteB.esperarSincronizado("configuracion:tema", 2, 2000);
    
    await clienteC.conectar();
    
    const estadoC = clienteC.leer("configuracion", "tema");
    expect(estadoC).toBeDefined();
    expect(estadoC!.version).toBe(2);
    expect(estadoC!.valor).toEqual({ modo: "claro", fuente: "Inter" });
  });
});

describe("MUTATION TWINS - Sincronización sin propagación", () => {
  beforeAll(async () => {
    sincronizadorActivo = false;
    
    clienteA = crearClienteSync("A-mut");
    clienteB = crearClienteSync("B-mut");
    
    await Promise.all([clienteA.conectar(), clienteB.conectar()]);
  });
  
  afterAll(async () => {
    await Promise.all([clienteA.desconectar(), clienteB.desconectar()]);
    sincronizadorActivo = true;
  });
  
  it("MUTATION: escritura NO llega al otro cliente sin sincronizador", async () => {
    await clienteA.escribir("presencia", "user-mut", { nombre: "Test", estado: "activo" });
    
    await new Promise(r => setTimeout(r, 100));
    
    const estadoB = clienteB.leer("presencia", "user-mut");
    expect(estadoB).toBeUndefined();
    
    const versionA = clienteA.getVersion("presencia:user-mut");
    const versionB = clienteB.getVersion("presencia:user-mut");
    
    expect(versionA).toBe(1);
    expect(versionB).toBe(0);
  });
  
  it("MUTATION: versiones divergentes sin sincronizador", async () => {
    await clienteA.escribir("documento", "doc-mut", { v: 1 });
    await clienteB.escribir("documento", "doc-mut", { v: 2 });
    
    await new Promise(r => setTimeout(r, 100));
    
    expect(clienteA.getVersion("documento:doc-mut")).toBe(1);
    expect(clienteB.getVersion("documento:doc-mut")).toBe(1);
    
    const valorA = clienteA.leer("documento", "doc-mut");
    const valorB = clienteB.leer("documento", "doc-mut");
    
    expect(valorA!.valor).toEqual({ v: 1 });
    expect(valorB!.valor).toEqual({ v: 2 });
  });
});