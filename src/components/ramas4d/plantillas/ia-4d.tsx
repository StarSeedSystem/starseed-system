'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, Layers, Brain, Bot, Zap, Cpu, Wifi, AlertTriangle } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { cn } from '@/lib/utils';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  construirGrafoIA,
  huecosIA,
  siguienteAgenteActivo,
  type EntradaPlantillaIA,
  type AgenteIA,
  type BotIA,
  type HabilidadIA,
  type ConectorIA,
  type AstrauraCentral,
  type LlamadaIA,
  type HuecoIA,
  type FiltroCerebro,
  type FiltroGrupo,
  type FiltroEstado,
} from '@/lib/ramas4d/plantillas/ia';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo la constelación de IA…
    </div>
  ),
});

interface Props {
  className?: string;
}

function mapEstadoAgente(estado: string): AgenteIA['estado'] {
  const estadosValidos: AgenteIA['estado'][] = ['activo', 'esperando', 'detenido', 'error'];
  return estadosValidos.includes(estado as AgenteIA['estado']) ? estado as AgenteIA['estado'] : 'detenido';
}

function mapEstadoAstraura(estado: string): AstrauraCentral['estado'] {
  const estadosValidos: AstrauraCentral['estado'][] = ['online', 'degradado', 'offline'];
  return estadosValidos.includes(estado as AstrauraCentral['estado']) ? estado as AstrauraCentral['estado'] : 'offline';
}

function mapTipoHabilidad(tipo: string): HabilidadIA['tipo'] {
  const tiposValidos: HabilidadIA['tipo'][] = ['analisis', 'generacion', 'accion', 'memoria', 'comunicacion'];
  return tiposValidos.includes(tipo as HabilidadIA['tipo']) ? tipo as HabilidadIA['tipo'] : tipo as HabilidadIA['tipo'];
}

function mapTipoConector(tipo: string): ConectorIA['tipo'] {
  const tiposValidos: ConectorIA['tipo'][] = ['mcp', 'api', 'webhook', 'base-datos', 'sistema-archivos'];
  return tiposValidos.includes(tipo as ConectorIA['tipo']) ? tipo as ConectorIA['tipo'] : tipo as ConectorIA['tipo'];
}

function mapTipoLlamada(tipo: string): LlamadaIA['tipo'] {
  const tiposValidos: LlamadaIA['tipo'][] = ['habilidad', 'conector', 'agente', 'astraura'];
  return tiposValidos.includes(tipo as LlamadaIA['tipo']) ? tipo as LlamadaIA['tipo'] : 'habilidad';
}

function mapEstadoLlamada(estado: string): LlamadaIA['estado'] {
  const estadosValidos: LlamadaIA['estado'][] = ['en-curso', 'completada', 'fallida'];
  return estadosValidos.includes(estado as LlamadaIA['estado']) ? estado as LlamadaIA['estado'] : 'completada';
}

function mapAlcanceNodo(alcance: string): AgenteIA['alcance'] {
  const alcancesValidos: AgenteIA['alcance'][] = ['privado', 'contactos', 'grupo', 'comunidad', 'publico'];
  return alcancesValidos.includes(alcance as AgenteIA['alcance']) ? alcance as AgenteIA['alcance'] : 'privado';
}

