/**
 * plantilla-procesos — Plantilla de procesos multiagénticos del motor Ramas 4D (MV1125Zb).
 * Proceso → director → agentes y subagentes → pasos (leer, escribir, probar, revisar, integrar)
 * → relevos entre agentes y modelos → resultados.
 * Tres niveles: Genesis (persona), PoliGenesis (grupo/página/comunidad), MetaGenesis (global).
 *
 * Módulo PURO: no lee disco, red ni procesos. El grafo lleva REFERENCIAS (`ref`),
 * nunca contenido privado. La disposición la calcula el visor.
 * Solo lectura con cifras reales (nada inventado: lo desconocido es "sin_dato").
 */

import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type NivelProceso = 'genesis' | 'poligenesis' | 'metagenesis';

export type EstadoProceso = 'en_marcha' | 'esperando' | 'pausado' | 'fallando' | 'sin_dato';

export type TipoPaso = 'leer' | 'escribir' | 'probar' | 'revisar' | 'integrar';

export interface ProcesoEntrada {
  id: string;
  nivel: NivelProceso;
  titulo: string;
  estado: EstadoProceso;
  director: string;
  agentes: AgenteEntrada[];
  pasos: PasoEntrada[];
  dependencias: string[];
  t_inicio: number;
  t_actualizacion: number;
}

export interface AgenteEntrada {
  id: string;
  nombre: string;
  modelo: string;
  medio: string;
  estado: EstadoProceso;
  tiempoSegundos: number;
  pasosActuales: TipoPaso[];
  fallos: FalloEntrada[];
}

export interface PasoEntrada {
  tipo: TipoPaso;
  estado: EstadoProceso;
  agenteId: string;
  t_inicio: number;
  t_fin: number | null;
  resultado: 'exito' | 'fallo' | 'en_curso' | 'sin_dato';
}

export interface FalloEntrada {
  paso: TipoPaso;
  motivo: string;
  t: number;
  agenteId: string;
}

export interface RelevoEntrada {
  procesoId: string;
  de: string;
  a: string;
  t: number;
  medio: string;
  modelo: string;
}

export interface EntradaPlantillaProcesos {
  procesos: ProcesoEntrada[];
  relevos: RelevoEntrada[];
  ahora?: number;
  dueno?: string;
  alcance?: AlcanceNodo;
}

export type MotivoHuecoProceso =
  | 'proceso-sin-agentes'
  | 'proceso-sin-pasos'
  | 'agente-sin-pasos'
  | 'paso-sin-agente'
  | 'dependencia-rota'
  | 'relevo-sin-proceso'
  | 'agente-fallando-sin-fallo';

export interface HuecoProceso {
  entidadId: string;
  motivo: MotivoHuecoProceso;
  detalle: string;
}

export interface PlantillaProcesos {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoProceso[];
  padres: Map<string, string | null>;
}

function limitar01(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.min(1, Math.max(0, valor));
}

function pesoEstadoProceso(estado: EstadoProceso): number {
  switch (estado) {
    case 'en_marcha':
      return 0.9;
    case 'esperando':
      return 0.6;
    case 'pausado':
      return 0.4;
    case 'fallando':
      return 0.3;
    default:
      return 0.2;
  }
}

function pesoAgente(estado: EstadoProceso, tiempoSegundos: number): number {
  const base = estado === 'en_marcha' ? 0.9 : estado === 'fallando' ? 0.4 : 0.5;
  const factorTiempo = Math.min(1, tiempoSegundos / 3600);
  return limitar01(base + 0.1 * factorTiempo);
}

function pesoPaso(estado: EstadoProceso, resultado: PasoEntrada['resultado']): number {
  if (resultado === 'exito') return 1.0;
  if (resultado === 'en_curso') return 0.8;
  if (resultado === 'fallo') return 0.3;
  switch (estado) {
    case 'en_marcha':
      return 0.7;
    case 'esperando':
      return 0.5;
    case 'pausado':
      return 0.4;
    case 'fallando':
      return 0.3;
    default:
      return 0.2;
  }
}

function pesoFallo(): number {
  return 0.2;
}

function pesoRelevo(): number {
  return 0.5;
}

const PREFIJO_PROCESO = 'proc:';
const PREFIJO_DIRECTOR = 'dir:';
const PREFIJO_AGENTE = 'agt:';
const PREFIJO_PASO = 'paso:';
const PREFIJO_FALLO = 'fallo:';
const PREFIJO_RELEVO = 'relevo:';

