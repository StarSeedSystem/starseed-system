import type { Observador } from "../alcance";
import type { Nodo, Arista, Grafo4D } from "../modelo";
import type { Fuente } from "./tipos";

export type NivelProceso = "genesis" | "poligenesis" | "metagenesis";

export type EstadoProceso = "en_marcha" | "esperando" | "pausado" | "fallando" | "sin_dato";

export type TipoPaso = "leer" | "escribir" | "probar" | "revisar" | "integrar";

export interface ProcesoData {
  id: string;
  nivel: NivelProceso;
  titulo: string;
  estado: EstadoProceso;
  director: string;
  agentes: AgenteData[];
  pasos: PasoData[];
  dependencias: string[];
  t_inicio: number;
  t_actualizacion: number;
}

export interface AgenteData {
  id: string;
  nombre: string;
  modelo: string;
  medio: string;
  estado: EstadoProceso;
  tiempoSegundos: number;
  pasosActuales: TipoPaso[];
  fallos: FalloData[];
}

export interface PasoData {
  tipo: TipoPaso;
  estado: EstadoProceso;
  agenteId: string;
  t_inicio: number;
  t_fin: number | null;
  resultado: "exito" | "fallo" | "en_curso" | "sin_dato";
}

export interface FalloData {
  paso: TipoPaso;
  motivo: string;
  t: number;
  agenteId: string;
}

export interface RelevoData {
  de: string;
  a: string;
  t: number;
  medio: string;
  modelo: string;
}

function generarId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function modeloAleatorio(): string {
  const modelos = [
    "nvidia/nemotron-3-ultra",
    "xkiro/claude-3.5-sonnet",
    "aihubmix/gpt-4o",
    "free/llama-3.1-70b",
    "nim/minimax-m3.1",
  ];
  return modelos[Math.floor(Math.random() * modelos.length)];
}

function medioAleatorio(): string {
  const medios = ["hermes", "claude", "terminal", "mando", "cron", "opencode"];
  return medios[Math.floor(Math.random() * medios.length)];
}

function estadoAleatorio(): EstadoProceso {
  const estados: EstadoProceso[] = ["en_marcha", "esperando", "pausado", "fallando", "sin_dato"];
  return estados[Math.floor(Math.random() * estados.length)];
}

