'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Zap, Bot, Sparkles, Link2, Filter, AlertTriangle, Activity } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { cn } from '@/lib/utils';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import {
  construirGrafoIA,
  filtroPorCerebro,
  filtroPorGrupo,
  filtroPorEstado,
  entidadesActivas,
  type EntradaPlantillaIA,
  type EntidadIA,
  type LlamadaIA,
  type HuecoIA,
  type PlantillaIA,
} from '@/lib/ramas4d/plantillas/ia';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo el universo IA…
    </div>
  ),
});

interface Props {
  className?: string;
}

function filtrarGrafo(plantilla: PlantillaIA, idsFiltrados: string[]): { grafo: Grafo4D; padresArray: number[] } {
  const nodosFiltrados: Nodo[] = [];
  const idAIndice = new Map<string, number>();

  for (const id of idsFiltrados) {
    const nodo = plantilla.grafo.nodos.get(id);
    if (nodo) {
      idAIndice.set(id, nodosFiltrados.length);
      nodosFiltrados.push(nodo);
    }
  }

  const grafoFiltrado: Grafo4D = {
    nodos: new Map(nodosFiltrados.map((n) => [n.id, n])),
    aristas: plantilla.grafo.aristas.filter((a) => idAIndice.has(a.de) && idAIndice.has(a.a)),
    ramas: new Map(),
  };

  for (const [padreId, hijos] of plantilla.grafo.ramas.entries()) {
    const nuevosHijos = hijos.filter((h) => idAIndice.has(h));
    if (nuevosHijos.length > 0 && idAIndice.has(padreId)) {
      grafoFiltrado.ramas.set(padreId, nuevosHijos);
    }
  }

  const padresArray: number[] = [];
  for (const id of idsFiltrados) {
    const padreId = plantilla.padres.get(id);
    if (padreId && idAIndice.has(padreId)) {
      padresArray.push(idAIndice.get(padreId)!);
    } else {
      padresArray.push(-1);
    }
  }

  return { grafo: grafoFiltrado, padresArray };
}

