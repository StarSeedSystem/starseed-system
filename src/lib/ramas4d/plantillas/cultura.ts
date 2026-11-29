/**
 * plantilla-cultura — Plantilla Cultura del motor Ramas 4D (MV1125T).
 * Obras, autores, corrientes, influencias, lugares y épocas.
 *
 * Módulo PURO: no lee disco, red ni procesos. El grafo lleva REFERENCIAS
 * (`ref`), nunca contenido privado. La disposición la calcula el visor.
 */

import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type TipoObra = 'literatura' | 'musica' | 'arte' | 'cine' | 'teatro' | 'danza' | 'arquitectura' | 'diseno' | 'fotografia' | string;
export type TipoCorriente = 'movimiento' | 'escuela' | 'estilo' | 'periodo' | string;
export type TipoInfluencia = 'directa' | 'indirecta' | 'inspiracion' | 'respuesta' | 'colaboracion';

export interface ObraCultura {
  id: string;
  titulo: string;
  tipo: TipoObra;
  autorId: string;
  corrienteIds: string[];
  lugarId?: string;
  epocaId?: string;
  t_creado?: number;
  t_actividad?: number;
}

export interface AutorCultura {
  id: string;
  nombre: string;
  nacionalidad?: string;
  nacimiento?: number;
  fallecimiento?: number;
  obras: string[];
  influencias: string[];
}

export interface CorrienteCultura {
  id: string;
  nombre: string;
  tipo: TipoCorriente;
  descripcion: string;
  epocaId?: string;
  lugarId?: string;
  autores: string[];
  obras: string[];
  influencias: string[];
}

export interface LugarCultura {
  id: string;
  nombre: string;
  region?: string;
  coordenadas?: { lat: number; lng: number };
}

export interface EpocaCultura {
  id: string;
  nombre: string;
  inicio: number;
  fin?: number;
  descripcion: string;
}

export interface InfluenciaCultura {
  de: string;
  a: string;
  tipo: TipoInfluencia;
  intensidad: number;
  nota?: string;
}

export interface EntradaPlantillaCultura {
  obras: ObraCultura[];
  autores: AutorCultura[];
  corrientes: CorrienteCultura[];
  lugares: LugarCultura[];
  epocas: EpocaCultura[];
  influencias: InfluenciaCultura[];
  ahora?: number;
  dueno?: string;
  alcance?: AlcanceNodo;
}

export type MotivoHuecoCultura =
  | 'obra-sin-autor'
  | 'obra-sin-corriente'
  | 'autor-sin-obras'
  | 'corriente-sin-autores'
  | 'corriente-sin-obras'
  | 'lugar-sin-nombre'
  | 'epoca-sin-rango'
  | 'influencia-rota';

export interface HuecoCultura {
  entidadId: string;
  motivo: MotivoHuecoCultura;
  detalle: string;
}

export interface PlantillaCultura {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoCultura[];
  padres: Map<string, string | null>;
  brillo: Map<string, number>;
}

function limitar01(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.min(1, Math.max(0, valor));
}

function brilloDeActividad(t_actividad: number, ahora: number): number {
  const diffMs = ahora - t_actividad;
  const anios = diffMs / (1000 * 60 * 60 * 24 * 365);
  if (anios <= 1) return 1;
  if (anios <= 10) return 0.7;
  if (anios <= 50) return 0.5;
  return 0.3;
}

const PREFIJO = 'cul:';

function idNucleo(): string {
  return `${PREFIJO}nucleo:cultura`;
}

function idObra(id: string): string {
  return `${PREFIJO}obra:${id}`;
}

function idAutor(id: string): string {
  return `${PREFIJO}autor:${id}`;
}

function idCorriente(id: string): string {
  return `${PREFIJO}corriente:${id}`;
}

function idLugar(id: string): string {
  return `${PREFIJO}lugar:${id}`;
}

function idEpoca(id: string): string {
  return `${PREFIJO}epoca:${id}`;
}

function idInfluencia(de: string, a: string): string {
  return `${PREFIJO}infl:${de}->${a}`;
}

function tipoDeObra(tipo: TipoObra): string {
  switch (tipo) {
    case 'literatura': return 'publicacion';
    case 'musica': return 'archivo';
    case 'arte': return 'archivo';
    case 'cine': return 'archivo';
    case 'teatro': return 'proceso';
    case 'danza': return 'proceso';
    case 'arquitectura': return 'entidad';
    case 'diseno': return 'archivo';
    case 'fotografia': return 'archivo';
    default: return 'publicacion';
  }
}

