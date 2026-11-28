'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, Layers, GitBranch, Users, AlertTriangle, Zap, Brain, Cloud, Cpu, Moon, FileText, RefreshCw } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { cn } from '@/lib/utils';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  construirGrafoMetagenesis,
  huecosMetagenesis,
  siguienteTareaRecomendada,
  type EntradaPlantillaMetagenesis,
  type OlaMetagenesis,
  type TareaMetagenesis,
  type AgenteMetagenesis,
  type MedioMetagenesis,
  type SuenoMetagenesis,
  type PublicacionMetagenesis,
  type HuecoMetagenesis,
} from '@/lib/ramas4d/plantillas/metagenesis';
import { estadoDeOla, type EstadoOla } from '@/lib/mando/estado-ola';
import type { EstadoMando, TareaOla, LatidoTarea, FotoEnjambre, InformeOla } from '@/lib/mando/tipos';
import type { DatosSuenos, SesionSuenos } from '@/lib/mando/suenos-tipos';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo el núcleo de MetaGenesis…
    </div>
  ),
});

interface Props {
  className?: string;
}

function mapEstadoOla(ola: { id: string; enCurso?: number; bloqueantes: number; pendientes?: number; restantes: number; total: number; procesadas: number; sinCambios: number }): OlaMetagenesis['estado'] {
  const estado = estadoDeOla(ola as any);
  switch (estado) {
    case 'en-curso': return 'en_curso';
    case 'completa': return 'completada';
    case 'bloqueada': return 'bloqueada';
    case 'en-espera': return 'planificada';
    case 'terminada': return 'completada';
    default: return 'planificada';
  }
}

function mapTipoAgente(tipo: string): AgenteMetagenesis['tipo'] {
  switch (tipo.toLowerCase()) {
    case 'director': return 'director';
    case 'escritor': return 'escritor';
    case 'revisor': return 'revisor';
    case 'analista': return 'analista';
    case 'supervisor': return 'supervisor';
    default: return 'escritor';
  }
}

function mapTipoMedio(donde: string): MedioMetagenesis['tipo'] {
  switch (donde) {
    case 'mac': return 'mac';
    case 'nube': return 'nube';
    default: return 'nube';
  }
}

