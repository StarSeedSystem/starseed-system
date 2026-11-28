import type { AlcanceNodo, Grafo4D, Nodo } from '../modelo';
import { anadirArista, anadirNodo, crearGrafo } from '../modelo';

export type EstadoAgente = 'activo' | 'esperando' | 'detenido' | 'error';
export type TipoHabilidad = 'analisis' | 'generacion' | 'accion' | 'memoria' | 'comunicacion' | string;
export type TipoConector = 'mcp' | 'api' | 'webhook' | 'base-datos' | 'sistema-archivos' | string;

export interface AgenteIA {
  id: string;
  titulo: string;
  cerebroId: string;
  estado: EstadoAgente;
  habilidades: string[];
  conectores: string[];
  t_actividad: number;
  alcance: AlcanceNodo;
  dueno: string;
}

export interface BotIA {
  id: string;
  titulo: string;
  agentePadreId: string;
  tarea: string;
  estado: EstadoAgente;
  t_inicio: number;
  t_actividad: number;
}

export interface HabilidadIA {
  id: string;
  titulo: string;
  tipo: TipoHabilidad;
  descripcion: string;
  agentesQueLaUsan: string[];
}

export interface ConectorIA {
  id: string;
  titulo: string;
  tipo: TipoConector;
  endpoint: string;
  agentesQueLoUsan: string[];
}

export interface LlamadaIA {
  de: string;
  a: string;
  tipo: 'habilidad' | 'conector' | 'agente' | 'astraura';
  t_inicio: number;
  t_fin?: number;
  estado: 'en-curso' | 'completada' | 'fallida';
}

export interface AstrauraCentral {
  id: string;
  titulo: string;
  version: string;
  estado: 'online' | 'degradado' | 'offline';
  capacidades: string[];
  t_actividad: number;
}

export type FiltroCerebro = 'todos' | 'propio' | 'grupo' | 'comunidad';
export type FiltroGrupo = string;
export type FiltroEstado = EstadoAgente | 'todos';

export interface EntradaPlantillaIA {
  astraura?: AstrauraCentral | null;
  agentes: AgenteIA[];
  bots: BotIA[];
  habilidades: HabilidadIA[];
  conectores: ConectorIA[];
  llamadas: LlamadaIA[];
  ahora?: number;
  filtroCerebro?: FiltroCerebro;
  filtroGrupo?: FiltroGrupo;
  filtroEstado?: FiltroEstado;
}

export type MotivoHuecoIA =
  | 'astraura-sin-capacidades'
  | 'agente-sin-habilidades'
  | 'agente-sin-conectores'
  | 'bot-huerfano'
  | 'habilidad-sin-agentes'
  | 'conector-sin-agentes'
  | 'llamada-rota'
  | 'cerebro-filtrado';

export interface HuecoIA {
  id: string;
  motivo: MotivoHuecoIA;
  detalle: string;
}

export interface PlantillaIA {
  grafo: Grafo4D;
  siguientePaso: string | null;
  huecos: HuecoIA[];
  padres: Map<string, string | null>;
  /** Brillo 0..1 por id de nodo (actividad reciente). */
  brillo: Map<string, number>;
}

function limitar01(valor: number): number {
  if (!Number.isFinite(valor)) return 0;
  return Math.min(1, Math.max(0, valor));
}

function brilloDeActividad(t_actividad: number, ahora: number): number {
  const diffMs = ahora - t_actividad;
  const horas = diffMs / (1000 * 60 * 60);
  if (horas <= 1) return 1;
  if (horas <= 24) return 0.7;
  if (horas <= 168) return 0.4;
  return 0.1;
}

function coincideFiltroCerebro(agente: AgenteIA, filtro: FiltroCerebro, cerebrosDelGrupo: Set<string>): boolean {
  if (filtro === 'todos') return true;
  if (filtro === 'propio') return true;
  if (filtro === 'grupo') return cerebrosDelGrupo.has(agente.cerebroId);
  if (filtro === 'comunidad') return cerebrosDelGrupo.has(agente.cerebroId);
  return true;
}