function nodoNucleo(ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idNucleo(),
    tipo: 'proyecto',
    titulo: 'Cultura',
    formato: 'flujo',
    ref: '/cultura',
    alcance,
    dueno,
    capas: ['cultura', 'nucleo'],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 1,
    tema: 'cultura',
    categoria: 'nucleo-cultural',
    etiquetas: ['cultura', 'nucleo', 'obras', 'autores', 'corrientes'],
  };
}

function nodoObra(obra: ObraCultura, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idObra(obra.id),
    tipo: tipoDeObra(obra.tipo),
    titulo: obra.titulo,
    formato: obra.tipo,
    ref: `/cultura/obras/${encodeURIComponent(obra.id)}`,
    alcance,
    dueno,
    capas: ['cultura', 'obra', obra.tipo, ...obra.corrienteIds],
    t_creado: obra.t_creado ?? ahora,
    t_actividad: obra.t_actividad ?? ahora,
    peso: 0.8,
    tema: 'cultura',
    categoria: 'obra-cultural',
    etiquetas: ['cultura', 'obra', `tipo:${obra.tipo}`, `autor:${obra.autorId}`, ...obra.corrienteIds.map((c) => `corriente:${c}`), ...(obra.lugarId ? [`lugar:${obra.lugarId}`] : []), ...(obra.epocaId ? [`epoca:${obra.epocaId}`] : [])],
  };
}

function nodoAutor(autor: AutorCultura, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  const vivo = !autor.fallecimiento || autor.fallecimiento > ahora;
  return {
    id: idAutor(autor.id),
    tipo: 'entidad',
    titulo: autor.nombre,
    formato: 'enlace',
    ref: `/cultura/autores/${encodeURIComponent(autor.id)}`,
    alcance,
    dueno,
    capas: ['cultura', 'autor', ...(autor.nacionalidad ? [autor.nacionalidad.toLowerCase()] : [])],
    t_creado: autor.nacimiento ?? ahora,
    t_actividad: autor.fallecimiento ?? ahora,
    peso: vivo ? 0.9 : 0.6,
    tema: 'cultura',
    categoria: 'autor',
    etiquetas: ['cultura', 'autor', ...(autor.nacionalidad ? [`nac:${autor.nacionalidad}`] : []), `obras:${autor.obras.length}`, `influencias:${autor.influencias.length}`, vivo ? 'vivo' : 'historico'],
  };
}

function nodoCorriente(corriente: CorrienteCultura, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idCorriente(corriente.id),
    tipo: 'entidad',
    titulo: corriente.nombre,
    formato: 'enlace',
    ref: `/cultura/corrientes/${encodeURIComponent(corriente.id)}`,
    alcance,
    dueno,
    capas: ['cultura', 'corriente', corriente.tipo, ...(corriente.epocaId ? [corriente.epocaId] : []), ...(corriente.lugarId ? [corriente.lugarId] : [])],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.7 + 0.3 * limitar01((corriente.autores.length + corriente.obras.length) / 20),
    tema: 'cultura',
    categoria: 'corriente-cultural',
    etiquetas: ['cultura', 'corriente', `tipo:${corriente.tipo}`, `autores:${corriente.autores.length}`, `obras:${corriente.obras.length}`, ...corriente.influencias.map((i) => `influye:${i}`)],
  };
}

function nodoLugar(lugar: LugarCultura, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idLugar(lugar.id),
    tipo: 'entidad',
    titulo: lugar.nombre,
    formato: 'enlace',
    ref: `/cultura/lugares/${encodeURIComponent(lugar.id)}`,
    alcance,
    dueno,
    capas: ['cultura', 'lugar', ...(lugar.region ? [lugar.region.toLowerCase()] : [])],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.5,
    tema: 'cultura',
    categoria: 'lugar-cultural',
    etiquetas: ['cultura', 'lugar', ...(lugar.region ? [`region:${lugar.region}`] : [])],
  };
}

function nodoEpoca(epoca: EpocaCultura, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idEpoca(epoca.id),
    tipo: 'entidad',
    titulo: epoca.nombre,
    formato: 'enlace',
    ref: `/cultura/epocas/${encodeURIComponent(epoca.id)}`,
    alcance,
    dueno,
    capas: ['cultura', 'epoca'],
    t_creado: epoca.inicio,
    t_actividad: epoca.fin ?? ahora,
    peso: 0.6,
    tema: 'cultura',
    categoria: 'epoca-cultural',
    etiquetas: ['cultura', 'epoca', `inicio:${epoca.inicio}`, ...(epoca.fin ? [`fin:${epoca.fin}`] : ['presente'])],
  };
}

