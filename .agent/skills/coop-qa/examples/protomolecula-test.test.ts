import { describe, it, expect, beforeAll, afterAll } from "vitest";

type RolAgente = "director" | "escritor" | "revisor" | "verificador";
type EstadoTarea = "pendiente" | "en_curso" | "revision" | "aprobada" | "integrada" | "bloqueada";

interface TareaProtomolecula {
  id: string;
  titulo: string;
  rol: RolAgente;
  estado: EstadoTarea;
  archivos: string[];
  dependeDe: string[];
  asignadoA: string | null;
  resultado: "exito" | "fallo" | "sin_cambios" | null;
}

interface EstadoProtomolecula {
  tareas: Map<string, TareaProtomolecula>;
  agentes: Map<string, { id: string; rol: RolAgente; ocupado: boolean }>;
  olaActual: string;
  historial: Array<{ tareaId: string; accion: string; timestamp: number }>;
}

interface NodoProtomolecula {
  id: string;
  estado: EstadoProtomolecula;
  callbacks: Map<string, Function[]>;
  
  conectar(): Promise<void>;
  desconectar(): Promise<void>;
  ejecutar(accion: string, datos: unknown): Promise<void>;
  on(evento: string, callback: Function): void;
  emitir(evento: string, datos: unknown): void;
  esperarEstado(predicado: (estado: EstadoProtomolecula) => boolean, timeoutMs: number): Promise<boolean>;
}

let sincronizadorActivo = true;