function idProceso(procesoId: string): string {
  return `${PREFIJO_PROCESO}${procesoId}`;
}

function idDirector(procesoId: string): string {
  return `${PREFIJO_DIRECTOR}${procesoId}`;
}

function idAgente(agenteId: string): string {
  return `${PREFIJO_AGENTE}${agenteId}`;
}

function idPaso(procesoId: string, pasoTipo: TipoPaso): string {
  return `${PREFIJO_PASO}${procesoId}:${pasoTipo}`;
}

function idFallo(procesoId: string, paso: TipoPaso, t: number): string {
  return `${PREFIJO_FALLO}${procesoId}:${paso}:${t}`;
}

function idRelevo(procesoId: string, de: string, a: string, t: number): string {
  return `${PREFIJO_RELEVO}${procesoId}:${de}-${a}:${t}`;
}

function idRelevoFromEntrada(relevo: RelevoEntrada): string {
  return idRelevo(relevo.procesoId, relevo.de, relevo.a, relevo.t);
}

interface OpcionesNodo {
  ahora: number;
  dueno: string;
  alcance: AlcanceNodo;
}

function nodoProceso(proceso: ProcesoEntrada, opciones: OpcionesNodo): Nodo {
  const etiquetas = [
    `nivel:${proceso.nivel}`,
    `estado:${proceso.estado}`,
    `director:${proceso.director}`,
  ];

  return {
    id: idProceso(proceso.id),
    tipo: 'proceso',
    titulo: proceso.titulo,
    formato: 'flujo',
    ref: `/procesos/${proceso.id}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['procesos', proceso.nivel],
    t_creado: proceso.t_inicio,
    t_actividad: proceso.t_actualizacion,
    peso: pesoEstadoProceso(proceso.estado),
    etiquetas,
    tema: 'orquestacion',
    categoria: proceso.nivel,
  };
}

function nodoDirector(proceso: ProcesoEntrada, opciones: OpcionesNodo): Nodo {
  return {
    id: idDirector(proceso.id),
    tipo: 'entidad',
    titulo: `Director: ${proceso.director}`,
    formato: 'enlace',
    ref: `/procesos/${proceso.id}/director`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['procesos', 'director', proceso.nivel],
    t_creado: proceso.t_inicio,
    t_actividad: proceso.t_actualizacion,
    peso: 0.8,
    etiquetas: ['director', `nivel:${proceso.nivel}`, `proceso:${proceso.id}`],
    tema: 'orquestacion',
    categoria: 'director',
  };
}

function nodoAgente(agente: AgenteEntrada, procesoId: string, opciones: OpcionesNodo): Nodo {
  const etiquetas = [
    `modelo:${agente.modelo}`,
    `medio:${agente.medio}`,
    `estado:${agente.estado}`,
    `tiempo:${agente.tiempoSegundos}s`,
    `paso_actual:${agente.pasosActuales.join(',') || 'ninguno'}`,
    'paso',
  ];

  if (agente.fallos.length > 0) {
    const ultimoFallo = agente.fallos[agente.fallos.length - 1];
    etiquetas.push(`fallo:${ultimoFallo.paso}`);
    etiquetas.push(`motivo:${ultimoFallo.motivo.replace(/\s+/g, '_')}`);
  }

  return {
    id: idAgente(agente.id),
    tipo: 'agente',
    titulo: agente.nombre,
    formato: 'flujo',
    ref: `/procesos/${procesoId}/agentes/${agente.id}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['procesos', 'agentes', procesoId],
    t_creado: opciones.ahora - agente.tiempoSegundos * 1000,
    t_actividad: opciones.ahora,
    peso: pesoAgente(agente.estado, agente.tiempoSegundos),
    etiquetas,
    tema: 'orquestacion',
    categoria: 'agente',
  };
}