function coincideFiltroEstado(estado: EstadoAgente, filtro: FiltroEstado): boolean {
  if (filtro === 'todos') return true;
  return estado === filtro;
}

function pasaFiltros(
  agente: AgenteIA,
  entrada: EntradaPlantillaIA,
  cerebrosDelGrupo: Set<string>,
): boolean {
  if (!coincideFiltroCerebro(agente, entrada.filtroCerebro ?? 'todos', cerebrosDelGrupo)) return false;
  if (!coincideFiltroEstado(agente.estado, entrada.filtroEstado ?? 'todos')) return false;
  if (entrada.filtroGrupo && agente.cerebroId !== entrada.filtroGrupo) return false;
  return true;
}

const PREFIJO = 'ia:';

function idAstraura(id: string): string {
  return `${PREFIJO}astraura:${id}`;
}

function idAgente(id: string): string {
  return `${PREFIJO}agente:${id}`;
}

function idBot(id: string): string {
  return `${PREFIJO}bot:${id}`;
}

function idHabilidad(id: string): string {
  return `${PREFIJO}habilidad:${id}`;
}

function idConector(id: string): string {
  return `${PREFIJO}conector:${id}`;
}

function idLlamada(de: string, a: string, t: number): string {
  return `${PREFIJO}llamada:${de}->${a}:${t}`;
}

function nodoAstraura(astraura: AstrauraCentral, ahora: number): Nodo {
  return {
    id: idAstraura(astraura.id),
    tipo: 'proceso',
    titulo: astraura.titulo,
    formato: 'enlace',
    ref: `/agent?tab=astraura-158`,
    alcance: 'publico',
    dueno: 'sistema',
    capas: ['ia', 'astraura', 'centro'],
    t_creado: astraura.t_actividad,
    t_actividad: astraura.t_actividad,
    peso: astraura.estado === 'online' ? 1 : astraura.estado === 'degradado' ? 0.6 : 0.2,
    tema: 'ia',
    categoria: 'astraura-central',
    etiquetas: ['ia', 'astraura', 'centro', `estado:${astraura.estado}`, `version:${astraura.version}`, ...astraura.capacidades.map((c) => `cap:${c}`)],
  };
}

function nodoAgente(agente: AgenteIA, ahora: number): Nodo {
  return {
    id: idAgente(agente.id),
    tipo: 'agente',
    titulo: agente.titulo,
    formato: 'enlace',
    ref: `/agent/agentes/${encodeURIComponent(agente.id)}`,
    alcance: agente.alcance,
    dueno: agente.dueno,
    capas: ['ia', 'agente', agente.cerebroId],
    t_creado: agente.t_actividad,
    t_actividad: agente.t_actividad,
    peso: brilloDeActividad(agente.t_actividad, ahora),
    tema: 'ia',
    categoria: 'agente-ia',
    etiquetas: ['ia', 'agente', `estado:${agente.estado}`, `cerebro:${agente.cerebroId}`, `habilidades:${agente.habilidades.length}`, `conectores:${agente.conectores.length}`],
  };
}

function nodoBot(bot: BotIA, ahora: number): Nodo {
  return {
    id: idBot(bot.id),
    tipo: 'bot',
    titulo: bot.titulo,
    formato: 'enlace',
    ref: `/agent/bots/${encodeURIComponent(bot.id)}`,
    alcance: 'privado',
    dueno: 'sistema',
    capas: ['ia', 'bot', bot.agentePadreId],
    t_creado: bot.t_inicio,
    t_actividad: bot.t_actividad,
    peso: brilloDeActividad(bot.t_actividad, ahora),
    tema: 'ia',
    categoria: 'bot-ia',
    etiquetas: ['ia', 'bot', `estado:${bot.estado}`, `agente-padre:${bot.agentePadreId}`, `tarea:${bot.tarea.slice(0, 30)}`],
  };
}