export function crearProcesosGenesis(): ProcesoData[] {
  const ahora = Date.now();
  return [
    {
      id: "genesis-enjambre-1",
      nivel: "genesis",
      titulo: "Enjambre Genesis - Ola activa",
      estado: "en_marcha",
      director: "Orquestador Genesis",
      agentes: [
        {
          id: "agente-1",
          nombre: "Escritor Genesis",
          modelo: modeloAleatorio(),
          medio: medioAleatorio(),
          estado: "en_marcha",
          tiempoSegundos: 1200,
          pasosActuales: ["escribir"],
          fallos: [],
        },
        {
          id: "agente-2",
          nombre: "Revisor Genesis",
          modelo: modeloAleatorio(),
          medio: medioAleatorio(),
          estado: "esperando",
          tiempoSegundos: 300,
          pasosActuales: [],
          fallos: [],
        },
      ],
      pasos: [
        { tipo: "leer", estado: "en_marcha", agenteId: "agente-1", t_inicio: ahora - 1800000, t_fin: null, resultado: "en_curso" },
        { tipo: "escribir", estado: "en_marcha", agenteId: "agente-1", t_inicio: ahora - 1200000, t_fin: null, resultado: "en_curso" },
        { tipo: "probar", estado: "esperando", agenteId: "agente-2", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "revisar", estado: "esperando", agenteId: "agente-2", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "integrar", estado: "esperando", agenteId: "agente-2", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
      ],
      dependencias: [],
      t_inicio: ahora - 1800000,
      t_actualizacion: ahora,
    },
    {
      id: "genesis-sueno-1",
      nivel: "genesis",
      titulo: "Sueños profundos - Análisis nocturno",
      estado: "pausado",
      director: "Astraura",
      agentes: [
        {
          id: "agente-3",
          nombre: "Analista Sueños",
          modelo: "nvidia/nemotron-3-ultra",
          medio: "mando",
          estado: "pausado",
          tiempoSegundos: 0,
          pasosActuales: [],
          fallos: [],
        },
      ],
      pasos: [
        { tipo: "leer", estado: "en_marcha", agenteId: "agente-3", t_inicio: ahora - 86400000, t_fin: ahora - 82800000, resultado: "exito" },
        { tipo: "escribir", estado: "pausado", agenteId: "agente-3", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "probar", estado: "esperando", agenteId: "agente-3", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "revisar", estado: "esperando", agenteId: "agente-3", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "integrar", estado: "esperando", agenteId: "agente-3", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
      ],
      dependencias: [],
      t_inicio: ahora - 86400000,
      t_actualizacion: ahora - 82800000,
    },
  ];
}

export function crearProcesosPoliGenesis(): ProcesoData[] {
  const ahora = Date.now();
  return [
    {
      id: "poligenesis-grupo-1",
      nivel: "poligenesis",
      titulo: "PoliGenesis Grupo - Propuesta educación",
      estado: "en_marcha",
      director: "Facilitador Grupo",
      agentes: [
        {
          id: "agente-4",
          nombre: "Redactor Propuesta",
          modelo: modeloAleatorio(),
          medio: medioAleatorio(),
          estado: "en_marcha",
          tiempoSegundos: 2400,
          pasosActuales: ["escribir"],
          fallos: [],
        },
        {
          id: "agente-5",
          nombre: "Validador Comunidad",
          modelo: modeloAleatorio(),
          medio: medioAleatorio(),
          estado: "esperando",
          tiempoSegundos: 600,
          pasosActuales: [],
          fallos: [
            {
              paso: "revisar",
              motivo: "Falta alcance en archivos declarados",
              t: ahora - 3600000,
              agenteId: "agente-5",
            },
          ],
        },
      ],
      pasos: [
        { tipo: "leer", estado: "en_marcha", agenteId: "agente-4", t_inicio: ahora - 3600000, t_fin: ahora - 3000000, resultado: "exito" },
        { tipo: "escribir", estado: "en_marcha", agenteId: "agente-4", t_inicio: ahora - 3000000, t_fin: null, resultado: "en_curso" },
        { tipo: "probar", estado: "esperando", agenteId: "agente-5", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "revisar", estado: "fallando", agenteId: "agente-5", t_inicio: ahora - 7200000, t_fin: ahora - 3600000, resultado: "fallo" },
        { tipo: "integrar", estado: "esperando", agenteId: "agente-5", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
      ],
      dependencias: ["genesis-enjambre-1"],
      t_inicio: ahora - 3600000,
      t_actualizacion: ahora,
    },
    {
      id: "poligenesis-pagina-1",
      nivel: "poligenesis",
      titulo: "PoliGenesis Página - Evento cultural",
      estado: "esperando",
      director: "Curador Página",
      agentes: [
        {
          id: "agente-6",
          nombre: "Coordinador Evento",
          modelo: modeloAleatorio(),
          medio: medioAleatorio(),
          estado: "esperando",
          tiempoSegundos: 1800,
          pasosActuales: [],
          fallos: [],
        },
      ],
      pasos: [
        { tipo: "leer", estado: "en_marcha", agenteId: "agente-6", t_inicio: ahora - 7200000, t_fin: ahora - 5400000, resultado: "exito" },
        { tipo: "escribir", estado: "esperando", agenteId: "agente-6", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "probar", estado: "esperando", agenteId: "agente-6", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "revisar", estado: "esperando", agenteId: "agente-6", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "integrar", estado: "esperando", agenteId: "agente-6", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
      ],
      dependencias: ["poligenesis-grupo-1"],
      t_inicio: ahora - 7200000,
      t_actualizacion: ahora - 5400000,
    },
  ];
}

export function crearProcesosMetaGenesis(): ProcesoData[] {
  const ahora = Date.now();
  return [
    {
      id: "metagenesis-ola-1",
      nivel: "metagenesis",
      titulo: "MetaGenesis Ola - Coordinación general",
      estado: "en_marcha",
      director: "Director MetaGenesis",
      agentes: [
        {
          id: "agente-7",
          nombre: "Orquestador Principal",
          modelo: "nvidia/nemotron-3-ultra",
          medio: "mando",
          estado: "en_marcha",
          tiempoSegundos: 3600,
          pasosActuales: ["integrar"],
          fallos: [],
        },
        {
          id: "agente-8",
          nombre: "Jev - Veredicto",
          modelo: "free/llama-3.1-70b",
          medio: "hermes",
          estado: "en_marcha",
          tiempoSegundos: 120,
          pasosActuales: ["revisar"],
          fallos: [],
        },
      ],
      pasos: [
        { tipo: "leer", estado: "en_marcha", agenteId: "agente-7", t_inicio: ahora - 10800000, t_fin: ahora - 9000000, resultado: "exito" },
        { tipo: "escribir", estado: "en_marcha", agenteId: "agente-7", t_inicio: ahora - 9000000, t_fin: ahora - 5400000, resultado: "exito" },
        { tipo: "probar", estado: "en_marcha", agenteId: "agente-7", t_inicio: ahora - 5400000, t_fin: ahora - 3600000, resultado: "exito" },
        { tipo: "revisar", estado: "en_marcha", agenteId: "agente-8", t_inicio: ahora - 3600000, t_fin: null, resultado: "en_curso" },
        { tipo: "integrar", estado: "esperando", agenteId: "agente-7", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
      ],
      dependencias: ["poligenesis-grupo-1", "poligenesis-pagina-1"],
      t_inicio: ahora - 10800000,
      t_actualizacion: ahora,
    },
    {
      id: "metagenesis-publicacion-1",
      nivel: "metagenesis",
      titulo: "MetaGenesis Publicación - Síntesis diaria",
      estado: "fallando",
      director: "Editor Publicaciones",
      agentes: [
        {
          id: "agente-9",
          nombre: "Generador Síntesis",
          modelo: "xkiro/claude-3.5-sonnet",
          medio: "claude",
          estado: "fallando",
          tiempoSegundos: 4800,
          pasosActuales: ["probar"],
          fallos: [
            {
              paso: "probar",
              motivo: "Timeout en generación de audio NotebookLM",
              t: ahora - 1800000,
              agenteId: "agente-9",
            },
          ],
        },
      ],
      pasos: [
        { tipo: "leer", estado: "en_marcha", agenteId: "agente-9", t_inicio: ahora - 14400000, t_fin: ahora - 12600000, resultado: "exito" },
        { tipo: "escribir", estado: "en_marcha", agenteId: "agente-9", t_inicio: ahora - 12600000, t_fin: ahora - 7800000, resultado: "exito" },
        { tipo: "probar", estado: "fallando", agenteId: "agente-9", t_inicio: ahora - 7800000, t_fin: null, resultado: "fallo" },
        { tipo: "revisar", estado: "esperando", agenteId: "agente-9", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
        { tipo: "integrar", estado: "esperando", agenteId: "agente-9", t_inicio: 0, t_fin: null, resultado: "sin_dato" },
      ],
      dependencias: [],
      t_inicio: ahora - 14400000,
      t_actualizacion: ahora - 1800000,
    },
  ];
}

function mapearProcesoANodo(proceso: ProcesoData): Nodo {
  const etiquetas = [
    `nivel:${proceso.nivel}`,
    `estado:${proceso.estado}`,
    `director:${proceso.director}`,
  ];
  
  return {
    id: `proceso:${proceso.id}`,
    tipo: "proceso",
    titulo: proceso.titulo,
    formato: "flujo",
    ref: `/procesos/${proceso.id}`,
    alcance: "publico",
    dueno: "sistema",
    capas: ["procesos", proceso.nivel],
    t_creado: proceso.t_inicio,
    t_actividad: proceso.t_actualizacion,
    peso: proceso.estado === "en_marcha" ? 1.0 : proceso.estado === "fallando" ? 0.3 : 0.6,
    etiquetas,
    tema: "orquestacion",
    categoria: proceso.nivel,
  };
}

function mapearAgenteANodo(agente: AgenteData, procesoId: string): Nodo {
  const etiquetas = [
    `modelo:${agente.modelo}`,
    `medio:${agente.medio}`,
    `estado:${agente.estado}`,
    `tiempo:${agente.tiempoSegundos}s`,
    `paso_actual:${agente.pasosActuales.join(",") || "ninguno"}`,
    "paso",
  ];
  
  if (agente.fallos.length > 0) {
    const ultimoFallo = agente.fallos[agente.fallos.length - 1];
    etiquetas.push(`fallo:${ultimoFallo.paso}`);
    etiquetas.push(`motivo:${ultimoFallo.motivo.replace(/\s+/g, "_")}`);
  }
  
  return {
    id: `agente:${agente.id}`,
    tipo: "agente",
    titulo: agente.nombre,
    formato: "flujo",
    ref: `/procesos/${procesoId}/agentes/${agente.id}`,
    alcance: "publico",
    dueno: "sistema",
    capas: ["procesos", "agentes"],
    t_creado: Date.now() - agente.tiempoSegundos * 1000,
    t_actividad: Date.now(),
    peso: agente.estado === "en_marcha" ? 0.9 : agente.estado === "fallando" ? 0.4 : 0.5,
    etiquetas,
    tema: "orquestacion",
    categoria: "agente",
  };
}

function mapearPasoANodo(paso: PasoData, procesoId: string, agenteId: string): Nodo {
  const etiquetas = [
    `paso:${paso.tipo}`,
    `estado:${paso.estado}`,
    `resultado:${paso.resultado}`,
    "paso",
  ];
  
  const duracion = paso.t_fin ? paso.t_fin - paso.t_inicio : Date.now() - paso.t_inicio;
  if (duracion > 0) {
    etiquetas.push(`duracion:${Math.round(duracion / 1000)}s`);
  }
  
  return {
    id: `paso:${procesoId}:${paso.tipo}`,
    tipo: "tarea",
    titulo: `Paso: ${paso.tipo}`,
    formato: "flujo",
    ref: `/procesos/${procesoId}/pasos/${paso.tipo}`,
    alcance: "publico",
    dueno: "sistema",
    capas: ["procesos", "pasos"],
    t_creado: paso.t_inicio || Date.now(),
    t_actividad: paso.t_fin || Date.now(),
    peso: paso.estado === "en_marcha" ? 0.8 : paso.estado === "fallando" ? 0.3 : 0.5,
    etiquetas,
    tema: "orquestacion",
    categoria: "paso",
  };
}

function mapearFalloANodo(fallo: FalloData, procesoId: string): Nodo {
  return {
    id: `fallo:${procesoId}:${fallo.paso}:${fallo.t}`,
    tipo: "tarea",
    titulo: `Fallo: ${fallo.paso}`,
    formato: "documento",
    ref: `/procesos/${procesoId}/fallos/${fallo.paso}`,
    alcance: "publico",
    dueno: "sistema",
    capas: ["procesos", "fallos"],
    t_creado: fallo.t,
    t_actividad: fallo.t,
    peso: 0.2,
    etiquetas: ["fallo", `paso:${fallo.paso}`, `motivo:${fallo.motivo.replace(/\s+/g, "_")}`, `agente:${fallo.agenteId}`],
    tema: "orquestacion",
    categoria: "fallo",
  };
}

function mapearRelevoANodo(relevo: RelevoData, procesoId: string): Nodo {
  return {
    id: `relevo:${procesoId}:${relevo.de}:${relevo.a}:${relevo.t}`,
    tipo: "proceso",
    titulo: `Relevo: ${relevo.de} → ${relevo.a}`,
    formato: "flujo",
    ref: `/procesos/${procesoId}/relevos/${relevo.de}-${relevo.a}`,
    alcance: "publico",
    dueno: "sistema",
    capas: ["procesos", "relevos"],
    t_creado: relevo.t,
    t_actividad: relevo.t,
    peso: 0.5,
    etiquetas: ["relevo", `de:${relevo.de}`, `a:${relevo.a}`, `medio:${relevo.medio}`, `modelo:${relevo.modelo}`],
    tema: "orquestacion",
    categoria: "relevo",
  };
}

function construirNodos(procesos: ProcesoData[]): Map<string, Nodo> {
  const nodos = new Map<string, Nodo>();
  
  for (const proceso of procesos) {
    const nodoProceso = mapearProcesoANodo(proceso);
    nodos.set(nodoProceso.id, nodoProceso);
    
    for (const agente of proceso.agentes) {
      const nodoAgente = mapearAgenteANodo(agente, proceso.id);
      nodos.set(nodoAgente.id, nodoAgente);
      
      for (const paso of proceso.pasos) {
        if (paso.agenteId === agente.id) {
          const nodoPaso = mapearPasoANodo(paso, proceso.id, agente.id);
          nodos.set(nodoPaso.id, nodoPaso);
        }
      }
      
      for (const fallo of agente.fallos) {
        const nodoFallo = mapearFalloANodo(fallo, proceso.id);
        nodos.set(nodoFallo.id, nodoFallo);
      }
    }
  }
  
  return nodos;
}

function construirAristas(procesos: ProcesoData[]): Arista[] {
  const aristas: Arista[] = [];
  const ahora = Date.now();
  
  for (const proceso of procesos) {
    const procesoId = `proceso:${proceso.id}`;
    
    for (const agente of proceso.agentes) {
      const agenteId = `agente:${agente.id}`;
      aristas.push({
        de: procesoId,
        a: agenteId,
        tipo: "contiene",
        t: ahora,
        intensidad: 0.9,
      });
      
      for (const paso of proceso.pasos) {
        if (paso.agenteId === agente.id) {
          const pasoId = `paso:${proceso.id}:${paso.tipo}`;
          aristas.push({
            de: agenteId,
            a: pasoId,
            tipo: "contiene",
            t: ahora,
            intensidad: 0.8,
          });
        }
      }
      
      for (const fallo of agente.fallos) {
        const falloId = `fallo:${proceso.id}:${fallo.paso}:${fallo.t}`;
        aristas.push({
          de: agenteId,
          a: falloId,
          tipo: "senal",
          t: ahora,
          intensidad: 0.7,
        });
      }
    }
    
    for (const depId of proceso.dependencias) {
      const depProcesoId = `proceso:${depId}`;
      aristas.push({
        de: procesoId,
        a: depProcesoId,
        tipo: "depende",
        t: ahora,
        intensidad: 0.8,
      });
    }
  }
  
  return aristas;
}

export function crearFuenteProcesos(): Fuente {
  let suscriptores: Set<(evento: { tipo: string; datos: unknown }) => void> = new Set();

  function emitir(evento: { tipo: string; datos: unknown }) {
    for (const cb of suscriptores) {
      try {
        cb(evento);
      } catch {
        // silencioso
      }
    }
  }

  return {
    id: "procesos",
    capa: "procesos",
    leer: async (observador: Observador) => {
      const procesosGenesis = crearProcesosGenesis();
      const procesosPoliGenesis = crearProcesosPoliGenesis();
      const procesosMetaGenesis = crearProcesosMetaGenesis();
      const todosProcesos = [...procesosGenesis, ...procesosPoliGenesis, ...procesosMetaGenesis];

      const nodos = construirNodos(todosProcesos);
      const aristas = construirAristas(todosProcesos);

      emitir({ tipo: "fuente_leida", datos: { fuenteId: "procesos", nodos: nodos.size, aristas: aristas.length } });
      return { nodos, aristas };
    },
    suscribir: (callback) => {
      suscriptores.add(callback);
      return () => {
        suscriptores.delete(callback);
      };
    },
  };
}

export const fuenteProcesos = crearFuenteProcesos();