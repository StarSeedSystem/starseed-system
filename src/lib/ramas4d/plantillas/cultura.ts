/**
 * plantilla-cultura — Plantilla Cultura del motor Ramas 4D (MV1125T).
 * Obras, autores, corrientes, influencias, lugares y épocas como galaxias vivas.
 *
 * Módulo PURO: no lee disco, red ni procesos. El grafo lleva REFERENCIAS
 * (`ref`), nunca contenido privado. La disposición la calcula el visor.
 */

import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type TipoObra =
  | 'literatura'
  | 'musica'
  | 'artes-visuales'
  | 'cine'
  | 'teatro'
  | 'danza'
  | 'arquitectura'
  | 'diseno'
  | 'fotografia'
  | 'multimedia'
  | string;

export type TipoCorriente =
  | 'movimiento'
  | 'escuela'
  | 'periodo'
  | 'estilo'
  | 'genero'
  | string;

export type TipoLugar =
  | 'ciudad'
  | 'region'
  | 'pais'
  | 'espacio-cultural'
  | 'institucion'
  | string;

export interface ObraCultural {
  id: string;
  titulo: string;
  tipo: TipoObra;
  autorId: string;
  corrienteId?: string;
  lugarId?: string;
  epocaId?: string;
  año?: number;
  ref: string;
  alcance: AlcanceNodo;
  dueno: string;
  etiquetas?: string[];
}

export interface AutorCultural {
  id: string;
  nombre: string;
  seudonimo?: string;
  nacionalidad?: string;
  añosVida?: { inicio: number; fin?: number };
  corrientes: string[];
  obrasIds: string[];
  ref: string;
  alcance: AlcanceNodo;
  dueno: string;
}

export interface CorrienteCultural {
  id: string;
  titulo: string;
  tipo: TipoCorriente;
  descripcion: string;
  epocaId?: string;
  autoresIds: string[];
  obrasIds: string[];
  influenciasIds: string[];
  ref: string;
  alcance: AlcanceNodo;
  dueno: string;
}

export interface EpocaCultural {
  id: string;
  titulo: string;
  inicio: number;
  fin?: number;
  descripcion: string;
  corrientesIds: string[];
  lugaresIds: string[];
  ref: string;
  alcance: AlcanceNodo;
  dueno: string;
}

export interface LugarCultural {
  id: string;
  titulo: string;
  tipo: TipoLugar;
  coordenadas?: { lat: number; lng: number };
  epocaIds: string[];
  corrientesIds: string[];
  autoresIds: string[];
  ref: string;
  alcance: AlcanceNodo;
  dueno: string;
}

export interface InfluenciaCultural {
  de: string;
  a: string;
  tipo: 'directa' | 'indirecta' | 'reaccion' | 'homenaje' | 'herencia';
  intensidad: number;
  nota?: string;
}

export interface EntradaPlantillaCultura {
  obras: ObraCultural[];
  autores: AutorCultural[];
  corrientes: CorrienteCultural[];
  epocas: EpocaCultural[];
  lugares: LugarCultural[];
  influencias: InfluenciaCultural[];
  ahora?: number;
  dueno?: string;
  alcance?: AlcanceNodo;
}

export type MotivoHuecoCultura =
  | 'obra-sin-autor'
  | 'autor-sin-obras'
  | 'corriente-sin-autores'
  | 'epoca-sin-corrientes'
  | 'lugar-sin-conexiones'
  | 'influencia-rota'
  | 'autor-huerfano'
  | 'obra-huerfana';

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

function brilloDeActividad(obras: number, conexiones: number, ahora: number, t_actividad: number): number {
  const base = limitar01(0.3 + 0.3 * Math.min(1, obras / 10) + 0.2 * Math.min(1, conexiones / 5));
  const diffMs = ahora - t_actividad;
  const años = diffMs / (1000 * 60 * 60 * 24 * 365);
  if (años <= 10) return base;
  if (años <= 50) return base * 0.8;
  if (años <= 100) return base * 0.6;
  return base * 0.4;
}

const PREFIJO = 'cul:';

function idObra(id: string): string {
  return `${PREFIJO}obra:${id}`;
}

function idAutor(id: string): string {
  return `${PREFIJO}autor:${id}`;
}

