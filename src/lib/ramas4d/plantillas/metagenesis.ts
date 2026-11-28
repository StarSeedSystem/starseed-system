/**
 * plantilla-metagenesis — Plantilla MetaGenesis del motor Ramas 4D (MV1125Qb).
 * Núcleo con olas en órbita, tareas como planetas con su estado (cola, en curso, integrada),
 * agentes como cometas, medios (Mac, Maggabox, A1, nube) como estrellas, sueños como nebulosas.
 *
 * Módulo PURO: no lee disco, red ni procesos. El grafo lleva REFERENCIAS
 * (`ref`), nunca contenido privado. La disposición la calcula el visor.
 * Solo lectura con cifras reales que ya da MetaGenesis (nada inventado).
 */

import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type EstadoOla = 'planificada' | 'en_curso' | 'completada' | 'bloqueada';

export type EstadoTarea = 'cola' | 'en_curso' | 'integrada' | 'bloqueada' | 'sin_dato';

export type TipoMedio = 'mac' | 'maggabox' | 'a1' | 'nube';

export type TipoAgente = 'escritor' | 'revisor' | 'director' | 'analista' | 'supervisor';

export interface OlaMetagenesis {
  id: string;
  titulo: string;
  estado: EstadoOla;
  numero: number;
  tareas: string[];
  ahora?: number;
}

export interface TareaMetagenesis {
  id: string;
  titulo: string;
  estado: EstadoTarea;
  olaId: string;
  agenteId?: string;
  medioId?: string;
  dependeDe?: string[];
  ahora?: number;
}

export interface AgenteMetagenesis {
  id: string;
  nombre: string;
  tipo: TipoAgente;
  modelo: string;
  medioId: string;
  tareaActualId?: string;
  tiempoActivoMs: number;
  ahora?: number;
}

export interface MedioMetagenesis {
  id: string;
  nombre: string;
  tipo: TipoMedio;
  capacidad: number;
  agentesActivos: number;
  ramDisponibleMb: number;
  ahora?: number;
}

export interface SuenoMetagenesis {
  id: string;
  titulo: string;
  descripcion: string;
  area: string;
  propuestas: number;
  aceptadas: number;
  rechazadas: number;
  yaExisten: number;
  encargadas: number;
  integradas: number;
  ahora?: number;
}

export interface PublicacionMetagenesis {
  id: string;
  titulo: string;
  tipo: 'informe' | 'articulo' | 'video' | 'audio' | 'presentacion' | 'dataset';
  estado: 'borrador' | 'revision' | 'publicado' | 'archivado';
  fuenteIds: string[];
  alcance: AlcanceNodo;
  ahora?: number;
}

export interface EntradaPlantillaMetagenesis {
  olas: OlaMetagenesis[];
  tareas: TareaMetagenesis[];
  agentes: AgenteMetagenesis[];
  medios: MedioMetagenesis[];
  suenos: SuenoMetagenesis[];
  publicaciones: PublicacionMetagenesis[];
  ahora?: number;
  dueno?: string;
  alcance?: AlcanceNodo;
}

export type MotivoHueco =
  | 'ola-sin-tareas'
  | 'tarea-sin-ola'
  | 'tarea-huerfana'
  | 'agente-sin-medio'
  | 'medio-sin-capacidad'
  | 'sueno-sin-propuestas'
  | 'publicacion-sin-fuente';

export interface HuecoMetagenesis {
  entidadId: string;
  motivo: MotivoHueco;
  detalle: string;
}

export interface PlantillaMetagenesis {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoMetagenesis[];
  padres: Map<string, string | null>;
}

function limitar01(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.min(1, Math.max(0, valor));
}

function pesoEstadoOla(estado: EstadoOla): number {
  switch (estado) {
    case 'en_curso':
      return 0.9;
    case 'completada':
      return 1.0;
    case 'bloqueada':
      return 0.4;
    default:
      return 0.5;
  }
}

function pesoEstadoTarea(estado: EstadoTarea): number {
  switch (estado) {
    case 'integrada':
      return 1.0;
    case 'en_curso':
      return 0.8;
    case 'cola':
      return 0.5;
    case 'bloqueada':
      return 0.3;
    default:
      return 0.2;
  }
}

