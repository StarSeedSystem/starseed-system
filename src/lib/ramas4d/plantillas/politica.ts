/**
 * plantilla-politica — Plantilla Política (PoliGenesis) del motor Ramas 4D (MV1125Mb).
 * Propuesta → enmiendas → debates → votos (a favor, en contra, abstención como partículas)
 * → decisión → ejecución; alineaciones entre partidos y asambleas; línea de tiempo del proceso.
 *
 * Módulo PURO: no lee disco, red ni procesos. El grafo lleva REFERENCIAS
 * (`ref`), nunca contenido privado. La disposición la calcula el visor.
 */

import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type FasePropuesta =
  | 'propuesta'
  | 'enmienda'
  | 'debate'
  | 'votacion'
  | 'decision'
  | 'ejecucion'
  | 'archivada';

export type TipoVoto = 'a-favor' | 'en-contra' | 'abstencion';
export type PosicionAlineacion = 'a-favor' | 'en-contra' | 'neutral';
export type EstadoEnmienda = 'pendiente' | 'aprobada' | 'rechazada' | 'retirada';
export type EstadoDebate = 'abierto' | 'cerrado' | 'archivado';

export interface PropuestaPolitica {
  id: string;
  titulo: string;
  fase: FasePropuesta;
  autorId: string;
  enmiendas: string[];
  debates: string[];
  votos: string[];
  alineaciones: string[];
  t_creado?: number;
  t_actividad?: number;
}

export interface EnmiendaPolitica {
  id: string;
  propuestaId: string;
  titulo: string;
  autorId: string;
  estado: EstadoEnmienda;
  t_creado: number;
}

export interface DebatePolitico {
  id: string;
  propuestaId: string;
  titulo: string;
  participantes: string[];
  estado: EstadoDebate;
  t_inicio: number;
  t_fin?: number;
}

export interface VotoPolitico {
  id: string;
  propuestaId: string;
  participanteId: string;
  tipo: TipoVoto;
  peso: number;
  t: number;
}

export interface AlineacionPartido {
  id: string;
  partidoId: string;
  propuestaId: string;
  posicion: PosicionAlineacion;
  intensidad: number;
}

export interface AsambleaPolitica {
  id: string;
  nombre: string;
  slug: string;
  quorum: { alcanzado: number; total: number };
  miembros: number;
}

export interface EventoLineaTiempo {
  t: number;
  tipo: string;
  entidadId: string;
  entidadTipo: string;
  detalle: string;
}

export interface EntradaPlantillaPolitica {
  propuestas: PropuestaPolitica[];
  enmiendas: EnmiendaPolitica[];
  debates: DebatePolitico[];
  votos: VotoPolitico[];
  alineaciones: AlineacionPartido[];
  asambleas: AsambleaPolitica[];
  ahora?: number;
  dueno?: string;
  alcance?: AlcanceNodo;
}

export type MotivoHuecoPolitica =
  | 'propuesta-sin-autor'
  | 'enmienda-huerfana'
  | 'debate-sin-participantes'
  | 'voto-huerfano'
  | 'alineacion-sin-partido'
  | 'asamblea-sin-miembros';

export interface HuecoPolitica {
  entidadId: string;
  motivo: MotivoHuecoPolitica;
  detalle: string;
}

export interface PlantillaPolitica {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoPolitica[];
  padres: Map<string, string | null>;
  /** Brillo 0..1 por id de nodo (actividad y fase). */
  brillo: Map<string, number>;
  /** Línea de tiempo ordenada del proceso político. */
  lineaTiempo: EventoLineaTiempo[];
}

const FASES_ORDENADAS: FasePropuesta[] = [
  'propuesta',
  'enmienda',
  'debate',
  'votacion',
  'decision',
  'ejecucion',
  'archivada',
];

const PREFIJO = 'pol:';

function idNucleo(): string {
  return `${PREFIJO}nucleo:politica`;
}

function idPropuesta(id: string): string {
  return `${PREFIJO}propuesta:${id}`;
}

function idEnmienda(id: string): string {
  return `${PREFIJO}enmienda:${id}`;
}

