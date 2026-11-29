/**
 * plantilla-cultura — Plantilla Cultura del motor Ramas 4D (MV1125Nb).
 * Obras, autores, corrientes e influencias como ramas, con ejes de lugar y época.
 *
 * Módulo PURO: no lee disco, red ni procesos. El grafo lleva REFERENCIAS
 * (`ref`), nunca contenido privado: lo que no es público no entra salvo que
 * sea del propio observador. La disposición la calcula el visor.
 */

import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type TipoElementoCultural = 'obra' | 'autor' | 'corriente' | 'lugar' | 'epoca';

export interface ElementoCultural {
  id: string;
  titulo: string;
  tipo: TipoElementoCultural;
  /** Cómo abrirlo (ruta del OS, id de archivo o URL); nunca el contenido. */
  ref: string;
  alcance?: AlcanceNodo;
  dueno?: string;
  /** Obra: id del autor. */
  autorId?: string;
  /** Obra o autor: id de la corriente. */
  corrienteId?: string;
  /** Id del lugar de origen (elemento de tipo `lugar`). */
  lugarId?: string;
  /** Id de la época (elemento de tipo `epoca`). */
  epocaId?: string;
  /** Marca temporal de la obra o del hecho (ms desde época). */
  fecha?: number;
  tema?: string;
}

export interface InfluenciaCultural {
  /** Quien influye. */
  de: string;
  /** Quien recibe la influencia. */
  a: string;
  intensidad?: number;
}

export interface EntradaPlantillaCultura {
  elementos: ElementoCultural[];
  influencias?: InfluenciaCultural[];
  ahora?: number;
  /** Quien mira: sus elementos privados sí entran; los ajenos nunca. */
  observadorId?: string;
}

export type MotivoHuecoCultura =
  | 'obra-sin-autor'
  | 'sin-lugar'
  | 'sin-epoca'
  | 'sin-ref'
  | 'influencia-ausente'
  | 'elemento-duplicado';

export interface HuecoCultura {
  elementoId: string;
  motivo: MotivoHuecoCultura;
  detalle: string;
}

export interface PlantillaCultura {
  grafo: Grafo4D;
  huecos: HuecoCultura[];
  /** Eje de lugar: id de nodo del lugar → ids de nodo que nacen allí. */
  porLugar: Map<string, string[]>;
  /** Eje de época: id de nodo de la época → ids de nodo de esa época. */
  porEpoca: Map<string, string[]>;
  /** Padre de cada nodo (null = raíz), para la disposición radial. */
  padres: Map<string, string | null>;
  /** Elementos que se dejaron fuera por ser privados de otra persona. */
  omitidos: number;
}

export const ETIQUETA_TIPO_CULTURAL: Record<TipoElementoCultural, string> = {
  obra: 'obra',
  autor: 'autor',
  corriente: 'corriente',
  lugar: 'lugar',
  epoca: 'época',
};

const PREFIJO = 'cul:';

export function idCultural(id: string): string {
  return `${PREFIJO}${id}`;
}

/** Lo privado ajeno nunca aparece; lo propio, lo público y lo compartido sí. */
export function esVisibleCultural(e: ElementoCultural, observadorId?: string): boolean {
  const alcance = e.alcance ?? 'publico';
  if (alcance !== 'privado') return true;
  return observadorId !== undefined && e.dueno === observadorId;
}

/** Huecos reales: obras sin autor, sin lugar o época, sin referencia, repetidas
 *  o influencias que apuntan fuera. No inventa nada para rellenarlos. */
export function huecosDeCultura(
  elementos: readonly ElementoCultural[],
  influencias: readonly InfluenciaCultural[] = [],
): HuecoCultura[] {
  const huecos: HuecoCultura[] = [];
  const ids = new Set<string>();
  for (const e of elementos) {
    if (ids.has(e.id)) {
      huecos.push({
        elementoId: e.id,
        motivo: 'elemento-duplicado',
        detalle: `"${e.titulo}" se repite en la constelación`,
      });
      continue;
    }
    ids.add(e.id);
    if (!e.ref.trim()) {
      huecos.push({ elementoId: e.id, motivo: 'sin-ref', detalle: `"${e.titulo}" no tiene referencia para abrirse` });
    }
    if (e.tipo === 'obra' && !e.autorId) {
      huecos.push({ elementoId: e.id, motivo: 'obra-sin-autor', detalle: `La obra "${e.titulo}" no tiene autor` });
    }
    if ((e.tipo === 'obra' || e.tipo === 'autor') && !e.lugarId) {
      huecos.push({ elementoId: e.id, motivo: 'sin-lugar', detalle: `"${e.titulo}" no tiene lugar` });
    }
    if ((e.tipo === 'obra' || e.tipo === 'autor') && !e.epocaId) {
      huecos.push({ elementoId: e.id, motivo: 'sin-epoca', detalle: `"${e.titulo}" no tiene época` });
    }
  }
  for (const i of influencias) {
    if (!ids.has(i.de) || !ids.has(i.a)) {
      huecos.push({
        elementoId: i.a,
        motivo: 'influencia-ausente',
        detalle: `La influencia ${i.de} → ${i.a} apunta a algo que no está en la constelación`,
      });
    }
  }
  return huecos;
}

/** Elementos culturales de una comunidad: sus etiquetas de biblioteca son corrientes
 *  y sus eventos, obras (solo referencias `/evento/<slug>`, nunca contenido). */
