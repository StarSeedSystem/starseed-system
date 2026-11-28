import type { Grafo4D, Nodo, Arista } from './modelo';

export interface SugerenciaAcomodo {
  id: string;
  tipo: 'agrupacion' | 'etiqueta' | 'enlace' | 'duplicado';
  nodoId: string;
  detalle: string;
  confianza: number;
  accion?: () => void;
}

export interface PesosVista {
  [parClave: string]: number;
}

export interface ContextoAcomodo {
  dueno?: string;
  soloPropio?: boolean;
  aceptarSolo?: boolean;
}

const UMBRAL_CONFIANZA_AGRUPACION = 0.6;
const UMBRAL_CONFIANZA_ETIQUETA = 0.4;
const UMBRAL_CONFIANZA_ENLACE = 0.65;
const MAX_SUGERENCIAS = 20;

function clavePar(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function nodosVisibles(grafo: Grafo4D, contexto?: ContextoAcomodo): Nodo[] {
  if (!contexto?.dueno) return Array.from(grafo.nodos.values());
  if (contexto.soloPropio) {
    return Array.from(grafo.nodos.values()).filter(n => n.dueno === contexto.dueno);
  }
  return Array.from(grafo.nodos.values()).filter(n => n.dueno === contexto.dueno || n.alcance !== 'privado');
}

export function detectarAgrupaciones(grafo: Grafo4D, contexto?: ContextoAcomodo): SugerenciaAcomodo[] {
  const nodos = nodosVisibles(grafo, contexto);
  const sugerencias: SugerenciaAcomodo[] = [];
  const porTema = new Map<string, Nodo[]>();
  const porCategoria = new Map<string, Nodo[]>();

  for (const nodo of nodos) {
    if (nodo.tema) {
      const arr = porTema.get(nodo.tema) ?? [];
      arr.push(nodo);
      porTema.set(nodo.tema, arr);
    }
    if (nodo.categoria) {
      const arr = porCategoria.get(nodo.categoria) ?? [];
      arr.push(nodo);
      porCategoria.set(nodo.categoria, arr);
    }
  }

  for (const [tema, miembros] of porTema) {
    if (miembros.length >= 2) {
      const confianza = Math.min(0.9, 0.5 + miembros.length * 0.1);
      if (confianza >= UMBRAL_CONFIANZA_AGRUPACION) {
        sugerencias.push({
          id: `agrupacion-tema-${tema}`,
          tipo: 'agrupacion',
          nodoId: miembros[0].id,
          detalle: `Agrupar ${miembros.length} nodos por tema «${tema}»`,
          confianza,
        });
      }
    }
  }

  for (const [categoria, miembros] of porCategoria) {
    if (miembros.length >= 2) {
      const confianza = Math.min(0.9, 0.5 + miembros.length * 0.1);
      if (confianza >= UMBRAL_CONFIANZA_AGRUPACION) {
        sugerencias.push({
          id: `agrupacion-categoria-${categoria}`,
          tipo: 'agrupacion',
          nodoId: miembros[0].id,
          detalle: `Agrupar ${miembros.length} nodos por categoría «${categoria}»`,
          confianza,
        });
      }
    }
  }

  return sugerencias.slice(0, MAX_SUGERENCIAS);
}

export function sugerirEtiquetasFaltantes(grafo: Grafo4D, contexto?: ContextoAcomodo): SugerenciaAcomodo[] {
  const nodos = nodosVisibles(grafo, contexto);
  const sugerencias: SugerenciaAcomodo[] = [];
  const etiquetasPorGrupo = new Map<string, Map<string, number>>();

  for (const nodo of nodos) {
    const clave = nodo.tema ?? nodo.categoria ?? 'general';
    const mapa = etiquetasPorGrupo.get(clave) ?? new Map();
    for (const etiqueta of nodo.etiquetas) {
      mapa.set(etiqueta, (mapa.get(etiqueta) ?? 0) + 1);
    }
    etiquetasPorGrupo.set(clave, mapa);
  }

  for (const nodo of nodos) {
    const clave = nodo.tema ?? nodo.categoria ?? 'general';
    const mapa = etiquetasPorGrupo.get(clave);
    if (!mapa) continue;

    const etiquetasComunes = Array.from(mapa.entries())
      .filter(([etiqueta, cuenta]) => cuenta >= 1 && !nodo.etiquetas.includes(etiqueta))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);

    for (const [etiqueta, cuenta] of etiquetasComunes) {
      const confianza = Math.min(0.85, 0.3 + cuenta * 0.15);
      if (confianza >= UMBRAL_CONFIANZA_ETIQUETA) {
        sugerencias.push({
          id: `etiqueta-${nodo.id}-${etiqueta}`,
          tipo: 'etiqueta',
          nodoId: nodo.id,
          detalle: `Añadir etiqueta «${etiqueta}» (usada en ${cuenta} nodo${cuenta > 1 ? 's' : ''} similar${cuenta > 1 ? 'es' : ''})`,
          confianza,
        });
      }
    }
  }

  return sugerencias.slice(0, MAX_SUGERENCIAS);
}