function idDebate(id: string): string {
  return `${PREFIJO}debate:${id}`;
}

function idVoto(id: string): string {
  return `${PREFIJO}voto:${id}`;
}

function idAlineacion(id: string): string {
  return `${PREFIJO}alineacion:${id}`;
}

function idAsamblea(id: string): string {
  return `${PREFIJO}asamblea:${id}`;
}

function limitar01(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.min(1, Math.max(0, valor));
}

export function brilloDeVotos(aFavor: number, enContra: number, abstencion: number): number {
  const total = aFavor + enContra + abstencion;
  if (total === 0) return 0.2;
  const brillo = 0.2 + 0.5 * (aFavor / total) - 0.1 * (enContra / total) + 0.7 * (abstencion / total);
  return limitar01(Math.max(0.1, brillo));
}

export function tipoDeFase(fase: FasePropuesta): string {
  switch (fase) {
    case 'propuesta':
      return 'propuesta';
    case 'enmienda':
      return 'enmienda';
    case 'debate':
      return 'proceso';
    case 'votacion':
      return 'proceso';
    case 'decision':
      return 'entidad';
    case 'ejecucion':
      return 'proyecto';
    case 'archivada':
      return 'archivo';
    default:
      return 'propuesta';
  }
}

const FASES_ACCIONABLES: FasePropuesta[] = ['propuesta', 'enmienda', 'votacion', 'debate'];

export function siguientePasoRecomendado(
  propuestas: readonly PropuestaPolitica[],
): string | null {
  const porFase = new Map<FasePropuesta, PropuestaPolitica[]>();
  for (const p of propuestas) {
    const lista = porFase.get(p.fase) ?? [];
    lista.push(p);
    porFase.set(p.fase, lista);
  }

  for (const fase of FASES_ACCIONABLES) {
    const lista = porFase.get(fase);
    if (lista && lista.length > 0) {
      return lista[0].id;
    }
  }
  return null;
}

export function huecosPolitica(
  propuestas: readonly PropuestaPolitica[],
  enmiendas: readonly EnmiendaPolitica[] = [],
  debates: readonly DebatePolitico[] = [],
  votos: readonly VotoPolitico[] = [],
  alineaciones: readonly AlineacionPartido[] = [],
  asambleas: readonly AsambleaPolitica[] = [],
): HuecoPolitica[] {
  const huecos: HuecoPolitica[] = [];
  const propuestasIds = new Set(propuestas.map((p) => p.id));
  const asambleasIds = new Set(asambleas.map((a) => a.id));

  for (const p of propuestas) {
    if (!p.autorId || !p.autorId.trim()) {
      huecos.push({
        entidadId: p.id,
        motivo: 'propuesta-sin-autor',
        detalle: `La propuesta "${p.titulo}" no tiene autor asignado`,
      });
    }
  }

  for (const e of enmiendas) {
    if (!propuestasIds.has(e.propuestaId)) {
      huecos.push({
        entidadId: e.id,
        motivo: 'enmienda-huerfana',
        detalle: `La enmienda "${e.titulo}" referencia una propuesta "${e.propuestaId}" que no existe`,
      });
    }
  }

  for (const d of debates) {
    if (!d.participantes || d.participantes.length === 0) {
      huecos.push({
        entidadId: d.id,
        motivo: 'debate-sin-participantes',
        detalle: `El debate "${d.titulo}" no tiene participantes`,
      });
    }
    if (!propuestasIds.has(d.propuestaId)) {
      huecos.push({
        entidadId: d.id,
        motivo: 'enmienda-huerfana',
        detalle: `El debate "${d.titulo}" referencia una propuesta "${d.propuestaId}" que no existe`,
      });
    }
  }

  for (const v of votos) {
    if (!propuestasIds.has(v.propuestaId)) {
      huecos.push({
        entidadId: v.id,
        motivo: 'voto-huerfano',
        detalle: `El voto "${v.id}" referencia una propuesta "${v.propuestaId}" que no existe`,
      });
    }
  }

  for (const a of alineaciones) {
    if (!asambleasIds.has(a.partidoId)) {
      huecos.push({
        entidadId: a.id,
        motivo: 'alineacion-sin-partido',
        detalle: `La alineación "${a.id}" referencia un partido/asamblea "${a.partidoId}" que no existe`,
      });
    }
    if (!propuestasIds.has(a.propuestaId)) {
      huecos.push({
        entidadId: a.id,
        motivo: 'enmienda-huerfana',
        detalle: `La alineación "${a.id}" referencia una propuesta "${a.propuestaId}" que no existe`,
      });
    }
  }

  for (const a of asambleas) {
    if (a.miembros <= 0) {
      huecos.push({
        entidadId: a.id,
        motivo: 'asamblea-sin-miembros',
        detalle: `La asamblea "${a.nombre}" no tiene miembros`,
      });
    }
  }

  return huecos;
}

