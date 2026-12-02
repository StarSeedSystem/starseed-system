import type { Grafo4D, Nodo } from './modelo';
import { filtrarGrafoPorCapasQuintaDimension } from './capas';

export type Identificadores = readonly string[] | ReadonlySet<string>;

export interface Observador {
  id: string;
  contactos?: Identificadores;
  grupos?: Identificadores;
  comunidades?: Identificadores;
}

function esLista(identificadores: Identificadores): identificadores is readonly string[] {
  return Array.isArray(identificadores);
}

function contiene(identificadores: Identificadores | undefined, id: string): boolean {
  if (!identificadores) {
    return false;
  }
  return esLista(identificadores)
    ? identificadores.includes(id)
    : identificadores.has(id);
}

export function visiblePara(nodo: Nodo, observador: Observador): boolean {
  if (nodo.dueno === observador.id) {
    return true;
  }
  switch (nodo.alcance) {
    case 'publico':
      return true;
    case 'contactos':
      return contiene(observador.contactos, nodo.dueno);
    case 'grupo':
      return contiene(observador.grupos, nodo.dueno);
    case 'comunidad':
      return contiene(observador.comunidades, nodo.dueno);
    case 'privado':
      return false;
    default:
      return false;
  }
}

function copiarReferencia(nodo: Nodo): Nodo {
  const copia: Nodo = {
    id: nodo.id,
    tipo: nodo.tipo,
    titulo: nodo.titulo,
    formato: nodo.formato,
    ref: nodo.ref,
    alcance: nodo.alcance,
    dueno: nodo.dueno,
    capas: [...nodo.capas],
    t_creado: nodo.t_creado,
    t_actividad: nodo.t_actividad,
    peso: nodo.peso,
    etiquetas: [...nodo.etiquetas],
  };
  if (nodo.tema !== undefined) {
    copia.tema = nodo.tema;
  }
  if (nodo.categoria !== undefined) {
    copia.categoria = nodo.categoria;
  }
  return copia;
}

export function podarGrafo(grafo: Grafo4D, observador: Observador): Grafo4D {
  const nodos = new Map<string, Nodo>();
  for (const [id, nodo] of grafo.nodos.entries()) {
    if (visiblePara(nodo, observador)) {
      nodos.set(id, copiarReferencia(nodo));
    }
  }

  const aristas = grafo.aristas.filter(
    (arista) => nodos.has(arista.de) && nodos.has(arista.a)
  );

  const ramas = new Map<string, string[]>();
  for (const [padreId, hijos] of grafo.ramas.entries()) {
    if (!nodos.has(padreId)) {
      continue;
    }
    const hijosVisibles = hijos.filter((hijoId) => nodos.has(hijoId));
    if (hijosVisibles.length > 0) {
      ramas.set(padreId, hijosVisibles);
    }
  }

  return { nodos, aristas, ramas };
}

export interface CentroPerspectiva {
  tipo: 'persona' | 'grupo' | 'comunidad' | 'neurona';
  id: string;
  alcancePropio?: 'privado' | 'contactos' | 'grupo' | 'comunidad' | 'publico';
}

export function perspectiva(
  grafo: Grafo4D,
  centro: CentroPerspectiva,
  observador: Observador
): Grafo4D {
  const centroId = centro.id;
  const centroNodo = grafo.nodos.get(centroId);

  if (!centroNodo) {
    return { nodos: new Map(), aristas: [], ramas: new Map() };
  }

  const sistemaCentro = capaNombreASistema(centroNodo.capas[0] ?? 'general');
  const filtroCapas = { sistema: [sistemaCentro] };

  return filtrarGrafoPorCapasQuintaDimension(grafo, filtroCapas, observador);
}

function capaNombreASistema(capa: string): string {
  const mapa: Record<string, string> = {
    politico: 'politico',
    educativo: 'educativo',
    cultural: 'cultural',
    social: 'social',
    ia: 'ia',
    creacion: 'creacion',
    metagenesis: 'metagenesis',
  };
  return mapa[capa] || capa;
}

export function filtrarPorCapas(grafo: Grafo4D, capasFiltro: string[]): Grafo4D {
  if (capasFiltro.length === 0) {
    return { ...grafo };
  }

  const nodosFiltrados = new Map<string, Nodo>();
  grafo.nodos.forEach((nodo, id) => {
    const coincide = capasFiltro.some((capa) => nodo.capas.some((c) => c.startsWith(capa)));
    if (coincide) {
      nodosFiltrados.set(id, copiarReferencia(nodo));
    }
  });

  const idsFiltrados = new Set(nodosFiltrados.keys());

  const aristasFiltradas = grafo.aristas.filter(
    (arista) => idsFiltrados.has(arista.de) && idsFiltrados.has(arista.a)
  );

  const ramasFiltradas = new Map<string, string[]>();
  grafo.ramas.forEach((hijos, padreId) => {
    if (!idsFiltrados.has(padreId)) {
      return;
    }
    const hijosVisibles = hijos.filter((hijoId) => idsFiltrados.has(hijoId));
    if (hijosVisibles.length > 0) {
      ramasFiltradas.set(padreId, hijosVisibles);
    }
  });

  return {
    nodos: nodosFiltrados,
    aristas: aristasFiltradas,
    ramas: ramasFiltradas,
  };
}
