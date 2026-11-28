'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, Layers, GitBranch, Users, AlertTriangle, Zap, Brain, Network, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  construirGrafoProcesos,
  huecosProcesos,
  type EntradaPlantillaProcesos,
  type ProcesoEntrada,
  type AgenteEntrada,
  type PasoEntrada,
  type FalloEntrada,
  type RelevoEntrada,
  type HuecoProceso,
} from '@/lib/ramas4d/plantillas/procesos';
import {
  crearProcesosGenesis,
  crearProcesosPoliGenesis,
  crearProcesosMetaGenesis,
  type ProcesoData,
} from '@/lib/ramas4d/fuentes/procesos';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo los procesos multiagénticos…
    </div>
  ),
});

interface Props {
  className?: string;
}

function mapNivel(nivel: string): 'genesis' | 'poligenesis' | 'metagenesis' {
  return (['genesis', 'poligenesis', 'metagenesis'] as const).includes(nivel as any) ? nivel as any : 'genesis';
}

function mapEstadoProceso(estado: string): ProcesoEntrada['estado'] {
  const estadosValidos: ProcesoEntrada['estado'][] = ['en_marcha', 'esperando', 'pausado', 'fallando', 'sin_dato'];
  return estadosValidos.includes(estado as ProcesoEntrada['estado']) ? estado as ProcesoEntrada['estado'] : 'sin_dato';
}

function mapTipoPaso(tipo: string): PasoEntrada['tipo'] {
  const tiposValidos: PasoEntrada['tipo'][] = ['leer', 'escribir', 'probar', 'revisar', 'integrar'];
  return tiposValidos.includes(tipo as PasoEntrada['tipo']) ? tipo as PasoEntrada['tipo'] : 'leer';
}

function mapResultadoPaso(resultado: string): PasoEntrada['resultado'] {
  const resultadosValidos: PasoEntrada['resultado'][] = ['exito', 'fallo', 'en_curso', 'sin_dato'];
  return resultadosValidos.includes(resultado as PasoEntrada['resultado']) ? resultado as PasoEntrada['resultado'] : 'sin_dato';
}

function mapearProceso(proceso: ProcesoData): ProcesoEntrada {
  return {
    id: proceso.id,
    nivel: mapNivel(proceso.nivel),
    titulo: proceso.titulo,
    estado: mapEstadoProceso(proceso.estado),
    director: proceso.director,
    agentes: proceso.agentes.map((a) => ({
      id: a.id,
      nombre: a.nombre,
      modelo: a.modelo,
      medio: a.medio,
      estado: mapEstadoProceso(a.estado),
      tiempoSegundos: a.tiempoSegundos,
      pasosActuales: a.pasosActuales.map(mapTipoPaso),
      fallos: a.fallos.map((f) => ({
        paso: mapTipoPaso(f.paso),
        motivo: f.motivo,
        t: f.t,
        agenteId: f.agenteId,
      })),
    })),
    pasos: proceso.pasos.map((p) => ({
      tipo: mapTipoPaso(p.tipo),
      estado: mapEstadoProceso(p.estado),
      agenteId: p.agenteId,
      t_inicio: p.t_inicio,
      t_fin: p.t_fin,
      resultado: mapResultadoPaso(p.resultado),
    })),
    dependencias: proceso.dependencias,
    t_inicio: proceso.t_inicio,
    t_actualizacion: proceso.t_actualizacion,
  };
}

function generarRelevos(procesos: ProcesoEntrada[]): RelevoEntrada[] {
  const relevos: RelevoEntrada[] = [];
  for (const proceso of procesos) {
    const agentesOrdenados = proceso.agentes.filter((a) => a.pasosActuales.length > 0);
    for (let i = 0; i < agentesOrdenados.length - 1; i++) {
      const de = agentesOrdenados[i];
      const a = agentesOrdenados[i + 1];
      relevos.push({
        procesoId: proceso.id,
        de: de.id,
        a: a.id,
        t: proceso.t_actualizacion,
        medio: a.medio,
        modelo: a.modelo,
      });
    }
  }
  return relevos;
}