export function sugerirEnlacesFaltantes(grafo: Grafo4D, contexto?: ContextoAcomodo): SugerenciaAcomodo[] {
  const nodos = nodosVisibles(grafo, contexto);
  const sugerencias: SugerenciaAcomodo[] = [];
  const aristasExistentes = new Set<string>();

  for (const arista of grafo.aristas) {
    aristasExistentes.add(clavePar(arista.de, arista.a));
  }

  const porTema = new Map<string, Nodo[]>();
  const porCategoria = new Map<string, Nodo[]>();

  for (const nodo of nodos) {
    if (nodo.tema) {
      const arr = porTema.get(nodo.tema) ?? [];
      arr.push(nodo);
      porTema.set(nodo.tema, arr);
    }
    if (nodo.categoria) {
      const arr = porCategoria.get(nodo.categoria) ?? [];
      arr.push(nodo);
      porCategoria.set(nodo.categoria, arr);
    }
  }

  function procesarGrupos(grupos: Map<string, Nodo[]>, tipo: string) {
    for (const [, miembros] of grupos) {
      for (let i = 0; i < miembros.length; i++) {
        for (let j = i + 1; j < miembros.length; j++) {
          const a = miembros[i];
          const b = miembros[j];
          const clave = clavePar(a.id, b.id);
          if (!aristasExistentes.has(clave)) {
            const confianza = Math.min(0.85, 0.5 + (a.tema === b.tema ? 0.2 : 0) + (a.categoria === b.categoria ? 0.15 : 0));
            if (confianza >= UMBRAL_CONFIANZA_ENLACE) {
              sugerencias.push({
                id: `enlace-${a.id}-${b.id}`,
                tipo: 'enlace',
                nodoId: a.id,
                detalle: `Vincular con «${b.titulo}» (mismo ${tipo})`,
                confianza,
              });
            }
          }
        }
      }
    }
  }

  procesarGrupos(porTema, 'tema');
  procesarGrupos(porCategoria, 'categoría');

  return sugerencias.slice(0, MAX_SUGERENCIAS);
}

export function detectarDuplicados(grafo: Grafo4D, contexto?: ContextoAcomodo): SugerenciaAcomodo[] {
  const nodos = nodosVisibles(grafo, contexto);
  const sugerencias: SugerenciaAcomodo[] = [];
  const vistos = new Map<string, Nodo>();

  for (const nodo of nodos) {
    const clave = `${nodo.titulo}|${nodo.ref}`;
    const existente = vistos.get(clave);
    if (existente) {
      sugerencias.push({
        id: `duplicado-${nodo.id}`,
        tipo: 'duplicado',
        nodoId: nodo.id,
        detalle: `Duplicado de «${existente.titulo}» (misma referencia)`,
        confianza: 0.95,
      });
    } else {
      vistos.set(clave, nodo);
    }
  }

  return sugerencias.slice(0, MAX_SUGERENCIAS);
}

export function aprenderDeUso(grafo: Grafo4D, nodosUsadosJuntos: string[], pesosActuales: PesosVista): PesosVista {
  const nuevosPesos = { ...pesosActuales };
  const increment = 1;

  for (let i = 0; i < nodosUsadosJuntos.length; i++) {
    for (let j = i + 1; j < nodosUsadosJuntos.length; j++) {
      const clave = clavePar(nodosUsadosJuntos[i], nodosUsadosJuntos[j]);
      nuevosPesos[clave] = (nuevosPesos[clave] ?? 0) + increment;
    }
  }

  return nuevosPesos;
}

export function AcomodoSugerencia(grafo: Grafo4D, contexto?: ContextoAcomodo): SugerenciaAcomodo[] {
  const todas: SugerenciaAcomodo[] = [
    ...detectarAgrupaciones(grafo, contexto),
    ...sugerirEtiquetasFaltantes(grafo, contexto),
    ...sugerirEnlacesFaltantes(grafo, contexto),
    ...detectarDuplicados(grafo, contexto),
  ];

  todas.sort((a, b) => b.confianza - a.confianza);
  return todas.slice(0, MAX_SUGERENCIAS);
}