function nodoNucleo(ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idNucleo(),
    tipo: 'proyecto',
    titulo: 'Proceso Político',
    formato: 'flujo',
    ref: '/network/politics',
    alcance,
    dueno,
    capas: ['politica', 'nucleo'],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 1,
    tema: 'politica',
    categoria: 'proceso-politico',
    etiquetas: ['politica', 'nucleo', 'poligenesis'],
  };
}

function nodoPropuesta(p: PropuestaPolitica, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  const faseIndex = FASES_ORDENADAS.indexOf(p.fase);
  let pesoBase: number;
  if (p.fase === 'archivada') {
    pesoBase = 0.1;
  } else if (faseIndex >= 0) {
    pesoBase = 0.3 + (faseIndex / (FASES_ORDENADAS.length - 2)) * 0.7; // -2 para excluir 'archivada'
  } else {
    pesoBase = 0.3;
  }
  return {
    id: idPropuesta(p.id),
    tipo: 'propuesta',
    titulo: p.titulo,
    formato: 'documento',
    ref: `/network/politics/propuestas/${encodeURIComponent(p.id)}`,
    alcance,
    dueno,
    capas: ['politica', 'propuesta', p.fase],
    t_creado: p.t_creado ?? ahora,
    t_actividad: p.t_actividad ?? ahora,
    peso: pesoBase,
    tema: 'politica',
    categoria: 'propuesta-legislativa',
    etiquetas: [
      'politica',
      `fase:${p.fase}`,
      `autor:${p.autorId}`,
      `enmiendas:${p.enmiendas.length}`,
      `debates:${p.debates.length}`,
      `votos:${p.votos.length}`,
    ],
  };
}

function nodoEnmienda(e: EnmiendaPolitica, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  const pesoEstado = e.estado === 'aprobada' ? 1 : e.estado === 'rechazada' ? 0.3 : e.estado === 'retirada' ? 0.1 : 0.6;
  return {
    id: idEnmienda(e.id),
    tipo: 'enmienda',
    titulo: e.titulo,
    formato: 'documento',
    ref: `/network/politics/enmiendas/${encodeURIComponent(e.id)}`,
    alcance,
    dueno,
    capas: ['politica', 'enmienda', e.estado],
    t_creado: e.t_creado,
    t_actividad: e.t_creado,
    peso: pesoEstado,
    tema: 'politica',
    categoria: 'enmienda-legislativa',
    etiquetas: ['politica', 'enmienda', `estado:${e.estado}`, `propuesta:${e.propuestaId}`],
  };
}

function nodoDebate(d: DebatePolitico, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  const pesoEstado = d.estado === 'abierto' ? 0.9 : d.estado === 'cerrado' ? 0.5 : 0.2;
  return {
    id: idDebate(d.id),
    tipo: 'proceso',
    titulo: d.titulo,
    formato: 'flujo',
    ref: `/network/politics/debates/${encodeURIComponent(d.id)}`,
    alcance,
    dueno,
    capas: ['politica', 'debate', d.estado],
    t_creado: d.t_inicio,
    t_actividad: d.t_fin ?? ahora,
    peso: pesoEstado,
    tema: 'politica',
    categoria: 'debate-publico',
    etiquetas: ['politica', 'debate', `estado:${d.estado}`, `participantes:${d.participantes.length}`, `propuesta:${d.propuestaId}`],
  };
}