function nodoHabilidad(habilidad: HabilidadIA, ahora: number): Nodo {
  return {
    id: idHabilidad(habilidad.id),
    tipo: 'habilidad',
    titulo: habilidad.titulo,
    formato: 'enlace',
    ref: `/agent/habilidades/${encodeURIComponent(habilidad.id)}`,
    alcance: 'publico',
    dueno: 'sistema',
    capas: ['ia', 'habilidad', habilidad.tipo],
    t_creado: ahora,
    t_actividad: ahora,
    peso: habilidad.agentesQueLaUsan.length > 0 ? 0.8 : 0.3,
    tema: 'ia',
    categoria: 'habilidad-ia',
    etiquetas: ['ia', 'habilidad', `tipo:${habilidad.tipo}`, `agentes:${habilidad.agentesQueLaUsan.length}`],
  };
}

function nodoConector(conector: ConectorIA, ahora: number): Nodo {
  return {
    id: idConector(conector.id),
    tipo: 'conector',
    titulo: conector.titulo,
    formato: 'enlace',
    ref: `/agent/conectores/${encodeURIComponent(conector.id)}`,
    alcance: 'publico',
    dueno: 'sistema',
    capas: ['ia', 'conector', conector.tipo],
    t_creado: ahora,
    t_actividad: ahora,
    peso: conector.agentesQueLoUsan.length > 0 ? 0.8 : 0.3,
    tema: 'ia',
    categoria: 'conector-ia',
    etiquetas: ['ia', 'conector', `tipo:${conector.tipo}`, `agentes:${conector.agentesQueLoUsan.length}`],
  };
}

function registrarRama(grafo: Grafo4D, padreId: string, hijoId: string): void {
  const hijos = grafo.ramas.get(padreId) ?? [];
  if (!hijos.includes(hijoId)) {
    hijos.push(hijoId);
    grafo.ramas.set(padreId, hijos);
  }
}

function validarEntrada(entrada: EntradaPlantillaIA): HuecoIA[] {
  const huecos: HuecoIA[] = [];

  if (!entrada.astraura) {
    huecos.push({
      id: 'astraura-central',
      motivo: 'astraura-sin-capacidades',
      detalle: 'No hay Astraura central configurada',
    });
  } else if (!entrada.astraura.capacidades || entrada.astraura.capacidades.length === 0) {
    huecos.push({
      id: entrada.astraura.id,
      motivo: 'astraura-sin-capacidades',
      detalle: `Astraura "${entrada.astraura.titulo}" no tiene capacidades declaradas`,
    });
  }

  const agentesPorId = new Map(entrada.agentes.map((a) => [a.id, a]));
  const botsPorAgente = new Map<string, BotIA[]>();
  for (const bot of entrada.bots) {
    const lista = botsPorAgente.get(bot.agentePadreId) ?? [];
    lista.push(bot);
    botsPorAgente.set(bot.agentePadreId, lista);
  }
  const habilidadesPorId = new Map(entrada.habilidades.map((h) => [h.id, h]));
  const conectoresPorId = new Map(entrada.conectores.map((c) => [c.id, c]));

  for (const agente of entrada.agentes) {
    if (!agente.habilidades || agente.habilidades.length === 0) {
      huecos.push({
        id: agente.id,
        motivo: 'agente-sin-habilidades',
        detalle: `El agente "${agente.titulo}" no tiene habilidades asignadas`,
      });
    }
    if (!agente.conectores || agente.conectores.length === 0) {
      huecos.push({
        id: agente.id,
        motivo: 'agente-sin-conectores',
        detalle: `El agente "${agente.titulo}" no tiene conectores asignados`,
      });
    }
    for (const habId of agente.habilidades) {
      if (!habilidadesPorId.has(habId)) {
        huecos.push({
          id: habId,
          motivo: 'habilidad-sin-agentes',
          detalle: `La habilidad "${habId}" referenciada por "${agente.titulo}" no existe`,
        });
      }
    }
    for (const conId of agente.conectores) {
      if (!conectoresPorId.has(conId)) {
        huecos.push({
          id: conId,
          motivo: 'conector-sin-agentes',
          detalle: `El conector "${conId}" referenciado por "${agente.titulo}" no existe`,
        });
      }
    }
  }

  for (const bot of entrada.bots) {
    if (!agentesPorId.has(bot.agentePadreId)) {
      huecos.push({
        id: bot.id,
        motivo: 'bot-huerfano',
        detalle: `El bot "${bot.titulo}" referencia un agente padre "${bot.agentePadreId}" que no existe`,
      });
    }
  }

  for (const habilidad of entrada.habilidades) {
    if (!habilidad.agentesQueLaUsan || habilidad.agentesQueLaUsan.length === 0) {
      huecos.push({
        id: habilidad.id,
        motivo: 'habilidad-sin-agentes',
        detalle: `La habilidad "${habilidad.titulo}" no es usada por ningún agente`,
      });
    }
  }

  for (const conector of entrada.conectores) {
    if (!conector.agentesQueLoUsan || conector.agentesQueLoUsan.length === 0) {
      huecos.push({
        id: conector.id,
        motivo: 'conector-sin-agentes',
        detalle: `El conector "${conector.titulo}" no es usado por ningún agente`,
      });
    }
  }

  for (const llamada of entrada.llamadas) {
    const astrauraId = entrada.astraura?.id;
    const deExiste = agentesPorId.has(llamada.de) || habilidadesPorId.has(llamada.de) || conectoresPorId.has(llamada.de) || llamada.de === astrauraId;
    const aExiste = agentesPorId.has(llamada.a) || habilidadesPorId.has(llamada.a) || conectoresPorId.has(llamada.a) || llamada.a === astrauraId;
    if (!deExiste || !aExiste) {
      huecos.push({
        id: idLlamada(llamada.de, llamada.a, llamada.t_inicio),
        motivo: 'llamada-rota',
        detalle: `La llamada ${llamada.de} -> ${llamada.a} referencia nodos que no existen`,
      });
    }
  }

  return huecos;
}

