'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowUpRight, Loader2, Layers, GitBranch, Users, AlertTriangle } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { cn } from '@/lib/utils';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  construirGrafoCreacion,
  huecosProyecto,
  siguienteVersionRecomendada,
  padresCreacion,
  type EntradaPlantillaCreacion,
  type ProyectoCreacion,
  type CapaProyecto,
  type RecursoCreacion,
  type VersionProyecto,
  type ColaboradorProyecto,
  type HuecoProyecto,
} from '@/lib/ramas4d/plantillas/creacion';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo la nebulosa de creación…
    </div>
  ),
});

interface Props {
  proyectoId?: string | null;
  className?: string;
}

function capaDe(capa: CapaProyecto, proyectoId: string): string {
  return `capa:${proyectoId}:${capa.id}`;
}

function recursoDe(recurso: RecursoCreacion, proyectoId: string): string {
  return `rec:${proyectoId}:${recurso.id}`;
}

function versionDe(version: VersionProyecto, proyectoId: string): string {
  return `ver:${proyectoId}:${version.id}`;
}

function colaboradorDe(colaborador: ColaboradorProyecto, proyectoId: string): string {
  return `col:${proyectoId}:${colaborador.id}`;
}

function entradasDe(proyecto: ProyectoCreacion): ProyectoCreacion {
  return proyecto;
}

export default function Creacion4D({ proyectoId, className }: Props) {
  const router = useRouter();
  const { posiciones, calcular } = useDisposicion();
  const [proyectos, setProyectos] = useState<ProyectoCreacion[]>([]);
  const [dueno, setDueno] = useState('');
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<HuecoProyecto[]>([]);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data } = await createClient().auth.getUser();
      const uid = data.user?.id ?? '';
      setDueno(uid);

      const { data: creaciones } = await createClient()
        .from('creacion_proyectos')
        .select('*, capas(*), recursos(*), versiones(*), colaboradores(*)')
        .eq('owner', uid)
        .order('updated_at', { ascending: false });

      if (!vivo) return;
      const mapeados: ProyectoCreacion[] = (creaciones ?? []).map((p) => ({
        id: p.id,
        titulo: p.titulo,
        dueno: p.owner,
        alcance: p.scope === 'account' ? 'privado' : 'grupo',
        capas: (p.capas ?? []).map((c: { id: string; titulo: string; padre_id?: string }) => ({
          id: c.id,
          titulo: c.titulo,
          padreId: c.padre_id,
        })),
        recursos: (p.recursos ?? []).map((r: { id: string; titulo: string; formato: string; ref: string; capa_id: string; version_id: string }) => ({
          id: r.id,
          titulo: r.titulo,
          formato: r.formato as any,
          ref: r.ref,
          capaId: r.capa_id,
          versionId: r.version_id,
        })),
        versiones: (p.versiones ?? []).map((v: { id: string; titulo: string; padre_id: string | null; ramas: string[]; colaboradores: string[] }) => ({
          id: v.id,
          titulo: v.titulo,
          padreId: v.padre_id,
          ramas: v.ramas ?? [],
          colaboradores: v.colaboradores ?? [],
        })),
        colaboradores: (p.colaboradores ?? []).map((col: { id: string; nombre: string; rol: string; alcance?: string }) => ({
          id: col.id,
          nombre: col.nombre,
          rol: col.rol,
          alcance: (col.alcance as any) ?? 'grupo',
        })),
      }));
      setProyectos(mapeados);
      setHuecos(huecosProyecto(mapeados));
    })();
    return () => { vivo = false; };
  }, [proyectoId]);

  const ahora = useMemo(() => Date.now(), [proyectos]);
  const entrada: EntradaPlantillaCreacion = useMemo(() => ({ ahora, proyectos }), [ahora, proyectos]);
  const { grafo, siguientePaso, padres } = useMemo(() => construirGrafoCreacion(entrada), [entrada]);
  const ids = useMemo(() => [...grafo.nodos.keys()], [grafo]);

  useEffect(() => {
    void calcular({ modo: 'radial', padres: padresCreacion({ grafo, padres } as any, ids), opciones: { radioAnillo: 3.2, alturaAnillo: 1.0 } });
  }, [grafo, ids, calcular, padres]);

  const nodo = seleccionado ? grafo.nodos.get(seleccionado) : null;
  const versionRecomendada = useMemo(() => {
    const todasVersiones = proyectos.flatMap((p) => p.versiones);
    return siguienteVersionRecomendada(todasVersiones);
  }, [proyectos]);

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Cada proyecto es una nebulosa: capas como nubes, recursos como estrellas, versiones como universos paralelos y colaboradores como cometas.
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
              {h.motivo}: {h.proyectoId}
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
        {versionRecomendada && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 px-3 py-2 text-sm text-success-foreground">
            <GitBranch className="h-4 w-4" />
            <span>Siguiente: <strong>{versionRecomendada}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda de la nebulosa">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Layers className="h-3 w-3" /> Capas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <GitBranch className="h-3 w-3" /> Versiones
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Users className="h-3 w-3" /> Colaboradores
        </span>
        {proyectos.map((p) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`crea:${p.id}`)}
            className={cn('cursor-pointer rounded-full border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent', seleccionado === `crea:${p.id}` && 'bg-accent text-foreground')}
          >
            {p.titulo}
          </button>
        ))}
      </div>
    </div>
  );
}