function idCorriente(id: string): string {
  return `${PREFIJO}corriente:${id}`;
}

function idEpoca(id: string): string {
  return `${PREFIJO}epoca:${id}`;
}

function idLugar(id: string): string {
  return `${PREFIJO}lugar:${id}`;
}

function idNucleo(): string {
  return `${PREFIJO}nucleo:cultura`;
}

function nodoObra(obra: ObraCultural, ahora: number): Nodo {
  return {
    id: idObra(obra.id),
    tipo: 'obra',
    titulo: obra.titulo,
    formato: 'enlace',
    ref: obra.ref,
    alcance: obra.alcance,
    dueno: obra.dueno,
    capas: ['cultura', 'obra', obra.tipo],
    t_creado: obra.año ? new Date(obra.año, 0, 1).getTime() : ahora,
    t_actividad: ahora,
    peso: 0.7,
    tema: 'cultura',
    categoria: 'obra-cultural',
    etiquetas: ['cultura', 'obra', `tipo:${obra.tipo}`, `autor:${obra.autorId}`, ...(obra.corrienteId ? [`corriente:${obra.corrienteId}`] : []), ...(obra.etiquetas ?? [])],
  };
}

function nodoAutor(autor: AutorCultural, ahora: number): Nodo {
  return {
    id: idAutor(autor.id),
    tipo: 'entidad',
    titulo: autor.nombre,
    formato: 'enlace',
    ref: autor.ref,
    alcance: autor.alcance,
    dueno: autor.dueno,
    capas: ['cultura', 'autor'],
    t_creado: autor.añosVida ? new Date(autor.añosVida.inicio, 0, 1).getTime() : ahora,
    t_actividad: ahora,
    peso: 0.8,
    tema: 'cultura',
    categoria: 'autor-cultural',
    etiquetas: ['cultura', 'autor', `nacionalidad:${autor.nacionalidad ?? 'desconocida'}`, `obras:${autor.obrasIds.length}`, ...autor.corrientes.map((c) => `corriente:${c}`)],
  };
}

function nodoCorriente(corriente: CorrienteCultural, ahora: number): Nodo {
  return {
    id: idCorriente(corriente.id),
    tipo: 'proyecto',
    titulo: corriente.titulo,
    formato: 'enlace',
    ref: corriente.ref,
    alcance: corriente.alcance,
    dueno: corriente.dueno,
    capas: ['cultura', 'corriente', corriente.tipo],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.9,
    tema: 'cultura',
    categoria: 'corriente-cultural',
    etiquetas: ['cultura', 'corriente', `tipo:${corriente.tipo}`, `autores:${corriente.autoresIds.length}`, `obras:${corriente.obrasIds.length}`, ...corriente.influenciasIds.map((i) => `influye:${i}`)],
  };
}

function nodoEpoca(epoca: EpocaCultural, ahora: number): Nodo {
  return {
    id: idEpoca(epoca.id),
    tipo: 'capa',
    titulo: epoca.titulo,
    formato: 'enlace',
    ref: epoca.ref,
    alcance: epoca.alcance,
    dueno: epoca.dueno,
    capas: ['cultura', 'epoca'],
    t_creado: new Date(epoca.inicio, 0, 1).getTime(),
    t_actividad: epoca.fin ? new Date(epoca.fin, 0, 1).getTime() : ahora,
    peso: 0.6,
    tema: 'cultura',
    categoria: 'epoca-cultural',
    etiquetas: ['cultura', 'epoca', `inicio:${epoca.inicio}`, ...(epoca.fin ? [`fin:${epoca.fin}`] : ['presente']), `corrientes:${epoca.corrientesIds.length}`, `lugares:${epoca.lugaresIds.length}`],
  };
}

function nodoLugar(lugar: LugarCultural, ahora: number): Nodo {
  return {
    id: idLugar(lugar.id),
    tipo: 'entidad',
    titulo: lugar.titulo,
    formato: 'enlace',
    ref: lugar.ref,
    alcance: lugar.alcance,
    dueno: lugar.dueno,
    capas: ['cultura', 'lugar', lugar.tipo],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.5,
    tema: 'cultura',
    categoria: 'lugar-cultural',
    etiquetas: ['cultura', 'lugar', `tipo:${lugar.tipo}`, `epocas:${lugar.epocaIds.length}`, `corrientes:${lugar.corrientesIds.length}`, `autores:${lugar.autoresIds.length}`, ...(lugar.coordenadas ? [`lat:${lugar.coordenadas.lat.toFixed(4)}`, `lng:${lugar.coordenadas.lng.toFixed(4)}`] : [])],
  };
}