export function huecosIA(entrada: EntradaPlantillaIA): HuecoIA[] {
  return validarEntrada(entrada);
}

export function siguienteAgenteActivo(agentes: readonly AgenteIA[], ahora: number): string | null {
  const activos = agentes
    .filter((a) => a.estado === 'activo')
    .sort((a, b) => b.t_actividad - a.t_actividad);
  return activos[0]?.id ?? null;
}

function cerebrosDelGrupo(agentes: readonly AgenteIA[]): Set<string> {
  return new Set(agentes.map((a) => a.cerebroId));
}

export function construirGrafoIA(entrada: EntradaPlantillaIA): PlantillaIA {
  const ahora = entrada.ahora ?? Date.now();
  const grafo = crearGrafo();
  const padres = new Map<string, string | null>();
  const brillo = new Map<string, number>();
  const huecos = validarEntrada(entrada);

  if (!entrada.astraura) {
    return { grafo, siguientePaso: null, huecos, padres, brillo };
  }

  const cerebrosGrupo = cerebrosDelGrupo(entrada.agentes);

  const nodoAstra = nodoAstraura(entrada.astraura, ahora);
  anadirNodo(grafo, nodoAstra);
  padres.set(nodoAstra.id, null);
  brillo.set(nodoAstra.id, nodoAstra.peso);

  const agentesFiltrados = entrada.agentes.filter((a) => pasaFiltros(a, entrada, cerebrosGrupo));

  for (const agente of agentesFiltrados) {
    const nodoAg = nodoAgente(agente, ahora);
    anadirNodo(grafo, nodoAg);
    padres.set(nodoAg.id, nodoAstra.id);
    brillo.set(nodoAg.id, nodoAg.peso);

    anadirArista(grafo, {
      de: nodoAstra.id,
      a: nodoAg.id,
      tipo: 'contiene',
      t: ahora,
      intensidad: 0.9,
    });
    registrarRama(grafo, nodoAstra.id, nodoAg.id);

    for (const habId of agente.habilidades) {
      const habilidad = entrada.habilidades.find((h) => h.id === habId);
      if (!habilidad) continue;
      const nodoHab = nodoHabilidad(habilidad, ahora);
      if (anadirNodo(grafo, nodoHab)) {
        padres.set(nodoHab.id, nodoAg.id);
        brillo.set(nodoHab.id, nodoHab.peso);
      }
      anadirArista(grafo, {
        de: nodoAg.id,
        a: nodoHab.id,
        tipo: 'usa',
        t: ahora,
        intensidad: 0.8,
      });
      registrarRama(grafo, nodoAg.id, nodoHab.id);
    }

    for (const conId of agente.conectores) {
      const conector = entrada.conectores.find((c) => c.id === conId);
      if (!conector) continue;
      const nodoCon = nodoConector(conector, ahora);
      if (anadirNodo(grafo, nodoCon)) {
        padres.set(nodoCon.id, nodoAg.id);
        brillo.set(nodoCon.id, nodoCon.peso);
      }
      anadirArista(grafo, {
        de: nodoAg.id,
        a: nodoCon.id,
        tipo: 'usa',
        t: ahora,
        intensidad: 0.7,
      });
      registrarRama(grafo, nodoAg.id, nodoCon.id);
    }
  }

  for (const bot of entrada.bots) {
    const agentePadre = agentesFiltrados.find((a) => a.id === bot.agentePadreId);
    if (!agentePadre) continue;

    const nodoBt = nodoBot(bot, ahora);
    anadirNodo(grafo, nodoBt);
    padres.set(nodoBt.id, idAgente(bot.agentePadreId));
    brillo.set(nodoBt.id, nodoBt.peso);

    anadirArista(grafo, {
      de: idAgente(bot.agentePadreId),
      a: nodoBt.id,
      tipo: 'contiene',
      t: ahora,
      intensidad: 0.6,
    });
    registrarRama(grafo, idAgente(bot.agentePadreId), nodoBt.id);
  }

  for (const llamada of entrada.llamadas) {
    const astrauraId = entrada.astraura?.id;
    const deId = llamada.de === astrauraId ? idAstraura(entrada.astraura!.id) : idAgente(llamada.de);
    const aId = llamada.a === astrauraId ? idAstraura(entrada.astraura!.id) : 
                entrada.habilidades.some((h) => h.id === llamada.a) ? idHabilidad(llamada.a) :
                entrada.conectores.some((c) => c.id === llamada.a) ? idConector(llamada.a) :
                idAgente(llamada.a);

    if (!grafo.nodos.has(deId) || !grafo.nodos.has(aId)) continue;

    const idLlam = idLlamada(llamada.de, llamada.a, llamada.t_inicio);
    const nodoLlam: Nodo = {
      id: idLlam,
      tipo: 'proceso',
      titulo: `Llamada ${llamada.tipo}`,
      formato: 'flujo',
      ref: `/agent/llamadas/${encodeURIComponent(idLlam)}`,
      alcance: 'privado',
      dueno: 'sistema',
      capas: ['ia', 'llamada', llamada.tipo],
      t_creado: llamada.t_inicio,
      t_actividad: llamada.t_fin ?? ahora,
      peso: llamada.estado === 'en-curso' ? 0.9 : llamada.estado === 'completada' ? 0.5 : 0.2,
      tema: 'ia',
      categoria: 'llamada-ia',
      etiquetas: ['ia', 'llamada', `tipo:${llamada.tipo}`, `estado:${llamada.estado}`],
    };
    anadirNodo(grafo, nodoLlam);
    padres.set(idLlam, deId);
    brillo.set(idLlam, nodoLlam.peso);

    anadirArista(grafo, {
      de: deId,
      a: idLlam,
      tipo: 'senal',
      t: llamada.t_inicio,
      intensidad: 0.8,
    });
    registrarRama(grafo, deId, idLlam);

    anadirArista(grafo, {
      de: idLlam,
      a: aId,
      tipo: 'senal',
      t: llamada.t_fin ?? ahora,
      intensidad: 0.8,
    });
    registrarRama(grafo, idLlam, aId);
  }

  const siguientePaso = siguienteAgenteActivo(agentesFiltrados, ahora);

  return { grafo, siguientePaso, huecos, padres, brillo };
}