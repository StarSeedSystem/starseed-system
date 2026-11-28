'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, Layers, GitBranch, Users, AlertTriangle, Scale, FileText, MessageSquare, Vote, CheckCircle2, Zap, Landmark } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { cn } from '@/lib/utils';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  construirGrafoPolitica,
  huecosPolitica,
  siguientePasoRecomendado,
  type EntradaPlantillaPolitica,
  type PropuestaPolitica,
  type EnmiendaPolitica,
  type DebatePolitico,
  type VotoPolitico,
  type AlineacionPartido,
  type AsambleaPolitica,
  type HuecoPolitica,
} from '@/lib/ramas4d/plantillas/politica';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo el proceso político…
    </div>
  ),
});

interface Props {
  className?: string;
}

function mapFasePropuesta(fase: string): PropuestaPolitica['fase'] {
  const fasesValidas: PropuestaPolitica['fase'][] = ['propuesta', 'enmienda', 'debate', 'votacion', 'decision', 'ejecucion', 'archivada'];
  return fasesValidas.includes(fase as PropuestaPolitica['fase']) ? fase as PropuestaPolitica['fase'] : 'propuesta';
}

function mapEstadoEnmienda(estado: string): EnmiendaPolitica['estado'] {
  const estadosValidos: EnmiendaPolitica['estado'][] = ['pendiente', 'aprobada', 'rechazada', 'retirada'];
  return estadosValidos.includes(estado as EnmiendaPolitica['estado']) ? estado as EnmiendaPolitica['estado'] : 'pendiente';
}

function mapEstadoDebate(estado: string): DebatePolitico['estado'] {
  const estadosValidos: DebatePolitico['estado'][] = ['abierto', 'cerrado', 'archivado'];
  return estadosValidos.includes(estado as DebatePolitico['estado']) ? estado as DebatePolitico['estado'] : 'abierto';
}

function mapTipoVoto(tipo: string): VotoPolitico['tipo'] {
  const tiposValidos: VotoPolitico['tipo'][] = ['a-favor', 'en-contra', 'abstencion'];
  return tiposValidos.includes(tipo as VotoPolitico['tipo']) ? tipo as VotoPolitico['tipo'] : 'a-favor';
}

function mapPosicionAlineacion(posicion: string): AlineacionPartido['posicion'] {
  const posicionesValidas: AlineacionPartido['posicion'][] = ['a-favor', 'en-contra', 'neutral'];
  return posicionesValidas.includes(posicion as AlineacionPartido['posicion']) ? posicion as AlineacionPartido['posicion'] : 'neutral';
}

