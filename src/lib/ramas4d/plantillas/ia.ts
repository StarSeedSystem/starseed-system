import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type TipoEntidadIA = 'astraura' | 'agente' | 'bot' | 'habilidad' | 'conector';

export interface EntidadIA {
  id: string;
  titulo: string;
  tipo: TipoEntidadIA;
  ref: string;
  alcance: AlcanceNodo;
  dueno: string;
  cerebroId?: string;
  grupoId?: string;
  estado?: 'activo' | 'esperando' | 'detenido' | 'error';
  peso?: number;
  t_actividad?: number;
  etiquetas?: string[];
}

export interface LlamadaIA {
  de: string;
  a: string;
  t: number;
  intensidad?: number;
  tipo: 'sincroniza' | 'senal' | 'usa';
}

export interface EntradaPlantillaIA {
  entidades: EntidadIA[];
  llamadas: LlamadaIA[];
  ahora?: number;
  observador?: { id: string; cerebros?: string[]; grupos?: string[] };
}

export interface PlantillaIA {
  grafo: Grafo4D;
  astrauraId: string | null;
  huecos: HuecoIA[];
  padres: Map<string, string | null>;
}

export type MotivoHueco =
  | 'astraura-ausente'
  | 'entidad-sin-ref'
  | 'llamada-huerfana'
  | 'agente-sin-cerebro'
  | 'habilidad-sin-conector';

export interface HuecoIA {
  entidadId: string;
  motivo: MotivoHueco;
  detalle: string;
}

const PREFIJO = 'ia:';

function idIA(id: string): string {
  return `${PREFIJO}${id}`;
}

function nodoAstraura(entidad: EntidadIA, ahora: number): Nodo {
  return {
    id: idIA(entidad.id),
    tipo: 'agente',
    titulo: entidad.titulo,
    formato: 'flujo',
    ref: entidad.ref,
    alcance: entidad.alcance,
    dueno: entidad.dueno,
    capas: ['ia', 'astraura', 'nucleo'],
    t_creado: ahora,
    t_actividad: entidad.t_actividad ?? ahora,
    peso: 1.0,
    tema: 'ia',
    categoria: 'astraura',
    etiquetas: ['ia', 'astraura', 'nucleo', ...(entidad.etiquetas ?? [])],
  };
}

function nodoAgente(entidad: EntidadIA, ahora: number): Nodo {
  return {
    id: idIA(entidad.id),
    tipo: 'agente',
    titulo: entidad.titulo,
    formato: 'flujo',
    ref: entidad.ref,
    alcance: entidad.alcance,
    dueno: entidad.dueno,
    capas: ['ia', 'agente', entidad.cerebroId ? `cerebro:${entidad.cerebroId}` : 'sin-cerebro'],
    t_creado: ahora,
    t_actividad: entidad.t_actividad ?? ahora,
    peso: Math.max(0.3, Math.min(1, entidad.peso ?? 0.8)),
    tema: 'ia',
    categoria: 'agente',
    etiquetas: [
      'ia',
      'agente',
      entidad.estado ?? 'activo',
      ...(entidad.cerebroId ? [`cerebro:${entidad.cerebroId}`] : []),
      ...(entidad.grupoId ? [`grupo:${entidad.grupoId}`] : []),
      ...(entidad.etiquetas ?? []),
    ],
  };
}

function nodoBot(entidad: EntidadIA, ahora: number): Nodo {
  return {
    id: idIA(entidad.id),
    tipo: 'bot',
    titulo: entidad.titulo,
    formato: 'flujo',
    ref: entidad.ref,
    alcance: entidad.alcance,
    dueno: entidad.dueno,
    capas: ['ia', 'bot', entidad.grupoId ? `grupo:${entidad.grupoId}` : 'sin-grupo'],
    t_creado: ahora,
    t_actividad: entidad.t_actividad ?? ahora,
    peso: Math.max(0.3, Math.min(1, entidad.peso ?? 0.7)),
    tema: 'ia',
    categoria: 'bot',
    etiquetas: [
      'ia',
      'bot',
      entidad.estado ?? 'activo',
      ...(entidad.grupoId ? [`grupo:${entidad.grupoId}`] : []),
      ...(entidad.etiquetas ?? []),
    ],
  };
}

function nodoHabilidad(entidad: EntidadIA, ahora: number): Nodo {
  return {
    id: idIA(entidad.id),
    tipo: 'habilidad',
    titulo: entidad.titulo,
    formato: 'enlace',
    ref: entidad.ref,
    alcance: entidad.alcance,
    dueno: entidad.dueno,
    capas: ['ia', 'habilidad', 'luna'],
    t_creado: ahora,
    t_actividad: entidad.t_actividad ?? ahora,
    peso: Math.max(0.2, Math.min(1, entidad.peso ?? 0.6)),
    tema: 'ia',
    categoria: 'habilidad',
    etiquetas: ['ia', 'habilidad', 'luna', ...(entidad.etiquetas ?? [])],
  };
}

function nodoConector(entidad: EntidadIA, ahora: number): Nodo {
  return {
    id: idIA(entidad.id),
    tipo: 'conector',
    titulo: entidad.titulo,
    formato: 'enlace',
    ref: entidad.ref,
    alcance: entidad.alcance,
    dueno: entidad.dueno,
    capas: ['ia', 'conector', 'luna'],
    t_creado: ahora,
    t_actividad: entidad.t_actividad ?? ahora,
    peso: Math.max(0.2, Math.min(1, entidad.peso ?? 0.6)),
    tema: 'ia',
    categoria: 'conector',
    etiquetas: ['ia', 'conector', 'luna', ...(entidad.etiquetas ?? [])],
  };
}