function pesoAgente(tipo: TipoAgente, tiempoActivoMs: number): number {
  const base = tipo === 'director' ? 0.9 : tipo === 'escritor' ? 0.7 : 0.6;
  const factorTiempo = Math.min(1, tiempoActivoMs / (60 * 60 * 1000));
  return Math.min(1, base + 0.2 * factorTiempo);
}

function pesoMedio(tipo: TipoMedio, capacidad: number, agentesActivos: number): number {
  const bases: Record<TipoMedio, number> = { mac: 0.7, maggabox: 0.6, a1: 0.8, nube: 0.9 };
  const uso = capacidad > 0 ? agentesActivos / capacidad : 0;
  return Math.max(0.1, bases[tipo] * (1 - uso * 0.3));
}

export function siguienteTareaRecomendada(
  tareas: readonly TareaMetagenesis[],
  olas: readonly OlaMetagenesis[],
): string | null {
  const olasEnCurso = olas.filter((o) => o.estado === 'en_curso');
  if (olasEnCurso.length === 0) return null;
  const olaActual = olasEnCurso[0];
  const tareasOla = tareas.filter((t) => t.olaId === olaActual.id);
  for (const tarea of tareasOla) {
    if (tarea.estado === 'cola') {
      const depsOk = (tarea.dependeDe ?? []).every((depId) => {
        const dep = tareas.find((d) => d.id === depId);
        return !dep || dep.estado === 'integrada';
      });
      if (depsOk) return tarea.id;
    }
  }
  for (const tarea of tareasOla) {
    if (tarea.estado === 'en_curso') return tarea.id;
  }
  return tareasOla[0]?.id ?? null;
}

export function huecosMetagenesis(
  olas: readonly OlaMetagenesis[],
  tareas: readonly TareaMetagenesis[],
  agentes: readonly AgenteMetagenesis[],
  medios: readonly MedioMetagenesis[],
  suenos: readonly SuenoMetagenesis[],
  publicaciones: readonly PublicacionMetagenesis[],
): HuecoMetagenesis[] {
  const huecos: HuecoMetagenesis[] = [];
  const tareasPorId = new Map(tareas.map((t) => [t.id, t]));
  const olasPorId = new Map(olas.map((o) => [o.id, o]));
  const mediosPorId = new Map(medios.map((m) => [m.id, m]));

  for (const ola of olas) {
    if (ola.tareas.length === 0) {
      huecos.push({
        entidadId: ola.id,
        motivo: 'ola-sin-tareas',
        detalle: `La ola "${ola.titulo}" (núm. ${ola.numero}) no tiene tareas asignadas`,
      });
    }
  }

  for (const tarea of tareas) {
    if (!olasPorId.has(tarea.olaId)) {
      huecos.push({
        entidadId: tarea.id,
        motivo: 'tarea-sin-ola',
        detalle: `La tarea "${tarea.titulo}" referencia una ola inexistente "${tarea.olaId}"`,
      });
    }
    for (const dep of tarea.dependeDe ?? []) {
      if (!tareasPorId.has(dep)) {
        huecos.push({
          entidadId: tarea.id,
          motivo: 'tarea-huerfana',
          detalle: `La tarea "${tarea.titulo}" depende de "${dep}" que no existe`,
        });
      }
    }
  }

  for (const agente of agentes) {
    if (!mediosPorId.has(agente.medioId)) {
      huecos.push({
        entidadId: agente.id,
        motivo: 'agente-sin-medio',
        detalle: `El agente "${agente.nombre}" referencia un medio inexistente "${agente.medioId}"`,
      });
    }
  }

  for (const medio of medios) {
    if (medio.capacidad > 0 && medio.agentesActivos >= medio.capacidad) {
      huecos.push({
        entidadId: medio.id,
        motivo: 'medio-sin-capacidad',
        detalle: `El medio "${medio.nombre}" está al límite (${medio.agentesActivos}/${medio.capacidad})`,
      });
    }
  }

  for (const sueno of suenos) {
    if (sueno.propuestas === 0) {
      huecos.push({
        entidadId: sueno.id,
        motivo: 'sueno-sin-propuestas',
        detalle: `El sueño "${sueno.titulo}" no tiene propuestas registradas`,
      });
    }
  }

  for (const pub of publicaciones) {
    if (pub.fuenteIds.length === 0) {
      huecos.push({
        entidadId: pub.id,
        motivo: 'publicacion-sin-fuente',
        detalle: `La publicación "${pub.titulo}" no tiene fuentes asociadas`,
      });
    }
  }

  return huecos;
}