function validarEntrada(entrada: EntradaPlantillaCultura): HuecoCultura[] {
  const huecos: HuecoCultura[] = [];
  const autoresPorId = new Map(entrada.autores.map((a) => [a.id, a]));
  const obrasPorId = new Map(entrada.obras.map((o) => [o.id, o]));
  const corrientesPorId = new Map(entrada.corrientes.map((c) => [c.id, c]));
  const epocasPorId = new Map(entrada.epocas.map((e) => [e.id, e]));
  const lugaresPorId = new Map(entrada.lugares.map((l) => [l.id, l]));

  for (const obra of entrada.obras) {
    if (!autoresPorId.has(obra.autorId)) {
      huecos.push({
        entidadId: obra.id,
        motivo: 'obra-sin-autor',
        detalle: `La obra "${obra.titulo}" referencia un autor inexistente "${obra.autorId}"`,
      });
    }
    if (obra.corrienteId && !corrientesPorId.has(obra.corrienteId)) {
      huecos.push({
        entidadId: obra.id,
        motivo: 'obra-huerfana',
        detalle: `La obra "${obra.titulo}" referencia una corriente inexistente "${obra.corrienteId}"`,
      });
    }
  }

  for (const autor of entrada.autores) {
    if (autor.obrasIds.length === 0) {
      huecos.push({
        entidadId: autor.id,
        motivo: 'autor-sin-obras',
        detalle: `El autor "${autor.nombre}" no tiene obras asociadas`,
      });
    }
    for (const obraId of autor.obrasIds) {
      if (!obrasPorId.has(obraId)) {
        huecos.push({
          entidadId: autor.id,
          motivo: 'autor-huerfano',
          detalle: `El autor "${autor.nombre}" referencia una obra inexistente "${obraId}"`,
        });
      }
    }
    for (const corrienteId of autor.corrientes) {
      if (!corrientesPorId.has(corrienteId)) {
        huecos.push({
          entidadId: autor.id,
          motivo: 'autor-huerfano',
          detalle: `El autor "${autor.nombre}" referencia una corriente inexistente "${corrienteId}"`,
        });
      }
    }
  }

  for (const corriente of entrada.corrientes) {
    if (corriente.autoresIds.length === 0) {
      huecos.push({
        entidadId: corriente.id,
        motivo: 'corriente-sin-autores',
        detalle: `La corriente "${corriente.titulo}" no tiene autores asociados`,
      });
    }
    for (const autorId of corriente.autoresIds) {
      if (!autoresPorId.has(autorId)) {
        huecos.push({
          entidadId: corriente.id,
          motivo: 'corriente-sin-autores',
          detalle: `La corriente "${corriente.titulo}" referencia un autor inexistente "${autorId}"`,
        });
      }
    }
    for (const obraId of corriente.obrasIds) {
      if (!obrasPorId.has(obraId)) {
        huecos.push({
          entidadId: corriente.id,
          motivo: 'corriente-sin-autores',
          detalle: `La corriente "${corriente.titulo}" referencia una obra inexistente "${obraId}"`,
        });
      }
    }
    for (const influenciaId of corriente.influenciasIds) {
      if (!corrientesPorId.has(influenciaId)) {
        huecos.push({
          entidadId: corriente.id,
          motivo: 'influencia-rota',
          detalle: `La corriente "${corriente.titulo}" referencia una influencia inexistente "${influenciaId}"`,
        });
      }
    }
    if (corriente.epocaId && !epocasPorId.has(corriente.epocaId)) {
      huecos.push({
        entidadId: corriente.id,
        motivo: 'corriente-sin-autores',
        detalle: `La corriente "${corriente.titulo}" referencia una época inexistente "${corriente.epocaId}"`,
      });
    }
  }

  for (const epoca of entrada.epocas) {
    if (epoca.corrientesIds.length === 0) {
      huecos.push({
        entidadId: epoca.id,
        motivo: 'epoca-sin-corrientes',
        detalle: `La época "${epoca.titulo}" no tiene corrientes asociadas`,
      });
    }
    for (const corrienteId of epoca.corrientesIds) {
      if (!corrientesPorId.has(corrienteId)) {
        huecos.push({
          entidadId: epoca.id,
          motivo: 'epoca-sin-corrientes',
          detalle: `La época "${epoca.titulo}" referencia una corriente inexistente "${corrienteId}"`,
        });
      }
    }
    for (const lugarId of epoca.lugaresIds) {
      if (!lugaresPorId.has(lugarId)) {
        huecos.push({
          entidadId: epoca.id,
          motivo: 'epoca-sin-corrientes',
          detalle: `La época "${epoca.titulo}" referencia un lugar inexistente "${lugarId}"`,
        });
      }
    }
  }

  for (const lugar of entrada.lugares) {
    const totalConexiones = lugar.epocaIds.length + lugar.corrientesIds.length + lugar.autoresIds.length;
    if (totalConexiones === 0) {
      huecos.push({
        entidadId: lugar.id,
        motivo: 'lugar-sin-conexiones',
        detalle: `El lugar "${lugar.titulo}" no tiene conexiones con épocas, corrientes ni autores`,
      });
    }
    for (const epocaId of lugar.epocaIds) {
      if (!epocasPorId.has(epocaId)) {
        huecos.push({
          entidadId: lugar.id,
          motivo: 'lugar-sin-conexiones',
          detalle: `El lugar "${lugar.titulo}" referencia una época inexistente "${epocaId}"`,
        });
      }
    }
    for (const corrienteId of lugar.corrientesIds) {
      if (!corrientesPorId.has(corrienteId)) {
        huecos.push({
          entidadId: lugar.id,
          motivo: 'lugar-sin-conexiones',
          detalle: `El lugar "${lugar.titulo}" referencia una corriente inexistente "${corrienteId}"`,
        });
      }
    }
    for (const autorId of lugar.autoresIds) {
      if (!autoresPorId.has(autorId)) {
        huecos.push({
          entidadId: lugar.id,
          motivo: 'lugar-sin-conexiones',
          detalle: `El lugar "${lugar.titulo}" referencia un autor inexistente "${autorId}"`,
        });
      }
    }
  }

  for (const influencia of entrada.influencias) {
    if (!corrientesPorId.has(influencia.de) || !corrientesPorId.has(influencia.a)) {
      huecos.push({
        entidadId: `${influencia.de}->${influencia.a}`,
        motivo: 'influencia-rota',
        detalle: `La influencia ${influencia.de} → ${influencia.a} referencia corrientes inexistentes`,
      });
    }
  }

  return huecos;
}