export default function IA4D({ className }: Props) {
  const router = useRouter();
  const { posiciones, calcular } = useDisposicion();
  const [entidades, setEntidades] = useState<EntidadIA[]>([]);
  const [llamadas, setLlamadas] = useState<LlamadaIA[]>([]);
  const [dueno, setDueno] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<HuecoIA[]>([]);
  const [filtroCerebro, setFiltroCerebro] = useState<string>('');
  const [filtroGrupo, setFiltroGrupo] = useState<string>('');
  const [filtroEstado, setFiltroEstado] = useState<string>('');

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data } = await createClient().auth.getUser();
      const uid = data.user?.id ?? '';
      setDueno(uid);

      const { data: cerebros } = await createClient()
        .from('astraura_cerebros')
        .select('id, nombre, owner, scope, updated_at')
        .eq('owner', uid);

      const { data: agentes } = await createClient()
        .from('astraura_agentes')
        .select('id, nombre, cerebro_id, estado, peso, updated_at, owner, scope')
        .eq('owner', uid);

      const { data: bots } = await createClient()
        .from('astraura_bots')
        .select('id, nombre, grupo_id, estado, peso, updated_at, owner, scope')
        .eq('owner', uid);

      const { data: habilidades } = await createClient()
        .from('astraura_habilidades')
        .select('id, nombre, ref, owner, scope, updated_at')
        .eq('owner', uid);

      const { data: conectores } = await createClient()
        .from('astraura_conectores')
        .select('id, nombre, ref, owner, scope, updated_at')
        .eq('owner', uid);

      const { data: llamadasData } = await createClient()
        .from('astraura_llamadas')
        .select('de_id, a_id, tipo, intensidad, created_at')
        .order('created_at', { ascending: false })
        .limit(200);

      if (!vivo) return;

      const mapeados: EntidadIA[] = [
        ...(cerebros ?? []).map((c) => ({
          id: `astraura:${c.id}`,
          titulo: c.nombre ?? 'Astraura',
          tipo: 'astraura' as const,
          ref: `/astraura?cerebro=${c.id}`,
          alcance: (c.scope === 'account' ? 'privado' : 'grupo') as const,
          dueno: c.owner ?? uid,
          cerebroId: c.id,
          t_actividad: c.updated_at ? Date.parse(c.updated_at) : undefined,
        })),
        ...(agentes ?? []).map((a) => ({
          id: `agente:${a.id}`,
          titulo: a.nombre,
          tipo: 'agente' as const,
          ref: `/astraura/agentes/${a.id}`,
          alcance: (a.scope === 'account' ? 'privado' : 'grupo') as const,
          dueno: a.owner ?? uid,
          cerebroId: a.cerebro_id,
          estado: (a.estado ?? 'activo') as const,
          peso: a.peso,
          t_actividad: a.updated_at ? Date.parse(a.updated_at) : undefined,
        })),
        ...(bots ?? []).map((b) => ({
          id: `bot:${b.id}`,
          titulo: b.nombre,
          tipo: 'bot' as const,
          ref: `/astraura/bots/${b.id}`,
          alcance: (b.scope === 'account' ? 'privado' : 'grupo') as const,
          dueno: b.owner ?? uid,
          grupoId: b.grupo_id,
          estado: (b.estado ?? 'activo') as const,
          peso: b.peso,
          t_actividad: b.updated_at ? Date.parse(b.updated_at) : undefined,
        })),
        ...(habilidades ?? []).map((h) => ({
          id: `habilidad:${h.id}`,
          titulo: h.nombre,
          tipo: 'habilidad' as const,
          ref: h.ref ?? `/astraura/habilidades/${h.id}`,
          alcance: (h.scope === 'account' ? 'privado' : 'grupo') as const,
          dueno: h.owner ?? uid,
          t_actividad: h.updated_at ? Date.parse(h.updated_at) : undefined,
        })),
        ...(conectores ?? []).map((c) => ({
          id: `conector:${c.id}`,
          titulo: c.nombre,
          tipo: 'conector' as const,
          ref: c.ref ?? `/astraura/conectores/${c.id}`,
          alcance: (c.scope === 'account' ? 'privado' : 'grupo') as const,
          dueno: c.owner ?? uid,
          t_actividad: c.updated_at ? Date.parse(c.updated_at) : undefined,
        })),
      ];

      const llamadasMapeadas: LlamadaIA[] = (llamadasData ?? []).map((l) => ({
        de: l.de_id,
        a: l.a_id,
        t: l.created_at ? Date.parse(l.created_at) : Date.now(),
        intensidad: l.intensidad,
        tipo: (l.tipo ?? 'sincroniza') as LlamadaIA['tipo'],
      }));

      setEntidades(mapeados);
      setLlamadas(llamadasMapeadas);
    })();
    return () => { vivo = false; };
  }, []);

  const ahora = useMemo(() => Date.now(), [entidades]);
  const entrada: EntradaPlantillaIA = useMemo(
    () => ({ ahora, entidades, llamadas, observador: { id: dueno } }),
    [ahora, entidades, llamadas, dueno]
  );
  const plantilla = useMemo(() => construirGrafoIA(entrada), [entrada]);
  const { grafo, astrauraId, huecos: huecosPlantilla, padres } = plantilla;
  const ids = useMemo(() => [...grafo.nodos.keys()], [grafo]);

  const idsFiltrados = useMemo(() => {
    let resultado = ids;
    if (filtroCerebro) resultado = filtroPorCerebro(plantilla, filtroCerebro);
    if (filtroGrupo) resultado = filtroPorGrupo(plantilla, filtroGrupo);
    if (filtroEstado) resultado = filtroPorEstado(plantilla, filtroEstado);
    return resultado;
  }, [ids, plantilla, filtroCerebro, filtroGrupo, filtroEstado]);

  const { grafo: grafoFiltrado, padresArray } = useMemo(
    () => filtrarGrafo(plantilla, idsFiltrados),
    [plantilla, idsFiltrados]
  );

  useEffect(() => {
    void calcular({ modo: 'radial', padres: padresArray, opciones: { radioAnillo: 3.0, alturaAnillo: 1.2 } });
  }, [calcular, padresArray]);

  const nodo = seleccionado ? grafoFiltrado.nodos.get(seleccionado) : null;
  const activos = useMemo(() => entidadesActivas(plantilla), [plantilla]);
  const huecos = huecosPlantilla;

  const cerebrosDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const nodo of grafo.nodos.values()) {
      for (const capa of nodo.capas) {
        if (capa.startsWith('cerebro:')) set.add(capa.replace('cerebro:', ''));
      }
    }
    return Array.from(set);
  }, [grafo]);

  const gruposDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const nodo of grafo.nodos.values()) {
      for (const capa of nodo.capas) {
        if (capa.startsWith('grupo:')) set.add(capa.replace('grupo:', ''));
      }
    }
    return Array.from(set);
  }, [grafo]);

  const estadosDisponibles = useMemo(() => {
    const set = new Set<string>();
    for (const nodo of grafo.nodos.values()) {
      for (const etiqueta of nodo.etiquetas) {
        if (['activo', 'esperando', 'detenido', 'error'].includes(etiqueta)) set.add(etiqueta);
      }
    }
    return Array.from(set);
  }, [grafo]);

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Astraura en el centro; agentes y bots como cometas que viajan mientras trabajan; habilidades y conectores como lunas; llamadas como partículas en vivo.
        </p>
        {nodo && (
          <button
            type="button"
            onClick={() => router.push(nodo.ref)}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent"
          >
            Abrir «{nodo.titulo}» en su app
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filtros IA">
        <select
          value={filtroCerebro}
          onChange={(e) => setFiltroCerebro(e.target.value)}
          className="cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
          aria-label="Filtrar por cerebro"
        >
          <option value="">Todos los cerebros</option>
          {cerebrosDisponibles.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={filtroGrupo}
          onChange={(e) => setFiltroGrupo(e.target.value)}
          className="cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
          aria-label="Filtrar por grupo"
        >
          <option value="">Todos los grupos</option>
          {gruposDisponibles.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="cursor-pointer rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
          aria-label="Filtrar por estado"
        >
          <option value="">Todos los estados</option>
          {estadosDisponibles.map((e) => (
            <option key={e} value={e}>
              {e}
            </option>
          ))}
        </select>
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
          grafo={grafoFiltrado}
          posiciones={posiciones}
          seleccionado={seleccionado}
          onSeleccionar={setSeleccionado}
          capasVisibles={[]}
        />
        {activos.length > 0 && (
          <div className="absolute bottom-4 left-4 flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success-foreground">
            <Activity className="h-4 w-4 animate-pulse" />
            <span>{activos.length} cometas activas ahora</span>
          </div>
        )}
        {astrauraId && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-primary-foreground">
            <Sparkles className="h-4 w-4" />
            <span>Astraura: <strong>{grafo.nodos.get(astrauraId)?.titulo ?? 'núcleo'}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda del universo IA">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Sparkles className="h-3 w-3 text-yellow-500" /> Astraura
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Zap className="h-3 w-3 text-blue-500" /> Agentes
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Bot className="h-3 w-3 text-green-500" /> Bots
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Link2 className="h-3 w-3 text-purple-500" /> Habilidades
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Link2 className="h-3 w-3 text-orange-500" /> Conectores
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Filter className="h-3 w-3" /> Filtros: cerebro, grupo, estado
        </span>
      </div>
    </div>
  );
}