export default function IA4D({ className }: Props) {
  const router = useRouter();
  const { posiciones, calcular } = useDisposicion();
  const [astraura, setAstraura] = useState<AstrauraCentral | null>(null);
  const [agentes, setAgentes] = useState<AgenteIA[]>([]);
  const [bots, setBots] = useState<BotIA[]>([]);
  const [habilidades, setHabilidades] = useState<HabilidadIA[]>([]);
  const [conectores, setConectores] = useState<ConectorIA[]>([]);
  const [llamadas, setLlamadas] = useState<LlamadaIA[]>([]);
  const [dueno, setDueno] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<HuecoIA[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filtroCerebro, setFiltroCerebro] = useState<FiltroCerebro>('todos');
  const [filtroGrupo, setFiltroGrupo] = useState<FiltroGrupo>('');
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstado>('todos');

  const cargarDatos = useCallback(async () => {
    try {
      setCargando(true);
      setError(null);

      const { data: { user } } = await createClient().auth.getUser();
      const uid = user?.id ?? '';
      setDueno(uid);

      const [astrauraRes, agentesRes, botsRes, habRes, conRes, llamRes] = await Promise.all([
        createClient()
          .from('astraura_158')
          .select('*')
          .eq('owner', uid)
          .order('updated_at', { ascending: false })
          .limit(1),
        createClient()
          .from('agentes_ia')
          .select('*')
          .eq('owner', uid)
          .order('updated_at', { ascending: false }),
        createClient()
          .from('bots_ia')
          .select('*')
          .eq('owner', uid)
          .order('t_actividad', { ascending: false }),
        createClient()
          .from('habilidades_ia')
          .select('*')
          .eq('owner', uid)
          .order('updated_at', { ascending: false }),
        createClient()
          .from('conectores_ia')
          .select('*')
          .eq('owner', uid)
          .order('updated_at', { ascending: false }),
        createClient()
          .from('llamadas_ia')
          .select('*')
          .eq('owner', uid)
          .order('t_inicio', { ascending: false })
          .limit(200),
      ]);

      if (astrauraRes.error) throw astrauraRes.error;
      if (agentesRes.error) throw agentesRes.error;
      if (botsRes.error) throw botsRes.error;
      if (habRes.error) throw habRes.error;
      if (conRes.error) throw conRes.error;
      if (llamRes.error) throw llamRes.error;

      const astrauraMap: AstrauraCentral | null = astrauraRes.data?.[0]
        ? {
            id: astrauraRes.data[0].id,
            titulo: astrauraRes.data[0].titulo ?? 'Astraura',
            version: astrauraRes.data[0].version ?? '1.0',
            estado: mapEstadoAstraura(astrauraRes.data[0].estado),
            capacidades: astrauraRes.data[0].capacidades ?? [],
            t_actividad: new Date(astrauraRes.data[0].updated_at ?? astrauraRes.data[0].created_at).getTime(),
          }
        : null;

      const agentesMap: AgenteIA[] = (agentesRes.data ?? []).map((a) => ({
        id: a.id,
        titulo: a.titulo,
        cerebroId: a.cerebro_id ?? 'cerebro-principal',
        estado: mapEstadoAgente(a.estado),
        habilidades: a.habilidad_ids ?? [],
        conectores: a.conector_ids ?? [],
        t_actividad: new Date(a.updated_at ?? a.created_at).getTime(),
        alcance: mapAlcanceNodo(a.alcance ?? 'privado'),
        dueno: a.owner ?? uid,
      }));

      const botsMap: BotIA[] = (botsRes.data ?? []).map((b) => ({
        id: b.id,
        titulo: b.titulo,
        agentePadreId: b.agente_padre_id,
        tarea: b.tarea ?? '',
        estado: mapEstadoAgente(b.estado),
        t_inicio: new Date(b.t_inicio ?? b.created_at).getTime(),
        t_actividad: new Date(b.t_actividad ?? b.updated_at ?? b.created_at).getTime(),
      }));

      const habilidadesMap: HabilidadIA[] = (habRes.data ?? []).map((h) => ({
        id: h.id,
        titulo: h.titulo,
        tipo: mapTipoHabilidad(h.tipo),
        descripcion: h.descripcion ?? '',
        agentesQueLaUsan: h.agente_ids ?? [],
      }));

      const conectoresMap: ConectorIA[] = (conRes.data ?? []).map((c) => ({
        id: c.id,
        titulo: c.titulo,
        tipo: mapTipoConector(c.tipo),
        endpoint: c.endpoint ?? '',
        agentesQueLoUsan: c.agente_ids ?? [],
      }));

      const llamadasMap: LlamadaIA[] = (llamRes.data ?? []).map((l) => ({
        de: l.de_id,
        a: l.a_id,
        tipo: mapTipoLlamada(l.tipo),
        t_inicio: new Date(l.t_inicio).getTime(),
        t_fin: l.t_fin ? new Date(l.t_fin).getTime() : undefined,
        estado: mapEstadoLlamada(l.estado ?? 'completada'),
      }));

      setAstraura(astrauraMap);
      setAgentes(agentesMap);
      setBots(botsMap);
      setHabilidades(habilidadesMap);
      setConectores(conectoresMap);
      setLlamadas(llamadasMap);
      if (astrauraMap) {
        setHuecos(huecosIA({ astraura: astrauraMap, agentes: agentesMap, bots: botsMap, habilidades: habilidadesMap, conectores: conectoresMap, llamadas: llamadasMap, ahora: Date.now(), filtroCerebro, filtroGrupo: filtroGrupo || undefined, filtroEstado }));
      }
    } catch {
      setError('No se pudieron cargar los datos de la constelación de IA.');
    } finally {
      setCargando(false);
    }
  }, [filtroCerebro, filtroGrupo, filtroEstado]);

  useEffect(() => {
    void cargarDatos();
    const interval = window.setInterval(() => void cargarDatos(), 60_000);
    return () => window.clearInterval(interval);
  }, [cargarDatos]);

  const cerebrosDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const a of agentes) set.add(a.cerebroId);
    return Array.from(set).sort();
  }, [agentes]);

  const ahora = useMemo(() => Date.now(), [astraura, agentes, bots, habilidades, conectores, llamadas]);
  const entrada: EntradaPlantillaIA | null = useMemo(
    () => {
      if (!astraura) return null;
      return {
        astraura,
        agentes,
        bots,
        habilidades,
        conectores,
        llamadas,
        ahora,
        filtroCerebro,
        filtroGrupo: filtroGrupo || undefined,
        filtroEstado,
      };
    },
    [ahora, astraura, agentes, bots, habilidades, conectores, llamadas, filtroCerebro, filtroGrupo, filtroEstado]
  );