function nodoVoto(v: VotoPolitico, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  const pesoTipo = v.tipo === 'a-favor' ? 0.8 : v.tipo === 'en-contra' ? 0.6 : 0.4;
  return {
    id: idVoto(v.id),
    tipo: 'proceso',
    titulo: `Voto ${v.tipo}`,
    formato: 'particula',
    ref: `/network/politics/votos/${encodeURIComponent(v.id)}`,
    alcance,
    dueno,
    capas: ['politica', 'voto', v.tipo],
    t_creado: v.t,
    t_actividad: v.t,
    peso: pesoTipo * limitar01(v.peso),
    tema: 'politica',
    categoria: 'voto-particula',
    etiquetas: ['politica', 'voto', `tipo:${v.tipo}`, `peso:${v.peso}`, `propuesta:${v.propuestaId}`],
  };
}

function nodoAlineacion(a: AlineacionPartido, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idAlineacion(a.id),
    tipo: 'entidad',
    titulo: `Alineación: ${a.posicion}`,
    formato: 'enlace',
    ref: `/network/politics/alineaciones/${encodeURIComponent(a.id)}`,
    alcance,
    dueno,
    capas: ['politica', 'alineacion', a.posicion],
    t_creado: ahora,
    t_actividad: ahora,
    peso: 0.5 + 0.5 * limitar01(a.intensidad),
    tema: 'politica',
    categoria: 'alineacion-partido',
    etiquetas: ['politica', 'alineacion', `posicion:${a.posicion}`, `intensidad:${a.intensidad.toFixed(2)}`, `partido:${a.partidoId}`, `propuesta:${a.propuestaId}`],
  };
}

function nodoAsamblea(a: AsambleaPolitica, ahora: number, dueno: string, alcance: AlcanceNodo): Nodo {
  return {
    id: idAsamblea(a.id),
    tipo: 'entidad',
    titulo: a.nombre,
    formato: 'enlace',
    ref: `/partido/${encodeURIComponent(a.slug)}`,
    alcance,
    dueno,
    capas: ['politica', 'asamblea', 'partido'],
    t_creado: ahora,
    t_actividad: ahora,
    peso: Math.min(1, 0.3 + a.miembros / 100),
    tema: 'politica',
    categoria: 'asamblea-partido',
    etiquetas: ['politica', 'asamblea', `miembros:${a.miembros}`, `quorum:${a.quorum.alcanzado}/${a.quorum.total}`],
  };
}