function nodoDeEntidad(entidad: EntidadIA, ahora: number): Nodo {
  switch (entidad.tipo) {
    case 'astraura':
      return nodoAstraura(entidad, ahora);
    case 'agente':
      return nodoAgente(entidad, ahora);
    case 'bot':
      return nodoBot(entidad, ahora);
    case 'habilidad':
      return nodoHabilidad(entidad, ahora);
    case 'conector':
      return nodoConector(entidad, ahora);
    default:
      return nodoAgente(entidad, ahora);
  }
}

export function huecosIA(entrada: EntradaPlantillaIA): HuecoIA[] {
  const huecos: HuecoIA[] = [];
  const ids = new Set(entrada.entidades.map((e) => e.id));
  const astraura = entrada.entidades.find((e) => e.tipo === 'astraura');

  if (!astraura) {
    huecos.push({
      entidadId: 'sistema',
      motivo: 'astraura-ausente',
      detalle: 'No hay entidad Astraura en el centro del grafo IA',
    });
  }

  for (const entidad of entrada.entidades) {
    if (!entidad.ref.trim()) {
      huecos.push({
        entidadId: entidad.id,
        motivo: 'entidad-sin-ref',
        detalle: `La entidad "${entidad.titulo}" no tiene referencia para abrirse`,
      });
    }
    if (entidad.tipo === 'agente' && !entidad.cerebroId) {
      huecos.push({
        entidadId: entidad.id,
        motivo: 'agente-sin-cerebro',
        detalle: `El agente "${entidad.titulo}" no tiene cerebro asignado`,
      });
    }
    if (entidad.tipo === 'habilidad' && !entrada.entidades.some((e) => e.tipo === 'conector')) {
      huecos.push({
        entidadId: entidad.id,
        motivo: 'habilidad-sin-conector',
        detalle: `La habilidad "${entidad.titulo}" no tiene conectores disponibles`,
      });
    }
  }

  for (const llamada of entrada.llamadas) {
    if (!ids.has(llamada.de) || !ids.has(llamada.a)) {
      huecos.push({
        entidadId: llamada.a,
        motivo: 'llamada-huerfana',
        detalle: `La llamada ${llamada.de} → ${llamada.a} referencia una entidad inexistente`,
      });
    }
  }

  return huecos;
}

function registrarHijo(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

export function construirGrafoIA(entrada: EntradaPlantillaIA): PlantillaIA {
  const ahora = entrada.ahora ?? Date.now();
  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const huecos = huecosIA(entrada);

  const astraura = entrada.entidades.find((e) => e.tipo === 'astraura');
  const astrauraId = astraura ? idIA(astraura.id) : null;

  for (const entidad of entrada.entidades) {
    const id = idIA(entidad.id);
    let padre: string | null = null;

    if (entidad.tipo === 'astraura') {
      padre = null;
    } else if (entidad.tipo === 'agente' || entidad.tipo === 'bot') {
      padre = astrauraId;
    } else if (entidad.tipo === 'habilidad' || entidad.tipo === 'conector') {
      const agentes = entrada.entidades.filter((e) => e.tipo === 'agente');
      if (agentes.length > 0) {
        padre = idIA(agentes[0].id);
      } else if (astrauraId) {
        padre = astrauraId;
      }
    }

    padres.set(id, padre);
    anadirNodo(grafo, nodoDeEntidad(entidad, ahora));

    if (padre && grafo.nodos.has(padre)) {
      anadirArista(grafo, { de: padre, a: id, tipo: 'contiene', t: ahora, intensidad: 0.9 });
      registrarHijo(grafo, padre, id);
    }
  }

  for (const llamada of entrada.llamadas) {
    const de = idIA(llamada.de);
    const a = idIA(llamada.a);
    if (!grafo.nodos.has(de) || !grafo.nodos.has(a)) continue;
    anadirArista(grafo, {
      de,
      a,
      tipo: llamada.tipo,
      t: llamada.t,
      intensidad: llamada.intensidad ?? 0.7,
    });
  }

  return { grafo, astrauraId, huecos, padres };
}

export function filtroPorCerebro(plantilla: PlantillaIA, cerebroId: string): string[] {
  const ids: string[] = [];
  for (const [id, nodo] of plantilla.grafo.nodos.entries()) {
    if (nodo.capas.some((c) => c === `cerebro:${cerebroId}`)) {
      ids.push(id);
    }
  }
  return ids;
}

export function filtroPorGrupo(plantilla: PlantillaIA, grupoId: string): string[] {
  const ids: string[] = [];
  for (const [id, nodo] of plantilla.grafo.nodos.entries()) {
    if (nodo.capas.some((c) => c === `grupo:${grupoId}`)) {
      ids.push(id);
    }
  }
  return ids;
}

export function filtroPorEstado(plantilla: PlantillaIA, estado: string): string[] {
  const ids: string[] = [];
  for (const [id, nodo] of plantilla.grafo.nodos.entries()) {
    if (nodo.etiquetas.includes(estado)) {
      ids.push(id);
    }
  }
  return ids;
}

export function entidadesActivas(plantilla: PlantillaIA): string[] {
  const ahora = Date.now();
  const ids: string[] = [];
  for (const [id, nodo] of plantilla.grafo.nodos.entries()) {
    if (nodo.tipo === 'agente' || nodo.tipo === 'bot') {
      const inactividad = ahora - nodo.t_actividad;
      if (inactividad < 5 * 60 * 1000) {
        ids.push(id);
      }
    }
  }
  return ids;
}