const { grafo, siguientePaso, huecos: huecosCalculados, padres } = useMemo(
    () => (entrada ? construirGrafoIA(entrada) : { grafo: { nodos: new Map(), aristas: [], ramas: new Map() }, siguientePaso: null, huecos: [], padres: new Map() }),
    [entrada, astraura]
  );
  const ids = useMemo(() => [...grafo.nodos.keys()], [grafo]);
  const padresIndices = useMemo(() => {
    const idToIndex = new Map(ids.map((id, i) => [id, i]));
    return ids.map((id) => {
      const padreId = padres.get(id);
      return padreId != null && idToIndex.has(padreId) ? idToIndex.get(padreId)! : -1;
    });
  }, [ids, padres]);

  useEffect(() => {
    void calcular({ modo: 'radial', padres: padresIndices, opciones: { radioAnillo: 3.5, alturaAnillo: 1.2 } });
  }, [grafo, ids, calcular, padresIndices]);

  useEffect(() => {
    setHuecos(huecosCalculados);
  }, [huecosCalculados]);

  const nodo = seleccionado ? grafo.nodos.get(seleccionado) : null;
  const agenteSiguiente = siguientePaso ? grafo.nodos.get(`ia:agente:${siguientePaso}`) : null;

  if (cargando) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Conectando con la constelación de IA…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <AlertTriangle className="h-8 w-8" />
          <p className="text-center">{error}</p>
          <button
            type="button"
            onClick={() => void cargarDatos()}
            className="cursor-pointer rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!astraura) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <Cpu className="h-8 w-8" />
          <p className="text-center">No hay Astraura configurada. Crea una en el panel de IA.</p>
          <button
            type="button"
            onClick={() => router.push('/agent?tab=astraura-158')}
            className="cursor-pointer rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            Ir a Astraura
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Astraura en el centro; agentes y bots como cometas; habilidades y conectores como lunas; llamadas como partículas en vivo.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filtroCerebro}
            onChange={(e) => setFiltroCerebro(e.target.value as FiltroCerebro)}
            className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
            aria-label="Filtrar por cerebro"
          >
            <option value="todos">Todos los cerebros</option>
            <option value="propio">Solo propio</option>
            <option value="grupo">Grupo</option>
            <option value="comunidad">Comunidad</option>
          </select>
          {cerebrosDisponibles.length > 0 && (
            <select
              value={filtroGrupo}
              onChange={(e) => setFiltroGrupo(e.target.value)}
              className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
              aria-label="Filtrar por grupo/cerebro"
            >
              <option value="">Todos los grupos</option>
              {cerebrosDisponibles.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          )}
          <select
            value={filtroEstado}
            onChange={(e) => setFiltroEstado(e.target.value as FiltroEstado)}
            className="cursor-pointer rounded-lg border border-border bg-card px-2 py-1 text-sm text-foreground"
            aria-label="Filtrar por estado"
          >
            <option value="todos">Todos los estados</option>
            <option value="activo">Activo</option>
            <option value="esperando">Esperando</option>
            <option value="detenido">Detenido</option>
            <option value="error">Error</option>
          </select>
          {nodo && (
            <button
              type="button"
              onClick={() => router.push(nodo.ref)}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent"
            >
              Abrir «{nodo.titulo}» en su app <ArrowUpRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {huecos.length > 0 && (
        <div className="flex flex-wrap gap-1" role="list" aria-label="Huecos detectados">
          {huecos.slice(0, 5).map((h, i) => (
            <button
              key={i}
              type="button"
              role="listitem"
              className="cursor-pointer rounded-full border border-warning/30 bg-warning/10 px-2 py-1 text-xs text-warning-foreground transition-colors hover:bg-warning/20"
              title={h.detalle}
            >
              <AlertTriangle className="h-3 w-3 inline-block align-middle mr-1" />
              {h.motivo}: {h.id}
            </button>
          ))}
          {huecos.length > 5 && (
            <span className="px-2 py-1 text-xs text-muted-foreground">+{huecos.length - 5} más</span>
          )}
        </div>
      )}

      <div className="min-h-[30rem] flex-1 relative">
        <EscenaRamas
          grafo={grafo}
          posiciones={posiciones}
          seleccionado={seleccionado}
          onSeleccionar={setSeleccionado}
          capasVisibles={[]}
        />
        {agenteSiguiente && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
            <Zap className="h-4 w-4" />
            <span>Siguiente agente activo: <strong>{agenteSiguiente.titulo}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda de la constelación de IA">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Brain className="h-3 w-3" /> Astraura
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Bot className="h-3 w-3" /> Agentes
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Zap className="h-3 w-3" /> Bots
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Cpu className="h-3 w-3" /> Habilidades
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Wifi className="h-3 w-3" /> Conectores
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Layers className="h-3 w-3" /> Llamadas
        </span>
        {agentes.map((a) => (
          <button
            key={a.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`ia:agente:${a.id}`)}
            className={cn('cursor-pointer rounded-full border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent', seleccionado === `ia:agente:${a.id}` && 'bg-accent text-foreground')}
          >
            {a.titulo}
          </button>
        ))}
      </div>
    </div>
  );
}