export default function Politica4D({ className }: Props) {
  const router = useRouter();
  const { posiciones, calcular } = useDisposicion();
  const [propuestas, setPropuestas] = useState<PropuestaPolitica[]>([]);
  const [enmiendas, setEnmiendas] = useState<EnmiendaPolitica[]>([]);
  const [debates, setDebates] = useState<DebatePolitico[]>([]);
  const [votos, setVotos] = useState<VotoPolitico[]>([]);
  const [alineaciones, setAlineaciones] = useState<AlineacionPartido[]>([]);
  const [asambleas, setAsambleas] = useState<AsambleaPolitica[]>([]);
  const [dueno, setDueno] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<HuecoPolitica[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    try {
      setCargando(true);
      setError(null);

      const { data: { user } } = await createClient().auth.getUser();
      const uid = user?.id ?? '';
      setDueno(uid);

      const [propRes, enmRes, debRes, votRes, aliRes, asmRes] = await Promise.all([
        createClient()
          .from('propuestas_politicas')
          .select('*')
          .eq('owner', uid)
          .order('created_at', { ascending: false }),
        createClient()
          .from('enmiendas_politicas')
          .select('*')
          .eq('owner', uid)
          .order('created_at', { ascending: false }),
        createClient()
          .from('debates_politicos')
          .select('*')
          .eq('owner', uid)
          .order('t_inicio', { ascending: false }),
        createClient()
          .from('votos_politicos')
          .select('*')
          .eq('owner', uid)
          .order('t', { ascending: false }),
        createClient()
          .from('alineaciones_partido')
          .select('*')
          .eq('owner', uid)
          .order('created_at', { ascending: false }),
        createClient()
          .from('asambleas_politicas')
          .select('*')
          .eq('owner', uid)
          .order('created_at', { ascending: false }),
      ]);

      if (propRes.error) throw propRes.error;
      if (enmRes.error) throw enmRes.error;
      if (debRes.error) throw debRes.error;
      if (votRes.error) throw votRes.error;
      if (aliRes.error) throw aliRes.error;
      if (asmRes.error) throw asmRes.error;

      const propuestasMap: PropuestaPolitica[] = (propRes.data ?? []).map((p) => ({
        id: p.id,
        titulo: p.titulo,
        fase: mapFasePropuesta(p.fase),
        autorId: p.autor_id,
        enmiendas: p.enmienda_ids ?? [],
        debates: p.debate_ids ?? [],
        votos: p.voto_ids ?? [],
        alineaciones: p.alineacion_ids ?? [],
        t_creado: new Date(p.created_at).getTime(),
        t_actividad: new Date(p.updated_at).getTime(),
      }));

      const enmiendasMap: EnmiendaPolitica[] = (enmRes.data ?? []).map((e) => ({
        id: e.id,
        propuestaId: e.propuesta_id,
        titulo: e.titulo,
        autorId: e.autor_id,
        estado: mapEstadoEnmienda(e.estado),
        t_creado: new Date(e.created_at).getTime(),
      }));

      const debatesMap: DebatePolitico[] = (debRes.data ?? []).map((d) => ({
        id: d.id,
        propuestaId: d.propuesta_id,
        titulo: d.titulo,
        participantes: d.participantes ?? [],
        estado: mapEstadoDebate(d.estado),
        t_inicio: new Date(d.t_inicio).getTime(),
        t_fin: d.t_fin ? new Date(d.t_fin).getTime() : undefined,
      }));

      const votosMap: VotoPolitico[] = (votRes.data ?? []).map((v) => ({
        id: v.id,
        propuestaId: v.propuesta_id,
        participanteId: v.participante_id,
        tipo: mapTipoVoto(v.tipo),
        peso: v.peso ?? 1,
        t: new Date(v.t).getTime(),
      }));

      const alineacionesMap: AlineacionPartido[] = (aliRes.data ?? []).map((a) => ({
        id: a.id,
        partidoId: a.partido_id,
        propuestaId: a.propuesta_id,
        posicion: mapPosicionAlineacion(a.posicion),
        intensidad: a.intensidad ?? 0.5,
      }));

      const asambleasMap: AsambleaPolitica[] = (asmRes.data ?? []).map((a) => ({
        id: a.id,
        nombre: a.nombre,
        slug: a.slug,
        quorum: { alcanzado: a.quorum_alcanzado ?? 0, total: a.quorum_total ?? 0 },
        miembros: a.miembros ?? 0,
      }));

      setPropuestas(propuestasMap);
      setEnmiendas(enmiendasMap);
      setDebates(debatesMap);
      setVotos(votosMap);
      setAlineaciones(alineacionesMap);
      setAsambleas(asambleasMap);
      setHuecos(huecosPolitica(propuestasMap, enmiendasMap, debatesMap, votosMap, alineacionesMap, asambleasMap));
    } catch {
      setError('No se pudieron cargar los datos del proceso político.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarDatos();
    const interval = window.setInterval(() => void cargarDatos(), 60_000);
    return () => window.clearInterval(interval);
  }, [cargarDatos]);

  const ahora = useMemo(() => Date.now(), [propuestas, enmiendas, debates, votos, alineaciones, asambleas]);
  const entrada: EntradaPlantillaPolitica = useMemo(
    () => ({ ahora, propuestas, enmiendas, debates, votos, alineaciones, asambleas, dueno, alcance: 'publico' }),
    [ahora, propuestas, enmiendas, debates, votos, alineaciones, asambleas, dueno]
  );
  const { grafo, siguientePaso, huecos: huecosCalculados, padres } = useMemo(
    () => construirGrafoPolitica(entrada),
    [entrada]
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
    void calcular({ modo: 'radial', padres: padresIndices, opciones: { radioAnillo: 3.8, alturaAnillo: 1.4 } });
  }, [grafo, ids, calcular, padresIndices]);

  useEffect(() => {
    setHuecos(huecosCalculados);
  }, [huecosCalculados]);

  const nodo = seleccionado ? grafo.nodos.get(seleccionado) : null;
  const propuestaRecomendada = siguientePaso ? grafo.nodos.get(`pol:propuesta:${siguientePaso}`) : null;

  if (cargando) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Conectando con el proceso político…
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

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          PoliGenesis: propuesta → enmiendas → debates → votos (partículas) → decisión → ejecución; alineaciones y línea de tiempo.
        </p>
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
              {h.motivo}: {h.entidadId}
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
        {propuestaRecomendada && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
            <Zap className="h-4 w-4" />
            <span>Siguiente: <strong>{propuestaRecomendada.titulo}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda del proceso político">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Layers className="h-3 w-3" /> Capas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <GitBranch className="h-3 w-3" /> Propuestas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <FileText className="h-3 w-3" /> Enmiendas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <MessageSquare className="h-3 w-3" /> Debates
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Vote className="h-3 w-3" /> Votos
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <CheckCircle2 className="h-3 w-3" /> Decisiones
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Landmark className="h-3 w-3" /> Ejecución
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Users className="h-3 w-3" /> Partidos/Asambleas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Scale className="h-3 w-3" /> Alineaciones
        </span>
        {propuestas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`pol:propuesta:${p.id}`)}
            className={cn('cursor-pointer rounded-full border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent', seleccionado === `pol:propuesta:${p.id}` && 'bg-accent text-foreground')}
          >
            {p.titulo}
          </button>
        ))}
      </div>
    </div>
  );
}