export function elementosDeComunidad(datos: {
  slug: string;
  eventSlugs: readonly string[];
  libraryTags: readonly string[];
}): EntradaPlantillaCultura {
  const normalizar = (s: string): string =>
    s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, '-');

  const corrientes: ElementoCultural[] = datos.libraryTags.map((tag) => ({
    id: `${datos.slug}:corriente:${tag}`,
    titulo: tag,
    tipo: 'corriente',
    ref: `/library?tag=${encodeURIComponent(tag)}`,
  }));

  // Para cada corriente, encontrar en qué slugs aparece su nombre normalizado
  // Solo asignar la corriente si coincide con EXACTAMENTE UN evento (evita falsos positivos)
  const tagNormToCorriente = new Map<string, ElementoCultural>();
  for (const c of corrientes) {
    tagNormToCorriente.set(normalizar(c.titulo), c);
  }

  const slugMatches = new Map<string, string[]>(); // slug -> matching tagNorms
  for (const slug of datos.eventSlugs) {
    const slugNorm = normalizar(slug);
    const matches: string[] = [];
    for (const [tagNorm, corriente] of tagNormToCorriente) {
      if (slugNorm.includes(tagNorm)) {
        matches.push(tagNorm);
      }
    }
    if (matches.length > 0) {
      slugMatches.set(slug, matches);
    }
  }

  // Contar cuántos slugs coincide cada tagNorm
  const tagNormCount = new Map<string, number>();
  for (const matches of slugMatches.values()) {
    for (const tagNorm of matches) {
      tagNormCount.set(tagNorm, (tagNormCount.get(tagNorm) ?? 0) + 1);
    }
  }

  // Solo los tagNorms que coinciden con EXACTAMENTE UN slug son válidos
  const validTagNorms = new Set<string>();
  for (const [tagNorm, count] of tagNormCount) {
    if (count === 1) validTagNorms.add(tagNorm);
  }

  const obras: ElementoCultural[] = datos.eventSlugs.map((slug) => {
    const matches = slugMatches.get(slug) ?? [];
    const uniqueMatch = matches.find((tagNorm) => validTagNorms.has(tagNorm));
    const corriente = uniqueMatch ? tagNormToCorriente.get(uniqueMatch) : undefined;
    return {
      id: `${datos.slug}:obra:${slug}`,
      titulo: slug.split('-').join(' '),
      tipo: 'obra',
      ref: `/evento/${slug}`,
      corrienteId: corriente?.id,
    };
  });
  return { elementos: [...corrientes, ...obras] };
}

function nodoCultural(e: ElementoCultural, ahora: number): Nodo {
  const fecha = e.fecha ?? ahora;
  return {
    id: idCultural(e.id),
    tipo: e.tipo === 'autor' ? 'entidad' : e.tipo,
    titulo: e.titulo,
    formato: 'enlace',
    ref: e.ref,
    alcance: e.alcance ?? 'publico',
    dueno: e.dueno ?? 'sistema',
    capas: ['cultura', e.tipo, ...(e.epocaId ? [`epoca:${e.epocaId}`] : [])],
    t_creado: fecha,
    t_actividad: fecha,
    peso: e.tipo === 'obra' ? 0.6 : 0.8,
    tema: e.tema,
    categoria: `cultura-${e.tipo}`,
    etiquetas: ['cultura', e.tipo, ...(e.lugarId ? [`lugar:${e.lugarId}`] : [])],
  };
}

function enlazar(
  grafo: Grafo4D,
  padres: Map<string, string | null>,
  de: string,
  a: string,
  tipo: string,
  t: number,
  intensidad: number,
): void {
  if (!anadirArista(grafo, { de, a, tipo, t, intensidad })) return;
  const hijos = grafo.ramas.get(de) ?? [];
  if (!hijos.includes(a)) {
    hijos.push(a);
    grafo.ramas.set(de, hijos);
  }
  // Solo la pertenencia da padre: una influencia cruzada no puede formar ciclos.
  if (tipo === 'contiene' && !padres.get(a)) padres.set(a, de);
}

function agrupar(mapa: Map<string, string[]>, clave: string, nodoId: string): void {
  const lista = mapa.get(clave) ?? [];
  lista.push(nodoId);
  mapa.set(clave, lista);
}

export function construirGrafoCultura(entrada: EntradaPlantillaCultura): PlantillaCultura {
  const ahora = entrada.ahora ?? Date.now();
  const visibles = entrada.elementos.filter((e) => esVisibleCultural(e, entrada.observadorId));
  const omitidos = entrada.elementos.length - visibles.length;
  const influencias = entrada.influencias ?? [];
  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const porLugar = new Map<string, string[]>();
  const porEpoca = new Map<string, string[]>();

  for (const e of visibles) {
    if (anadirNodo(grafo, nodoCultural(e, ahora))) padres.set(idCultural(e.id), null);
  }

  for (const e of visibles) {
    const id = idCultural(e.id);
    if (!grafo.nodos.has(id)) continue;
    const t = e.fecha ?? ahora;
    if (e.autorId) enlazar(grafo, padres, idCultural(e.autorId), id, 'contiene', t, 1);
    if (e.corrienteId) enlazar(grafo, padres, idCultural(e.corrienteId), id, 'contiene', t, 0.8);
    if (e.lugarId && grafo.nodos.has(idCultural(e.lugarId))) agrupar(porLugar, idCultural(e.lugarId), id);
    if (e.epocaId && grafo.nodos.has(idCultural(e.epocaId))) agrupar(porEpoca, idCultural(e.epocaId), id);
  }

  for (const i of influencias) {
    enlazar(grafo, padres, idCultural(i.de), idCultural(i.a), 'deriva', ahora, i.intensidad ?? 0.7);
  }

  return { grafo, huecos: huecosDeCultura(entrada.elementos, influencias), porLugar, porEpoca, padres, omitidos };
}