function nodoPaso(paso: PasoEntrada, procesoId: string, agenteId: string, opciones: OpcionesNodo): Nodo {
  const etiquetas = [
    `paso:${paso.tipo}`,
    `estado:${paso.estado}`,
    `resultado:${paso.resultado}`,
    'paso',
  ];

  const duracion = paso.t_fin ? paso.t_fin - paso.t_inicio : opciones.ahora - paso.t_inicio;
  if (duracion > 0) {
    etiquetas.push(`duracion:${Math.round(duracion / 1000)}s`);
  }

  return {
    id: idPaso(procesoId, paso.tipo),
    tipo: 'tarea',
    titulo: `Paso: ${paso.tipo}`,
    formato: 'flujo',
    ref: `/procesos/${procesoId}/pasos/${paso.tipo}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['procesos', 'pasos', procesoId],
    t_creado: paso.t_inicio || opciones.ahora,
    t_actividad: paso.t_fin || opciones.ahora,
    peso: pesoPaso(paso.estado, paso.resultado),
    etiquetas,
    tema: 'orquestacion',
    categoria: 'paso',
  };
}

function nodoFallo(fallo: FalloEntrada, procesoId: string, opciones: OpcionesNodo): Nodo {
  return {
    id: idFallo(procesoId, fallo.paso, fallo.t),
    tipo: 'tarea',
    titulo: `Fallo: ${fallo.paso}`,
    formato: 'documento',
    ref: `/procesos/${procesoId}/fallos/${fallo.paso}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['procesos', 'fallos', procesoId],
    t_creado: fallo.t,
    t_actividad: fallo.t,
    peso: pesoFallo(),
    etiquetas: [
      'fallo',
      `paso:${fallo.paso}`,
      `motivo:${fallo.motivo.replace(/\s+/g, '_')}`,
      `agente:${fallo.agenteId}`,
    ],
    tema: 'orquestacion',
    categoria: 'fallo',
  };
}