const PREFIJO_NUCLEO = 'mg:nucleo:';
const PREFIJO_OLA = 'mg:ola:';
const PREFIJO_TAREA = 'mg:tarea:';
const PREFIJO_AGENTE = 'mg:agente:';
const PREFIJO_MEDIO = 'mg:medio:';
const PREFIJO_SUENO = 'mg:sueno:';
const PREFIJO_PUBLICACION = 'mg:pub:';

function idNucleo(): string {
  return `${PREFIJO_NUCLEO}metagenesis`;
}

function idOla(olaId: string): string {
  return `${PREFIJO_OLA}${olaId}`;
}

function idTarea(tareaId: string): string {
  return `${PREFIJO_TAREA}${tareaId}`;
}

function idAgente(agenteId: string): string {
  return `${PREFIJO_AGENTE}${agenteId}`;
}

function idMedio(medioId: string): string {
  return `${PREFIJO_MEDIO}${medioId}`;
}

function idSueno(suenoId: string): string {
  return `${PREFIJO_SUENO}${suenoId}`;
}

function idPublicacion(pubId: string): string {
  return `${PREFIJO_PUBLICACION}${pubId}`;
}

interface OpcionesNodo {
  ahora: number;
  dueno: string;
  alcance: AlcanceNodo;
}

function nodoNucleo(opciones: OpcionesNodo): Nodo {
  return {
    id: idNucleo(),
    tipo: 'proyecto',
    titulo: 'MetaGenesis',
    formato: 'enlace',
    ref: '/genesis/metagenesis',
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'nucleo'],
    t_creado: opciones.ahora,
    t_actividad: opciones.ahora,
    peso: 1.0,
    tema: 'metagenesis',
    categoria: 'nucleo',
    etiquetas: ['metagenesis', 'nucleo', 'orquesta'],
  };
}

function nodoOla(ola: OlaMetagenesis, opciones: OpcionesNodo): Nodo {
  const peso = pesoEstadoOla(ola.estado);
  return {
    id: idOla(ola.id),
    tipo: 'ola',
    titulo: `Ola ${ola.numero}: ${ola.titulo}`,
    formato: 'enlace',
    ref: `/genesis/olas/${encodeURIComponent(ola.id)}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'ola', `ola-${ola.numero}`],
    t_creado: ola.ahora ?? opciones.ahora,
    t_actividad: ola.ahora ?? opciones.ahora,
    peso,
    tema: 'metagenesis',
    categoria: 'ola',
    etiquetas: ['metagenesis', 'ola', `estado:${ola.estado}`, `num:${ola.numero}`, `tareas:${ola.tareas.length}`],
  };
}

function nodoTarea(tarea: TareaMetagenesis, opciones: OpcionesNodo): Nodo {
  const peso = pesoEstadoTarea(tarea.estado);
  return {
    id: idTarea(tarea.id),
    tipo: 'tarea',
    titulo: tarea.titulo,
    formato: 'enlace',
    ref: `/genesis/tareas/${encodeURIComponent(tarea.id)}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'tarea', `ola-${tarea.olaId}`, `estado-${tarea.estado}`],
    t_creado: tarea.ahora ?? opciones.ahora,
    t_actividad: tarea.ahora ?? opciones.ahora,
    peso,
    tema: 'metagenesis',
    categoria: 'tarea',
    etiquetas: ['metagenesis', 'tarea', `estado:${tarea.estado}`, `ola:${tarea.olaId}`, ...(tarea.agenteId ? [`agente:${tarea.agenteId}`] : []), ...(tarea.medioId ? [`medio:${tarea.medioId}`] : [])],
  };
}