function siguientePasoRecomendado(
  obras: readonly ObraCultural[],
  autores: readonly AutorCultural[],
  corrientes: readonly CorrienteCultural[],
): string | null {
  for (const obra of obras) {
    if (obra.tipo === 'literatura' || obra.tipo === 'musica') return obra.id;
  }
  for (const autor of autores) {
    if (autor.obrasIds.length > 0) return autor.id;
  }
  for (const corriente of corrientes) {
    if (corriente.autoresIds.length > 0) return corriente.id;
  }
  return null;
}

function registrarRama(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

export function huecosCultura(entrada: EntradaPlantillaCultura): HuecoCultura[] {
  return validarEntrada(entrada);
}

export function construirGrafoCultura(entrada: EntradaPlantillaCultura): PlantillaCultura {
  const ahora = entrada.ahora ?? Date.now();
  const dueno = entrada.dueno ?? 'sistema';
  const alcance = entrada.alcance ?? 'publico';

  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const brillo = new Map<string, number>();
  const huecos = validarEntrada(entrada);

  const nucleo = {
    id: idNucleo(),
    tipo: 'proyecto',
    titulo: 'Universo Cultural',
    formato: 'enlace',
    ref: '/cultura/universo',
    alcance,
    dueno,
    capas: ['cultura', 'nucleo'],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 1.0,
    tema: 'cultura',
    categoria: 'nucleo-cultural',
    etiquetas: ['cultura', 'nucleo', 'universo'],
  };
  anadirNodo(grafo, nucleo);
  padres.set(nucleo.id, null);
  brillo.set(nucleo.id, 1.0);

  for (const epoca of entrada.epocas) {
    const nodo = nodoEpoca(epoca, ahora);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, nucleo.id);
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: nucleo.id, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.8 });
      registrarRama(grafo, nucleo.id, nodo.id);
    }
  }

  for (const lugar of entrada.lugares) {
    const nodo = nodoLugar(lugar, ahora);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, nucleo.id);
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: nucleo.id, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.5 });
      registrarRama(grafo, nucleo.id, nodo.id);
    }
  }

  for (const corriente of entrada.corrientes) {
    const nodo = nodoCorriente(corriente, ahora);
    if (anadirNodo(grafo, nodo)) {
      const epocaId = corriente.epocaId ? idEpoca(corriente.epocaId) : nucleo.id;
      padres.set(nodo.id, grafo.nodos.has(epocaId) ? epocaId : nucleo.id);
      brillo.set(nodo.id, nodo.peso);
      if (grafo.nodos.has(epocaId)) {
        anadirArista(grafo, { de: epocaId, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.9 });
        registrarRama(grafo, epocaId, nodo.id);
      }
      for (const influenciaId of corriente.influenciasIds) {
        const inflId = idCorriente(influenciaId);
        if (grafo.nodos.has(inflId)) {
          anadirArista(grafo, { de: inflId, a: nodo.id, tipo: 'deriva', t: ahora, intensidad: 0.7 });
        }
      }
    }
  }

  for (const autor of entrada.autores) {
    const nodo = nodoAutor(autor, ahora);
    if (anadirNodo(grafo, nodo)) {
      let padreId = nucleo.id;
      if (autor.corrientes.length > 0) {
        const primeraCorriente = idCorriente(autor.corrientes[0]);
        if (grafo.nodos.has(primeraCorriente)) padreId = primeraCorriente;
      }
      padres.set(nodo.id, padreId);
      brillo.set(nodo.id, nodo.peso);
      if (grafo.nodos.has(padreId)) {
        anadirArista(grafo, { de: padreId, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.8 });
        registrarRama(grafo, padreId, nodo.id);
      }
    }
  }

  for (const obra of entrada.obras) {
    const nodo = nodoObra(obra, ahora);
    if (anadirNodo(grafo, nodo)) {
      const autorId = idAutor(obra.autorId);
      const padreId = grafo.nodos.has(autorId) ? autorId : nucleo.id;
      padres.set(nodo.id, padreId);
      const b = brilloDeActividad(1, obra.etiquetas?.length ?? 0, ahora, nodo.t_actividad);
      brillo.set(nodo.id, b);
      if (grafo.nodos.has(padreId)) {
        anadirArista(grafo, { de: padreId, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.9 });
        registrarRama(grafo, padreId, nodo.id);
      }
      if (obra.corrienteId) {
        const corrienteId = idCorriente(obra.corrienteId);
        if (grafo.nodos.has(corrienteId)) {
          anadirArista(grafo, { de: corrienteId, a: nodo.id, tipo: 'participa', t: ahora, intensidad: 0.8 });
        }
      }
      if (obra.lugarId) {
        const lugarId = idLugar(obra.lugarId);
        if (grafo.nodos.has(lugarId)) {
          anadirArista(grafo, { de: lugarId, a: nodo.id, tipo: 'sincroniza', t: ahora, intensidad: 0.6 });
        }
      }
    }
  }

  for (const influencia of entrada.influencias) {
    const deId = idCorriente(influencia.de);
    const aId = idCorriente(influencia.a);
    if (grafo.nodos.has(deId) && grafo.nodos.has(aId)) {
      anadirArista(grafo, {
        de: deId,
        a: aId,
        tipo: 'deriva',
        t: ahora,
        intensidad: limitar01(influencia.intensidad),
      });
    }
  }

  const siguientePaso = siguientePasoRecomendado(entrada.obras, entrada.autores, entrada.corrientes);

  return { grafo, siguientePaso, huecos, padres, brillo };
}