function nodoInfluencia(infl: InfluenciaCultura, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idInfluencia(infl.de, infl.a),
    tipo: 'proceso',
    titulo: `Influencia: ${infl.tipo}`,
    formato: 'flujo',
    ref: `/cultura/influencias/${encodeURIComponent(infl.de)}-${encodeURIComponent(infl.a)}`,
    alcance,
    dueno,
    capas: ['cultura', 'influencia', infl.tipo],
    t_creado: ahora,
    t_actividad: ahora,
    peso: limitar01(infl.intensidad),
    tema: 'cultura',
    categoria: 'influencia-cultural',
    etiquetas: ['cultura', 'influencia', `tipo:${infl.tipo}`, `intensidad:${infl.intensidad.toFixed(2)}`, `de:${infl.de}`, `a:${infl.a}`],
  };
}

function registrarRama(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

function huecosCultura(
  obras: readonly ObraCultura[],
  autores: readonly AutorCultura[],
  corrientes: readonly CorrienteCultura[],
  lugares: readonly LugarCultura[],
  epocas: readonly EpocaCultura[],
  influencias: readonly InfluenciaCultura[],
): HuecoCultura[] {
  const huecos: HuecoCultura[] = [];
  const autoresIds = new Set(autores.map((a) => a.id));
  const corrientesIds = new Set(corrientes.map((c) => c.id));
  const lugaresIds = new Set(lugares.map((l) => l.id));
  const epocasIds = new Set(epocas.map((e) => e.id));
  const obrasIds = new Set(obras.map((o) => o.id));

  for (const obra of obras) {
    if (!autoresIds.has(obra.autorId)) {
      huecos.push({
        entidadId: obra.id,
        motivo: 'obra-sin-autor',
        detalle: `La obra "${obra.titulo}" referencia un autor inexistente "${obra.autorId}"`,
      });
    }
    if (obra.corrienteIds.length === 0) {
      huecos.push({
        entidadId: obra.id,
        motivo: 'obra-sin-corriente',
        detalle: `La obra "${obra.titulo}" no tiene corrientes asociadas`,
      });
    }
    for (const cId of obra.corrienteIds) {
      if (!corrientesIds.has(cId)) {
        huecos.push({
          entidadId: obra.id,
          motivo: 'obra-sin-corriente',
          detalle: `La obra "${obra.titulo}" referencia una corriente inexistente "${cId}"`,
        });
      }
    }
    if (obra.lugarId && !lugaresIds.has(obra.lugarId)) {
      huecos.push({
        entidadId: obra.id,
        motivo: 'influencia-rota',
        detalle: `La obra "${obra.titulo}" referencia un lugar inexistente "${obra.lugarId}"`,
      });
    }
    if (obra.epocaId && !epocasIds.has(obra.epocaId)) {
      huecos.push({
        entidadId: obra.id,
        motivo: 'influencia-rota',
        detalle: `La obra "${obra.titulo}" referencia una época inexistente "${obra.epocaId}"`,
      });
    }
  }

  for (const autor of autores) {
    if (autor.obras.length === 0) {
      huecos.push({
        entidadId: autor.id,
        motivo: 'autor-sin-obras',
        detalle: `El autor "${autor.nombre}" no tiene obras asociadas`,
      });
    }
    for (const oId of autor.obras) {
      if (!obrasIds.has(oId)) {
        huecos.push({
          entidadId: autor.id,
          motivo: 'influencia-rota',
          detalle: `El autor "${autor.nombre}" referencia una obra inexistente "${oId}"`,
        });
      }
    }
  }

  for (const corriente of corrientes) {
    if (corriente.autores.length === 0) {
      huecos.push({
        entidadId: corriente.id,
        motivo: 'corriente-sin-autores',
        detalle: `La corriente "${corriente.nombre}" no tiene autores asociados`,
      });
    }
    if (corriente.obras.length === 0) {
      huecos.push({
        entidadId: corriente.id,
        motivo: 'corriente-sin-obras',
        detalle: `La corriente "${corriente.nombre}" no tiene obras asociadas`,
      });
    }
  }

  for (const lugar of lugares) {
    if (!lugar.nombre.trim()) {
      huecos.push({
        entidadId: lugar.id,
        motivo: 'lugar-sin-nombre',
        detalle: `El lugar "${lugar.id}" no tiene nombre`,
      });
    }
  }

  for (const epoca of epocas) {
    if (epoca.inicio >= (epoca.fin ?? Infinity)) {
      huecos.push({
        entidadId: epoca.id,
        motivo: 'epoca-sin-rango',
        detalle: `La época "${epoca.nombre}" no tiene un rango temporal válido`,
      });
    }
  }

  for (const infl of influencias) {
    if (!obrasIds.has(infl.de) && !autoresIds.has(infl.de) && !corrientesIds.has(infl.de)) {
      huecos.push({
        entidadId: idInfluencia(infl.de, infl.a),
        motivo: 'influencia-rota',
        detalle: `La influencia "${infl.de} -> ${infl.a}" tiene origen inexistente`,
      });
    }
    if (!obrasIds.has(infl.a) && !autoresIds.has(infl.a) && !corrientesIds.has(infl.a)) {
      huecos.push({
        entidadId: idInfluencia(infl.de, infl.a),
        motivo: 'influencia-rota',
        detalle: `La influencia "${infl.de} -> ${infl.a}" tiene destino inexistente`,
      });
    }
  }

  return huecos;
}

export function construirGrafoCultura(entrada: EntradaPlantillaCultura): PlantillaCultura {
  const ahora = entrada.ahora ?? Date.now();
  const dueno = entrada.dueno ?? 'sistema';
  const alcance = entrada.alcance ?? 'publico';

  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const brillo = new Map<string, number>();

  const huecos = huecosCultura(
    entrada.obras,
    entrada.autores,
    entrada.corrientes,
    entrada.lugares,
    entrada.epocas,
    entrada.influencias,
  );

  const nucleo = nodoNucleo(ahora, dueno, alcance);
  anadirNodo(grafo, nucleo);
  padres.set(nucleo.id, null);
  brillo.set(nucleo.id, nucleo.peso);

  for (const autor of entrada.autores) {
    const nodo = nodoAutor(autor, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idNucleo());
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: idNucleo(), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.8 });
      registrarRama(grafo, idNucleo(), nodo.id);
    }
  }

  for (const corriente of entrada.corrientes) {
    const nodo = nodoCorriente(corriente, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idNucleo());
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: idNucleo(), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.7 });
      registrarRama(grafo, idNucleo(), nodo.id);
    }
  }

  for (const lugar of entrada.lugares) {
    const nodo = nodoLugar(lugar, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idNucleo());
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: idNucleo(), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.5 });
      registrarRama(grafo, idNucleo(), nodo.id);
    }
  }

  for (const epoca of entrada.epocas) {
    const nodo = nodoEpoca(epoca, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idNucleo());
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: idNucleo(), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.6 });
      registrarRama(grafo, idNucleo(), nodo.id);
    }
  }

  for (const obra of entrada.obras) {
    const nodo = nodoObra(obra, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idAutor(obra.autorId));
      brillo.set(nodo.id, nodo.peso);
      if (grafo.nodos.has(idAutor(obra.autorId))) {
        anadirArista(grafo, { de: idAutor(obra.autorId), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.9 });
        registrarRama(grafo, idAutor(obra.autorId), nodo.id);
      }
      for (const cId of obra.corrienteIds) {
        if (grafo.nodos.has(idCorriente(cId))) {
          anadirArista(grafo, { de: idCorriente(cId), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.7 });
          registrarRama(grafo, idCorriente(cId), nodo.id);
        }
      }
      if (obra.lugarId && grafo.nodos.has(idLugar(obra.lugarId))) {
        anadirArista(grafo, { de: idLugar(obra.lugarId), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.5 });
      }
      if (obra.epocaId && grafo.nodos.has(idEpoca(obra.epocaId))) {
        anadirArista(grafo, { de: idEpoca(obra.epocaId), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.6 });
      }
    }
  }

  const autoresIds = new Set(entrada.autores.map((a) => a.id));
  const obrasIds = new Set(entrada.obras.map((o) => o.id));
  const corrientesIds = new Set(entrada.corrientes.map((c) => c.id));

  for (const infl of entrada.influencias) {
    const nodo = nodoInfluencia(infl, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      const deId = obrasIds.has(infl.de) ? idObra(infl.de) :
                 autoresIds.has(infl.de) ? idAutor(infl.de) :
                 corrientesIds.has(infl.de) ? idCorriente(infl.de) : null;
      const aId = obrasIds.has(infl.a) ? idObra(infl.a) :
                autoresIds.has(infl.a) ? idAutor(infl.a) :
                corrientesIds.has(infl.a) ? idCorriente(infl.a) : null;
      if (!deId || !aId) continue;
      padres.set(nodo.id, deId);
      brillo.set(nodo.id, nodo.peso);
      if (grafo.nodos.has(deId)) {
        anadirArista(grafo, { de: deId, a: nodo.id, tipo: 'senal', t: ahora, intensidad: infl.intensidad });
        registrarRama(grafo, deId, nodo.id);
      }
      if (grafo.nodos.has(aId)) {
        anadirArista(grafo, { de: nodo.id, a: aId, tipo: 'senal', t: ahora, intensidad: infl.intensidad });
        registrarRama(grafo, nodo.id, aId);
      }
    }
  }

  const siguientePaso = entrada.obras
    .filter((o) => o.t_actividad === Math.max(...entrada.obras.map((x) => x.t_actividad ?? 0)))
    .map((o) => o.id)[0] ?? null;

  return { grafo, siguientePaso, huecos, padres, brillo };
}