function nodoAgente(agente: AgenteMetagenesis, opciones: OpcionesNodo): Nodo {
  const peso = pesoAgente(agente.tipo, agente.tiempoActivoMs);
  return {
    id: idAgente(agente.id),
    tipo: 'agente',
    titulo: `${agente.nombre} (${agente.tipo})`,
    formato: 'enlace',
    ref: `/genesis/agentes/${encodeURIComponent(agente.id)}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'agente', agente.tipo, agente.medioId],
    t_creado: agente.ahora ?? opciones.ahora,
    t_actividad: agente.ahora ?? opciones.ahora,
    peso,
    tema: 'metagenesis',
    categoria: 'agente',
    etiquetas: ['metagenesis', 'agente', agente.tipo, `modelo:${agente.modelo}`, `medio:${agente.medioId}`, `tiempo:${Math.round(agente.tiempoActivoMs / 60000)}m`, ...(agente.tareaActualId ? [`tarea:${agente.tareaActualId}`] : [])],
  };
}

function nodoMedio(medio: MedioMetagenesis, opciones: OpcionesNodo): Nodo {
  const peso = pesoMedio(medio.tipo, medio.capacidad, medio.agentesActivos);
  return {
    id: idMedio(medio.id),
    tipo: 'entidad',
    titulo: `${medio.nombre} (${medio.tipo})`,
    formato: 'enlace',
    ref: `/genesis/medios/${encodeURIComponent(medio.id)}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'medio', medio.tipo],
    t_creado: medio.ahora ?? opciones.ahora,
    t_actividad: medio.ahora ?? opciones.ahora,
    peso,
    tema: 'metagenesis',
    categoria: 'medio',
    etiquetas: ['metagenesis', 'medio', medio.tipo, `capacidad:${medio.capacidad}`, `activos:${medio.agentesActivos}`, `ram:${medio.ramDisponibleMb}MB`],
  };
}

function nodoSueno(sueno: SuenoMetagenesis, opciones: OpcionesNodo): Nodo {
  const total = sueno.propuestas;
  const ratio = total > 0 ? (sueno.aceptadas + sueno.integradas) / total : 0;
  const peso = Math.max(0.2, 0.3 + 0.5 * ratio);
  return {
    id: idSueno(sueno.id),
    tipo: 'proyecto',
    titulo: `Sueño: ${sueno.titulo}`,
    formato: 'enlace',
    ref: `/genesis/suenos/${encodeURIComponent(sueno.id)}`,
    alcance: opciones.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'sueno', sueno.area],
    t_creado: sueno.ahora ?? opciones.ahora,
    t_actividad: sueno.ahora ?? opciones.ahora,
    peso,
    tema: 'metagenesis',
    categoria: 'sueno',
    etiquetas: ['metagenesis', 'sueno', sueno.area, `propuestas:${sueno.propuestas}`, `aceptadas:${sueno.aceptadas}`, `rechazadas:${sueno.rechazadas}`, `ya_existen:${sueno.yaExisten}`, `encargadas:${sueno.encargadas}`, `integradas:${sueno.integradas}`],
  };
}

function nodoPublicacion(pub: PublicacionMetagenesis, opciones: OpcionesNodo): Nodo {
  const pesosEstado: Record<PublicacionMetagenesis['estado'], number> = {
    borrador: 0.3,
    revision: 0.6,
    publicado: 1.0,
    archivado: 0.2,
  };
  return {
    id: idPublicacion(pub.id),
    tipo: 'publicacion',
    titulo: pub.titulo,
    formato: pub.tipo,
    ref: `/genesis/publicaciones/${encodeURIComponent(pub.id)}`,
    alcance: pub.alcance,
    dueno: opciones.dueno,
    capas: ['metagenesis', 'publicacion', pub.tipo, pub.estado],
    t_creado: pub.ahora ?? opciones.ahora,
    t_actividad: pub.ahora ?? opciones.ahora,
    peso: pesosEstado[pub.estado],
    tema: 'metagenesis',
    categoria: 'publicacion',
    etiquetas: ['metagenesis', 'publicacion', pub.tipo, `estado:${pub.estado}`, `fuentes:${pub.fuenteIds.length}`, `alcance:${pub.alcance}`],
  };
}