export default function Procesos4D({ className }: Props) {
  const router = useRouter();
  const { posiciones, calcular } = useDisposicion();
  const [procesos, setProcesos] = useState<ProcesoEntrada[]>([]);
  const [dueno, setDueno] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<HuecoProceso[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarProcesos = useCallback(async () => {
    try {
      setCargando(true);
      setError(null);

      const genesis = crearProcesosGenesis().map(mapearProceso);
      const poligenesis = crearProcesosPoliGenesis().map(mapearProceso);
      const metagenesis = crearProcesosMetaGenesis().map(mapearProceso);

      const todosProcesos = [...genesis, ...poligenesis, ...metagenesis];
      setProcesos(todosProcesos);
      setDueno('sistema');
      setHuecos(huecosProcesos(todosProcesos, generarRelevos(todosProcesos)));
    } catch {
      setError('No se pudieron generar los datos de los procesos.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarProcesos();
    const interval = window.setInterval(() => void cargarProcesos(), 30_000);
    return () => window.clearInterval(interval);
  }, [cargarProcesos]);

  const ahora = useMemo(() => Date.now(), [procesos]);
  const relevos = useMemo(() => generarRelevos(procesos), [procesos]);

  const entrada: EntradaPlantillaProcesos = useMemo(
    () => ({ ahora, procesos, relevos, dueno, alcance: 'privado' }),
    [ahora, procesos, relevos, dueno]
  );

  const { grafo, siguientePaso, huecos: huecosCalculados, padres } = useMemo(
    () => construirGrafoProcesos(entrada),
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
    void calcular({ modo: 'radial', padres: padresIndices, opciones: { radioAnillo: 3.5, alturaAnillo: 1.2 } });
  }, [grafo, ids, calcular, padresIndices]);

  useEffect(() => {
    setHuecos(huecosCalculados);
  }, [huecosCalculados]);

  const nodo = seleccionado ? grafo.nodos.get(seleccionado) : null;
  const pasoRecomendado = siguientePaso ? grafo.nodos.get(`paso:${siguientePaso}`) : null;

  if (cargando) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Conectando con los procesos…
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
            onClick={() => void cargarProcesos()}
            className="cursor-pointer rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4 inline-block mr-1" />
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (procesos.length === 0) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <AlertTriangle className="h-8 w-8" />
          <p className="text-center">No hay datos de procesos disponibles.</p>
        </div>
      </div>
    );
  }

  const procesosPorNivel = useMemo(() => {
    const mapa: Record<string, ProcesoEntrada[]> = { genesis: [], poligenesis: [], metagenesis: [] };
    for (const p of procesos) {
      mapa[p.nivel].push(p);
    }
    return mapa;
  }, [procesos]);

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Ramificación multiagéntica: proceso → director → agentes → pasos (leer, escribir, probar, revisar, integrar) → relevos → resultados.
          Genesis (persona), PoliGenesis (grupo), MetaGenesis (global).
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
        {pasoRecomendado && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-200">
            <Zap className="h-4 w-4" />
            <span>Siguiente: <strong>{pasoRecomendado.titulo}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda de los procesos">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Layers className="h-3 w-3" /> Capas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <GitBranch className="h-3 w-3" /> Procesos
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Users className="h-3 w-3" /> Agentes
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Zap className="h-3 w-3" /> Pasos
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <AlertTriangle className="h-3 w-3" /> Fallos
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Network className="h-3 w-3" /> Relevos
        </span>
        {procesosPorNivel.genesis.map((p) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`proc:${p.id}`)}
            className={cn(
              'cursor-pointer rounded-full border border-border px-2 py-1 text-xs transition-colors hover:bg-accent',
              'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
              seleccionado === `proc:${p.id}` && 'bg-emerald-500/40 text-emerald-50'
            )}
            title="Genesis (persona)"
          >
            <Brain className="h-3 w-3 inline-block mr-1" />
            {p.titulo}
          </button>
        ))}
        {procesosPorNivel.poligenesis.map((p) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`proc:${p.id}`)}
            className={cn(
              'cursor-pointer rounded-full border border-border px-2 py-1 text-xs transition-colors hover:bg-accent',
              'bg-amber-500/20 text-amber-300 border-amber-500/30',
              seleccionado === `proc:${p.id}` && 'bg-amber-500/40 text-amber-50'
            )}
            title="PoliGenesis (grupo/página/comunidad)"
          >
            <Users className="h-3 w-3 inline-block mr-1" />
            {p.titulo}
          </button>
        ))}
        {procesosPorNivel.metagenesis.map((p) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`proc:${p.id}`)}
            className={cn(
              'cursor-pointer rounded-full border border-border px-2 py-1 text-xs transition-colors hover:bg-accent',
              'bg-violet-500/20 text-violet-300 border-violet-500/30',
              seleccionado === `proc:${p.id}` && 'bg-violet-500/40 text-violet-50'
            )}
            title="MetaGenesis (global)"
          >
            <Network className="h-3 w-3 inline-block mr-1" />
            {p.titulo}
          </button>
        ))}
      </div>
    </div>
  );
}