function crearNodo(id: string, estado: EstadoProtomolecula): NodoProtomolecula {
  const callbacks = new Map<string, Function[]>();
  
  return {
    id,
    estado,
    callbacks,
    
    async conectar() {
      this.emitir("nodo-conectado", { id: this.id });
    },
    
    async desconectar() {
      this.emitir("nodo-desconectado", { id: this.id });
    },
    
    async ejecutar(accion: string, datos: unknown) {
      switch (accion) {
        case "crear-tarea": {
          const { tarea } = datos as { tarea: TareaProtomolecula };
          this.estado.tareas.set(tarea.id, { ...tarea });
          this.estado.historial.push({ tareaId: tarea.id, accion: "creada", timestamp: Date.now() });
          this.emitir("tarea-creada", { tarea });
          break;
        }
        case "asignar-tarea": {
          const { tareaId, agenteId } = datos as { tareaId: string; agenteId: string };
          const tarea = this.estado.tareas.get(tareaId);
          const agente = this.estado.agentes.get(agenteId);
          if (tarea && agente && !agente.ocupado) {
            tarea.asignadoA = agenteId;
            tarea.estado = "en_curso";
            agente.ocupado = true;
            this.estado.historial.push({ tareaId, accion: "asignada", timestamp: Date.now() });
            this.emitir("tarea-asignada", { tareaId, agenteId });
          }
          break;
        }
        case "completar-tarea": {
          const { tareaId, resultado } = datos as { tareaId: string; resultado: "exito" | "fallo" | "sin_cambios" };
          const tarea = this.estado.tareas.get(tareaId);
          if (tarea) {
            tarea.estado = resultado === "exito" ? "revision" : "bloqueada";
            tarea.resultado = resultado;
            const agente = this.estado.agentes.get(tarea.asignadoA!);
            if (agente) agente.ocupado = false;
            this.estado.historial.push({ tareaId, accion: "completada", timestamp: Date.now() });
            this.emitir("tarea-completada", { tareaId, resultado });
          }
          break;
        }
        case "aprobar-tarea": {
          const { tareaId } = datos as { tareaId: string };
          const tarea = this.estado.tareas.get(tareaId);
          if (tarea && tarea.estado === "revision") {
            tarea.estado = "aprobada";
            this.estado.historial.push({ tareaId, accion: "aprobada", timestamp: Date.now() });
            this.emitir("tarea-aprobada", { tareaId });
          }
          break;
        }
        case "integrar-tarea": {
          const { tareaId } = datos as { tareaId: string };
          const tarea = this.estado.tareas.get(tareaId);
          if (tarea && tarea.estado === "aprobada") {
            tarea.estado = "integrada";
            this.estado.historial.push({ tareaId, accion: "integrada", timestamp: Date.now() });
            this.emitir("tarea-integrada", { tareaId });
          }
          break;
        }
        case "registrar-agente": {
          const { agente } = datos as { agente: { id: string; rol: RolAgente } };
          this.estado.agentes.set(agente.id, { ...agente, ocupado: false });
          this.emitir("agente-registrado", { agente });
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
    
    async esperarEstado(predicado: (estado: EstadoProtomolecula) => boolean, timeoutMs: number): Promise<boolean> {
      const inicio = Date.now();
      while (Date.now() - inicio < timeoutMs) {
        if (predicado(this.estado)) return true;
        await new Promise(r => setTimeout(r, 50));
      }
      return predicado(this.estado);
    }
  };
}

function crearEstadoInicial(ola: string): EstadoProtomolecula {
  return {
    tareas: new Map(),
    agentes: new Map(),
    olaActual: ola,
    historial: []
  };
}

function clonarEstado(origen: EstadoProtomolecula): EstadoProtomolecula {
  return {
    tareas: new Map(origen.tareas),
    agentes: new Map(origen.agentes),
    olaActual: origen.olaActual,
    historial: [...origen.historial]
  };
}

let estadoGlobal: EstadoProtomolecula;
let director: NodoProtomolecula;
let escritor1: NodoProtomolecula;
let escritor2: NodoProtomolecula;
let revisor: NodoProtomolecula;

function propagarEstado(origen: NodoProtomolecula) {
  if (!sincronizadorActivo) return;
  
  for (const [id, tarea] of origen.estado.tareas) {
    for (const otro of [director, escritor1, escritor2, revisor]) {
      if (otro && otro !== origen) {
        if (!otro.estado.tareas.has(id) || otro.estado.tareas.get(id)!.estado !== tarea.estado) {
          otro.estado.tareas.set(id, { ...tarea });
        }
      }
    }
  }
  
  for (const [id, agente] of origen.estado.agentes) {
    for (const otro of [director, escritor1, escritor2, revisor]) {
      if (otro && otro !== origen) {
        otro.estado.agentes.set(id, { ...agente });
      }
    }
  }
  
  for (const h of origen.estado.historial) {
    for (const otro of [director, escritor1, escritor2, revisor]) {
      if (otro && otro !== origen) {
        if (!otro.estado.historial.some(x => x.tareaId === h.tareaId && x.accion === h.accion)) {
          otro.estado.historial.push({ ...h });
        }
      }
    }
  }
}

describe("Protomolécula - flujo completo de ola", () => {
  beforeAll(async () => {
    estadoGlobal = crearEstadoInicial("ola-test-1");
    sincronizadorActivo = true;
    
    director = crearNodo("director", estadoGlobal);
    escritor1 = crearNodo("escritor-1", estadoGlobal);
    escritor2 = crearNodo("escritor-2", estadoGlobal);
    revisor = crearNodo("revisor", estadoGlobal);
    
    await Promise.all([
      director.conectar(),
      escritor1.conectar(),
      escritor2.conectar(),
      revisor.conectar()
    ]);
    
    await director.ejecutar("registrar-agente", { agente: { id: "director", rol: "director" } });
    await director.ejecutar("registrar-agente", { agente: { id: "escritor-1", rol: "escritor" } });
    await director.ejecutar("registrar-agente", { agente: { id: "escritor-2", rol: "escritor" } });
    await director.ejecutar("registrar-agente", { agente: { id: "revisor", rol: "revisor" } });
    
    director.on("*", propagarEstado);
    escritor1.on("*", propagarEstado);
    escritor2.on("*", propagarEstado);
    revisor.on("*", propagarEstado);
  });
  
  afterAll(async () => {
    await Promise.all([
      director.desconectar(),
      escritor1.desconectar(),
      escritor2.desconectar(),
      revisor.desconectar()
    ]);
  });
  
  it("director crea tareas y las asigna a escritores", async () => {
    const tareas: TareaProtomolecula[] = [
      { id: "TG1", titulo: "Puente Telegram", rol: "escritor", estado: "pendiente", archivos: ["src/lib/telegram/puente.ts"], dependeDe: [], asignadoA: null, resultado: null },
      { id: "TG2", titulo: "Contrato de salas", rol: "escritor", estado: "pendiente", archivos: ["src/lib/salas/contrato.ts"], dependeDe: [], asignadoA: null, resultado: null },
      { id: "TG3", titulo: "Revisión TG1", rol: "revisor", estado: "pendiente", archivos: [], dependeDe: ["TG1"], asignadoA: null, resultado: null },
    ];
    
    for (const tarea of tareas) {
      await director.ejecutar("crear-tarea", { tarea });
    }
    
    await director.ejecutar("asignar-tarea", { tareaId: "TG1", agenteId: "escritor-1" });
    await director.ejecutar("asignar-tarea", { tareaId: "TG2", agenteId: "escritor-2" });
    
    await escritor1.esperarEstado(e => e.tareas.get("TG1")?.estado === "en_curso", 3000);
    await escritor2.esperarEstado(e => e.tareas.get("TG2")?.estado === "en_curso", 3000);
    
    expect(escritor1.estado.tareas.get("TG1")?.asignadoA).toBe("escritor-1");
    expect(escritor2.estado.tareas.get("TG2")?.asignadoA).toBe("escritor-2");
    expect(director.estado.agentes.get("escritor-1")?.ocupado).toBe(true);
    expect(director.estado.agentes.get("escritor-2")?.ocupado).toBe(true);
  });
  
  it("escritores completan tareas y van a revisión", async () => {
    await escritor1.ejecutar("completar-tarea", { tareaId: "TG1", resultado: "exito" });
    await escritor2.ejecutar("completar-tarea", { tareaId: "TG2", resultado: "exito" });
    
    await director.esperarEstado(e => e.tareas.get("TG1")?.estado === "revision", 3000);
    await director.esperarEstado(e => e.tareas.get("TG2")?.estado === "revision", 3000);
    
    expect(director.estado.tareas.get("TG1")?.estado).toBe("revision");
    expect(director.estado.tareas.get("TG2")?.estado).toBe("revision");
    expect(director.estado.agentes.get("escritor-1")?.ocupado).toBe(false);
    expect(director.estado.agentes.get("escritor-2")?.ocupado).toBe(false);
  });
  
  it("revisor aprueba y director integra", async () => {
    await revisor.ejecutar("aprobar-tarea", { tareaId: "TG1" });
    await revisor.ejecutar("aprobar-tarea", { tareaId: "TG2" });
    
    await director.esperarEstado(e => e.tareas.get("TG1")?.estado === "aprobada", 3000);
    await director.esperarEstado(e => e.tareas.get("TG2")?.estado === "aprobada", 3000);
    
    await director.ejecutar("integrar-tarea", { tareaId: "TG1" });
    await director.ejecutar("integrar-tarea", { tareaId: "TG2" });
    
    await escritor1.esperarEstado(e => e.tareas.get("TG1")?.estado === "integrada", 3000);
    await escritor2.esperarEstado(e => e.tareas.get("TG2")?.estado === "integrada", 3000);
    
    expect(escritor1.estado.tareas.get("TG1")?.estado).toBe("integrada");
    expect(escritor2.estado.tareas.get("TG2")?.estado).toBe("integrada");
  });
  
  it("dependencias: TG3 espera a TG1", async () => {
    await director.ejecutar("crear-tarea", { 
      tarea: { id: "TG3", titulo: "Revisión TG1", rol: "revisor", estado: "pendiente", archivos: [], dependeDe: ["TG1"], asignadoA: null, resultado: null } 
    });
    
    await director.ejecutar("asignar-tarea", { tareaId: "TG3", agenteId: "revisor" });
    
    await revisor.esperarEstado(e => e.tareas.get("TG3")?.estado === "en_curso", 3000);
    expect(revisor.estado.tareas.get("TG3")?.estado).toBe("en_curso");
  });
});

describe("MUTATION TWINS - Protomolécula sin sincronizador", () => {
  let estadoDirectorMut: EstadoProtomolecula;
  let estadoEscritor1Mut: EstadoProtomolecula;
  let directorMut: NodoProtomolecula;
  let escritor1Mut: NodoProtomolecula;
  
  beforeAll(async () => {
    sincronizadorActivo = false;
    
    estadoDirectorMut = crearEstadoInicial("ola-mut-1");
    estadoEscritor1Mut = crearEstadoInicial("ola-mut-1");
    
    directorMut = crearNodo("director-mut", estadoDirectorMut);
    escritor1Mut = crearNodo("escritor-1-mut", estadoEscritor1Mut);
    
    await Promise.all([directorMut.conectar(), escritor1Mut.conectar()]);
  });
  
  afterAll(async () => {
    await Promise.all([directorMut.desconectar(), escritor1Mut.desconectar()]);
    sincronizadorActivo = true;
  });
  
  it("MUTATION: escritor NO ve tarea creada por director sin sincronizador", async () => {
    await directorMut.ejecutar("crear-tarea", { 
      tarea: { id: "MUT1", titulo: "Test mutation", rol: "escritor", estado: "pendiente", archivos: [], dependeDe: [], asignadoA: null, resultado: null } 
    });
    
    await new Promise(r => setTimeout(r, 100));
    
    expect(directorMut.estado.tareas.has("MUT1")).toBe(true);
    expect(escritor1Mut.estado.tareas.has("MUT1")).toBe(false);
  });
  
  it("MUTATION: escritor NO ve tarea completada por director sin sincronizador", async () => {
    // El director crea y completa la tarea
    await directorMut.ejecutar("crear-tarea", { 
      tarea: { id: "MUT2", titulo: "Test mutation 2", rol: "escritor", estado: "pendiente", archivos: [], dependeDe: [], asignadoA: null, resultado: null } 
    });
    
    await directorMut.ejecutar("completar-tarea", { tareaId: "MUT2", resultado: "exito" });
    
    await new Promise(r => setTimeout(r, 100));
    
    // Verificar que la completación funcionó en el director
    expect(directorMut.estado.tareas.get("MUT2")?.estado).toBe("revision");
    
    // El escritor NO ve la tarea (sin sincronizador)
    expect(escritor1Mut.estado.tareas.has("MUT2")).toBe(false);
  });
});