function registrarHijo(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

export function construirGrafoMetagenesis(entrada: EntradaPlantillaMetagenesis): PlantillaMetagenesis {
  const ahora = entrada.ahora ?? Date.now();
  const opciones: OpcionesNodo = {
    ahora,
    dueno: entrada.dueno ?? 'sistema',
    alcance: entrada.alcance ?? 'privado',
  };

  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();

  const nodoNucleoCentral = nodoNucleo(opciones);
  anadirNodo(grafo, nodoNucleoCentral);
  padres.set(idNucleo(), null);

  for (const ola of entrada.olas) {
    const nodo = nodoOla(ola, opciones);
    if (anadirNodo(grafo, nodo)) {
      padres.set(idOla(ola.id), idNucleo());
      anadirArista(grafo, { de: idNucleo(), a: idOla(ola.id), tipo: 'contiene', t: ahora, intensidad: pesoEstadoOla(ola.estado) });
      registrarHijo(grafo, idNucleo(), idOla(ola.id));
    }
  }

  for (const tarea of entrada.tareas) {
    const nodo = nodoTarea(tarea, opciones);
    if (anadirNodo(grafo, nodo)) {
      const padreId = idOla(tarea.olaId);
      padres.set(idTarea(tarea.id), grafo.nodos.has(padreId) ? padreId : idNucleo());
      if (grafo.nodos.has(padreId)) {
        anadirArista(grafo, { de: padreId, a: idTarea(tarea.id), tipo: 'contiene', t: ahora, intensidad: pesoEstadoTarea(tarea.estado) });
        registrarHijo(grafo, padreId, idTarea(tarea.id));
      }
    }
  }

  for (const tarea of entrada.tareas) {
    for (const depId of tarea.dependeDe ?? []) {
      if (grafo.nodos.has(idTarea(depId)) && grafo.nodos.has(idTarea(tarea.id))) {
        anadirArista(grafo, { de: idTarea(depId), a: idTarea(tarea.id), tipo: 'prerrequisito', t: ahora, intensidad: 0.8 });
      }
    }
  }

  for (const medio of entrada.medios) {
    const nodo = nodoMedio(medio, opciones);
    if (anadirNodo(grafo, nodo)) {
      padres.set(idMedio(medio.id), idNucleo());
      anadirArista(grafo, { de: idNucleo(), a: idMedio(medio.id), tipo: 'contiene', t: ahora, intensidad: pesoMedio(medio.tipo, medio.capacidad, medio.agentesActivos) });
      registrarHijo(grafo, idNucleo(), idMedio(medio.id));
    }
  }

  for (const sueno of entrada.suenos) {
    const nodo = nodoSueno(sueno, opciones);
    if (anadirNodo(grafo, nodo)) {
      padres.set(idSueno(sueno.id), idNucleo());
      anadirArista(grafo, { de: idNucleo(), a: idSueno(sueno.id), tipo: 'contiene', t: ahora, intensidad: 0.5 });
      registrarHijo(grafo, idNucleo(), idSueno(sueno.id));
    }
  }

  for (const agente of entrada.agentes) {
    const nodo = nodoAgente(agente, opciones);
    if (anadirNodo(grafo, nodo)) {
      const medioId = idMedio(agente.medioId);
      padres.set(idAgente(agente.id), grafo.nodos.has(medioId) ? medioId : idNucleo());
      if (grafo.nodos.has(medioId)) {
        anadirArista(grafo, { de: medioId, a: idAgente(agente.id), tipo: 'contiene', t: ahora, intensidad: 0.7 });
        registrarHijo(grafo, medioId, idAgente(agente.id));
      }
      if (agente.tareaActualId && grafo.nodos.has(idTarea(agente.tareaActualId))) {
        anadirArista(grafo, { de: idAgente(agente.id), a: idTarea(agente.tareaActualId), tipo: 'usa', t: ahora, intensidad: 0.9 });
      }
    }
  }

  for (const pub of entrada.publicaciones) {
    const nodo = nodoPublicacion(pub, opciones);
    if (anadirNodo(grafo, nodo)) {
      padres.set(idPublicacion(pub.id), idNucleo());
      anadirArista(grafo, { de: idNucleo(), a: idPublicacion(pub.id), tipo: 'contiene', t: ahora, intensidad: 0.6 });
      registrarHijo(grafo, idNucleo(), idPublicacion(pub.id));
      for (const fuenteId of pub.fuenteIds) {
        if (grafo.nodos.has(fuenteId)) {
          anadirArista(grafo, { de: fuenteId, a: idPublicacion(pub.id), tipo: 'deriva', t: ahora, intensidad: 0.7 });
        }
      }
    }
  }

  const siguientePaso = siguienteTareaRecomendada(entrada.tareas, entrada.olas);
  const huecos = huecosMetagenesis(
    entrada.olas,
    entrada.tareas,
    entrada.agentes,
    entrada.medios,
    entrada.suenos,
    entrada.publicaciones,
  );

  return { grafo, siguientePaso, huecos, padres };
}