function nodoRelevo(relevo: RelevoEntrada, opciones: OpcionesNodo): Nodo {
  const relevoId = idRelevoFromEntrada(relevo);
  return {
    id: relevoId,
    tipo: 'proceso',
    titulo: `Relevo: ${relevo.de} → ${relevo.a}`,
    formato: 'flujo',
    ref: `/procesos/${relevo.procesoId}/relevos/${relevo.de}-${relevo.a}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['procesos', 'relevos', relevo.procesoId],
    t_creado: relevo.t,
    t_actividad: relevo.t,
    peso: pesoRelevo(),
    etiquetas: [
      'relevo',
      `de:${relevo.de}`,
      `a:${relevo.a}`,
      `medio:${relevo.medio}`,
      `modelo:${relevo.modelo}`,
    ],
    tema: 'orquestacion',
    categoria: 'relevo',
  };
}

function registrarHijo(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

export function huecosProcesos(
  procesos: readonly ProcesoEntrada[],
  relevos: readonly RelevoEntrada[],
): HuecoProceso[] {
  const huecos: HuecoProceso[] = [];
  const procesosPorId = new Map(procesos.map((p) => [p.id, p]));
  const agentesPorProceso = new Map<string, Set<string>>();

  for (const proceso of procesos) {
    if (proceso.agentes.length === 0) {
      huecos.push({
        entidadId: proceso.id,
        motivo: 'proceso-sin-agentes',
        detalle: `El proceso "${proceso.titulo}" no tiene agentes asignados`,
      });
    }
    if (proceso.pasos.length === 0) {
      huecos.push({
        entidadId: proceso.id,
        motivo: 'proceso-sin-pasos',
        detalle: `El proceso "${proceso.titulo}" no tiene pasos definidos`,
      });
    }

    const agentesIds = new Set(proceso.agentes.map((a) => a.id));
    agentesPorProceso.set(proceso.id, agentesIds);

    for (const agente of proceso.agentes) {
      const pasosAgente = proceso.pasos.filter((p) => p.agenteId === agente.id);
      if (pasosAgente.length === 0) {
        huecos.push({
          entidadId: agente.id,
          motivo: 'agente-sin-pasos',
          detalle: `El agente "${agente.nombre}" en proceso "${proceso.titulo}" no tiene pasos asignados`,
        });
      }
      if (agente.estado === 'fallando' && agente.fallos.length === 0) {
        huecos.push({
          entidadId: agente.id,
          motivo: 'agente-fallando-sin-fallo',
          detalle: `El agente "${agente.nombre}" está en estado fallando pero no tiene fallos registrados`,
        });
      }
    }

    for (const paso of proceso.pasos) {
      if (!agentesIds.has(paso.agenteId)) {
        huecos.push({
          entidadId: `${proceso.id}:${paso.tipo}`,
          motivo: 'paso-sin-agente',
          detalle: `El paso "${paso.tipo}" en proceso "${proceso.titulo}" referencia agente inexistente "${paso.agenteId}"`,
        });
      }
    }

    for (const depId of proceso.dependencias) {
      if (!procesosPorId.has(depId)) {
        huecos.push({
          entidadId: proceso.id,
          motivo: 'dependencia-rota',
          detalle: `El proceso "${proceso.titulo}" depende de "${depId}" que no existe`,
        });
      }
    }
  }

  for (const relevo of relevos) {
    if (!procesosPorId.has(relevo.procesoId)) {
      huecos.push({
        entidadId: `${relevo.procesoId}:${relevo.de}-${relevo.a}`,
        motivo: 'relevo-sin-proceso',
        detalle: `El relevo de "${relevo.de}" a "${relevo.a}" referencia proceso inexistente "${relevo.procesoId}"`,
      });
    }
  }

  return huecos;
}

export function construirGrafoProcesos(entrada: EntradaPlantillaProcesos): PlantillaProcesos {
  const ahora = entrada.ahora ?? Date.now();
  const opciones: OpcionesNodo = {
    ahora,
    dueno: entrada.dueno ?? 'sistema',
    alcance: entrada.alcance ?? 'publico',
  };

  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();

  for (const proceso of entrada.procesos) {
    const nodoProc = nodoProceso(proceso, opciones);
    if (anadirNodo(grafo, nodoProc)) {
      padres.set(idProceso(proceso.id), null);
    }

    const nodoDir = nodoDirector(proceso, opciones);
    if (anadirNodo(grafo, nodoDir)) {
      padres.set(idDirector(proceso.id), idProceso(proceso.id));
      anadirArista(grafo, {
        de: idProceso(proceso.id),
        a: idDirector(proceso.id),
        tipo: 'contiene',
        t: ahora,
        intensidad: 0.9,
      });
      registrarHijo(grafo, idProceso(proceso.id), idDirector(proceso.id));
    }

    for (const agente of proceso.agentes) {
      const nodoAgt = nodoAgente(agente, proceso.id, opciones);
      if (anadirNodo(grafo, nodoAgt)) {
        padres.set(idAgente(agente.id), idProceso(proceso.id));
        anadirArista(grafo, {
          de: idProceso(proceso.id),
          a: idAgente(agente.id),
          tipo: 'contiene',
          t: ahora,
          intensidad: 0.9,
        });
        registrarHijo(grafo, idProceso(proceso.id), idAgente(agente.id));
      }

      for (const paso of proceso.pasos) {
        if (paso.agenteId === agente.id) {
          const nodoPasoCreado = nodoPaso(paso, proceso.id, agente.id, opciones);
          if (anadirNodo(grafo, nodoPasoCreado)) {
            padres.set(idPaso(proceso.id, paso.tipo), idAgente(agente.id));
            anadirArista(grafo, {
              de: idAgente(agente.id),
              a: idPaso(proceso.id, paso.tipo),
              tipo: 'contiene',
              t: ahora,
              intensidad: 0.8,
            });
            registrarHijo(grafo, idAgente(agente.id), idPaso(proceso.id, paso.tipo));
          }
        }
      }

      for (const fallo of agente.fallos) {
        const nodoF = nodoFallo(fallo, proceso.id, opciones);
        if (anadirNodo(grafo, nodoF)) {
          padres.set(idFallo(proceso.id, fallo.paso, fallo.t), idAgente(agente.id));
          anadirArista(grafo, {
            de: idAgente(agente.id),
            a: idFallo(proceso.id, fallo.paso, fallo.t),
            tipo: 'senal',
            t: ahora,
            intensidad: 0.7,
          });
          registrarHijo(grafo, idAgente(agente.id), idFallo(proceso.id, fallo.paso, fallo.t));
        }
      }
    }

    for (const depId of proceso.dependencias) {
      const depProcesoId = idProceso(depId);
      if (grafo.nodos.has(depProcesoId) && grafo.nodos.has(idProceso(proceso.id))) {
        anadirArista(grafo, {
          de: idProceso(proceso.id),
          a: depProcesoId,
          tipo: 'depende',
          t: ahora,
          intensidad: 0.8,
        });
      }
    }
  }

  for (const relevo of entrada.relevos) {
    if (grafo.nodos.has(idProceso(relevo.procesoId))) {
      const nodoRel = nodoRelevo(relevo, relevo.procesoId, opciones);
      if (anadirNodo(grafo, nodoRel)) {
        const relevoId = idRelevoFromEntrada(relevo);
        padres.set(relevoId, idProceso(relevo.procesoId));
        anadirArista(grafo, {
          de: idProceso(relevo.procesoId),
          a: relevoId,
          tipo: 'senal',
          t: ahora,
          intensidad: 0.6,
        });
        registrarHijo(grafo, idProceso(relevo.procesoId), relevoId);
      }
    }
  }

  const huecos = huecosProcesos(entrada.procesos, entrada.relevos);

  return { grafo, siguientePaso: null, huecos, padres };
}