function registrarRama(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

function construirLineaTiempo(
  propuestas: readonly PropuestaPolitica[],
  enmiendas: readonly EnmiendaPolitica[],
  debates: readonly DebatePolitico[],
  votos: readonly VotoPolitico[],
  ahora: number,
): EventoLineaTiempo[] {
  const eventos: EventoLineaTiempo[] = [];

  for (const p of propuestas) {
    eventos.push({
      t: p.t_creado ?? ahora,
      tipo: 'propuesta_creada',
      entidadId: p.id,
      entidadTipo: 'propuesta',
      detalle: `Propuesta creada: ${p.titulo}`,
    });
  }

  for (const e of enmiendas) {
    eventos.push({
      t: e.t_creado,
      tipo: 'enmienda_presentada',
      entidadId: e.id,
      entidadTipo: 'enmienda',
      detalle: `Enmienda presentada: ${e.titulo} (${e.estado})`,
    });
  }

  for (const d of debates) {
    eventos.push({
      t: d.t_inicio,
      tipo: 'debate_iniciado',
      entidadId: d.id,
      entidadTipo: 'debate',
      detalle: `Debate iniciado: ${d.titulo}`,
    });
    if (d.t_fin) {
      eventos.push({
        t: d.t_fin,
        tipo: 'debate_cerrado',
        entidadId: d.id,
        entidadTipo: 'debate',
        detalle: `Debate cerrado: ${d.titulo}`,
      });
    }
  }

  for (const v of votos) {
    eventos.push({
      t: v.t,
      tipo: 'voto_emitido',
      entidadId: v.id,
      entidadTipo: 'voto',
      detalle: `Voto ${v.tipo} emitido`,
    });
  }

  eventos.sort((a, b) => a.t - b.t);
  return eventos;
}

export function construirGrafoPolitica(entrada: EntradaPlantillaPolitica): PlantillaPolitica {
  const ahora = entrada.ahora ?? Date.now();
  const dueno = entrada.dueno ?? 'sistema';
  const alcance = entrada.alcance ?? 'publico';

  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const brillo = new Map<string, number>();

  const huecos = huecosPolitica(
    entrada.propuestas,
    entrada.enmiendas,
    entrada.debates,
    entrada.votos,
    entrada.alineaciones,
    entrada.asambleas,
  );

  const lineaTiempo = construirLineaTiempo(
    entrada.propuestas,
    entrada.enmiendas,
    entrada.debates,
    entrada.votos,
    ahora,
  );

  // Núcleo central
  const nucleo = nodoNucleo(ahora, dueno, alcance);
  anadirNodo(grafo, nucleo);
  padres.set(nucleo.id, null);
  brillo.set(nucleo.id, nucleo.peso);

  // Propuestas
  for (const p of entrada.propuestas) {
    const nodo = nodoPropuesta(p, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idNucleo());
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: idNucleo(), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.9 });
      registrarRama(grafo, idNucleo(), nodo.id);
    }
  }

  // Enmiendas
  for (const e of entrada.enmiendas) {
    const nodo = nodoEnmienda(e, ahora, dueno, alcance);
    const padreId = idPropuesta(e.propuestaId);
    if (anadirNodo(grafo, nodo) && grafo.nodos.has(padreId)) {
      padres.set(nodo.id, padreId);
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: padreId, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.8 });
      registrarRama(grafo, padreId, nodo.id);
    }
  }

  // Debates
  for (const d of entrada.debates) {
    const nodo = nodoDebate(d, ahora, dueno, alcance);
    const padreId = idPropuesta(d.propuestaId);
    if (anadirNodo(grafo, nodo) && grafo.nodos.has(padreId)) {
      padres.set(nodo.id, padreId);
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: padreId, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.7 });
      registrarRama(grafo, padreId, nodo.id);
    }
  }

  // Votos
  for (const v of entrada.votos) {
    const nodo = nodoVoto(v, ahora, dueno, alcance);
    const padreId = idPropuesta(v.propuestaId);
    if (anadirNodo(grafo, nodo) && grafo.nodos.has(padreId)) {
      padres.set(nodo.id, padreId);
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: padreId, a: nodo.id, tipo: 'vota', t: v.t, intensidad: 0.6 });
      registrarRama(grafo, padreId, nodo.id);
    }
  }

  // Asambleas/Partidos
  for (const a of entrada.asambleas) {
    const nodo = nodoAsamblea(a, ahora, dueno, alcance);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, idNucleo());
      brillo.set(nodo.id, nodo.peso);
      anadirArista(grafo, { de: idNucleo(), a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.5 });
      registrarRama(grafo, idNucleo(), nodo.id);
    }
  }

  // Alineaciones
  for (const a of entrada.alineaciones) {
    const nodo = nodoAlineacion(a, ahora, dueno, alcance);
    const partidoId = idAsamblea(a.partidoId);
    const propuestaId = idPropuesta(a.propuestaId);
    if (anadirNodo(grafo, nodo)) {
      padres.set(nodo.id, partidoId);
      brillo.set(nodo.id, nodo.peso);
      if (grafo.nodos.has(partidoId)) {
        anadirArista(grafo, { de: partidoId, a: nodo.id, tipo: 'contiene', t: ahora, intensidad: 0.8 });
        registrarRama(grafo, partidoId, nodo.id);
      }
      if (grafo.nodos.has(propuestaId)) {
        anadirArista(grafo, { de: nodo.id, a: propuestaId, tipo: 'participa', t: ahora, intensidad: 0.9 });
      }
    }
  }

  const siguientePaso = siguientePasoRecomendado(entrada.propuestas);

  return { grafo, siguientePaso, huecos, padres, brillo, lineaTiempo };
}