export default function Metagenesis4D({ className }: Props) {
  const router = useRouter();
  const { posiciones, calcular } = useDisposicion();
  const [estadoMando, setEstadoMando] = useState<EstadoMando | null>(null);
  const [datosSuenos, setDatosSuenos] = useState<DatosSuenos | null>(null);
  const [dueno, setDueno] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<HuecoMetagenesis[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarEstado = useCallback(async () => {
    try {
      setCargando(true);
      setError(null);
      const [estadoRes, suenosRes] = await Promise.all([
        fetch('/api/mando/estado?completo=1', { cache: 'no-store' }),
        fetch('/api/mando/suenos', { cache: 'no-store' }),
      ]);

      if (!estadoRes.ok) {
        if (estadoRes.status === 404) {
          setError('Genesis solo está disponible en local (localhost:9002).');
        } else {
          setError(`Error ${estadoRes.status} al leer el estado de Genesis.`);
        }
        setEstadoMando(null);
        return;
      }

      const estado = (await estadoRes.json()) as EstadoMando;
      setEstadoMando(estado);

      const { data: { user } } = await createClient().auth.getUser();
      setDueno(user?.id ?? '');

      if (suenosRes.ok) {
        const suenosData = (await suenosRes.json()) as { datos?: DatosSuenos };
        setDatosSuenos(suenosData.datos ?? null);
      }
    } catch {
      setError('No se pudo conectar con Genesis. ¿Está la Mac encendida?');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargarEstado();
    const interval = window.setInterval(() => void cargarEstado(), 30_000);
    return () => window.clearInterval(interval);
  }, [cargarEstado]);

  const ahora = useMemo(() => Date.now(), [estadoMando, datosSuenos]);

  const tareaEstadoMap = useMemo(() => {
    const map = new Map<string, TareaMetagenesis['estado']>();
    if (!estadoMando) return map;

    const commits = estadoMando.repo?.log ?? [];
    const mencionaTarea = (commit: string, tareaId: string) => commit.toLowerCase().includes(tareaId.toLowerCase());

    for (const tarea of estadoMando.tareas) {
      const latido = estadoMando.latidos.find((l) => l.tarea === tarea.id);
      const enFila = estadoMando.fila.find((f) => f.id === tarea.id);
      const tieneCommit = commits.some((c) => mencionaTarea(c, tarea.id));

      let estado: TareaMetagenesis['estado'] = 'cola';
      if (tieneCommit) estado = 'integrada';
      else if (latido) estado = 'en_curso';
      else if (enFila) {
        switch (enFila.estado) {
          case 'en_curso': estado = 'en_curso'; break;
          case 'bloqueada': estado = 'bloqueada'; break;
          case 'pendiente': estado = 'cola'; break;
          default: estado = 'cola';
        }
      }
      map.set(tarea.id, estado);
    }
    return map;
  }, [estadoMando]);

  const entrada: EntradaPlantillaMetagenesis = useMemo(() => {
    if (!estadoMando) return { ahora, olas: [], tareas: [], agentes: [], medios: [], suenos: [], publicaciones: [], dueno, alcance: 'privado' };

    const olas: OlaMetagenesis[] = estadoMando.olas.map((o) => ({
      id: o.id,
      titulo: o.titulo,
      estado: mapEstadoOla(o),
      numero: parseInt(o.id.replace(/\D/g, '')) || 0,
      tareas: estadoMando.tareas.filter((t) => t.ola === o.id).map((t) => t.id),
      ahora,
    }));

    const tareas: TareaMetagenesis[] = estadoMando.tareas.map((t) => {
      const latido = estadoMando.latidos.find((l) => l.tarea === t.id);
      return {
        id: t.id,
        titulo: t.titulo,
        estado: tareaEstadoMap.get(t.id) ?? 'sin_dato',
        olaId: t.ola ?? '',
        agenteId: latido?.modelo,
        medioId: latido?.donde,
        dependeDe: t.dependencias ?? [],
        ahora,
      };
    });

    const agentes: AgenteMetagenesis[] = estadoMando.latidos.map((l, i) => ({
      id: `agente-${i}`,
      nombre: l.modelo.split('/').pop() ?? l.modelo,
      tipo: mapTipoAgente(l.proveedor ?? 'escritor'),
      modelo: l.modelo,
      medioId: l.donde,
      tareaActualId: l.tarea,
      tiempoActivoMs: l.minutos * 60_000,
      ahora,
    }));

    const capacidadGlobal = estadoMando.agentes?.capacidad ?? 1;
    const medios: MedioMetagenesis[] = estadoMando.enjambres.map((e) => ({
      id: e.donde,
      nombre: e.donde === 'mac' ? 'Mac Pro' : e.donde,
      tipo: mapTipoMedio(e.donde),
      capacidad: capacidadGlobal,
      agentesActivos: e.agentesActivos,
      ramDisponibleMb: e.memoriaMb ?? 0,
      ahora,
    }));

    const sesion = datosSuenos?.sesion;
    const suenos: SuenoMetagenesis[] = sesion?.filas.map((f) => ({
      id: f.id,
      titulo: `${f.area} × ${f.lente}`,
      descripcion: f.nota || 'Sin nota',
      area: f.area,
      propuestas: f.hallazgos,
      aceptadas: f.estado === 'verificado' ? 1 : 0,
      rechazadas: f.estado === 'rechazado' ? 1 : 0,
      yaExisten: 0,
      encargadas: 0,
      integradas: f.estado === 'ajustado' ? 1 : 0,
      ahora,
    })) ?? [];

    const publicaciones: PublicacionMetagenesis[] = estadoMando.informes.map((inf) => ({
      id: inf.nombre,
      titulo: inf.titulo,
      tipo: 'informe' as const,
      estado: 'publicado' as const,
      fuenteIds: [],
      alcance: 'publico' as const,
      ahora,
    }));

    return { ahora, olas, tareas, agentes, medios, suenos, publicaciones, dueno, alcance: 'privado' };
  }, [estadoMando, datosSuenos, dueno, ahora, tareaEstadoMap]);

  const { grafo, siguientePaso, huecos: huecosCalculados, padres } = useMemo(
    () => construirGrafoMetagenesis(entrada),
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
  const tareaRecomendada = siguientePaso ? grafo.nodos.get(`mg:tarea:${siguientePaso}`) : null;

  if (cargando) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Conectando con Genesis…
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
            onClick={() => void cargarEstado()}
            className="cursor-pointer rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            <RefreshCw className="h-4 w-4 inline-block mr-1" />
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  if (!estadoMando) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <AlertTriangle className="h-8 w-8" />
          <p className="text-center">No hay datos de MetaGenesis disponibles.</p>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          MetaGenesis: núcleo con olas en órbita, tareas como planetas, agentes como cometas, medios como estrellas, sueños como nebulosas.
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
        {tareaRecomendada && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-sm text-sky-200">
            <Zap className="h-4 w-4" />
            <span>Siguiente: <strong>{tareaRecomendada.titulo}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda del núcleo">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Layers className="h-3 w-3" /> Capas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <GitBranch className="h-3 w-3" /> Olas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Users className="h-3 w-3" /> Tareas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Zap className="h-3 w-3" /> Agentes
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Cpu className="h-3 w-3" /> Medios
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Moon className="h-3 w-3" /> Sueños
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <FileText className="h-3 w-3" /> Publicaciones
        </span>
        {estadoMando.olas.map((o) => (
          <button
            key={o.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`mg:ola:${o.id}`)}
            className={cn('cursor-pointer rounded-full border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent', seleccionado === `mg:ola:${o.id}` && 'bg-accent text-foreground')}
          >
            Ola {o.id}
          </button>
        ))}
      </div>
    </div>
  );
}