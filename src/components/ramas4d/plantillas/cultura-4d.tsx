'use client';

import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { useDisposicion } from '@/lib/ramas4d/use-disposicion';
import {
  construirGrafoCultura,
  ETIQUETA_TIPO_CULTURAL,
  type EntradaPlantillaCultura,
  type TipoElementoCultural,
} from '@/lib/ramas4d/plantillas/cultura';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo la constelación cultural…
    </div>
  ),
});

interface Props {
  entrada: EntradaPlantillaCultura;
  className?: string;
}

export default function Cultura4D({ entrada, className }: Props) {
  const { posiciones, calcular } = useDisposicion();
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const { grafo, huecos, padres, omitidos } = useMemo(() => construirGrafoCultura(entrada), [entrada]);
  const ids = useMemo(() => [...grafo.nodos.keys()], [grafo]);
  const padresIndices = useMemo(() => {
    const indice = new Map(ids.map((id, i) => [id, i]));
    return ids.map((id) => {
      const padre = padres.get(id);
      return padre != null && indice.has(padre) ? (indice.get(padre) as number) : -1;
    });
  }, [ids, padres]);

  useEffect(() => {
    void calcular({ modo: 'radial', padres: padresIndices, opciones: { radioAnillo: 3.8, alturaAnillo: 1.4 } });
  }, [grafo, calcular, padresIndices]);

  const nodo = seleccionado ? grafo.nodos.get(seleccionado) : null;
  return (
    <div className={`flex h-full w-full flex-col gap-3 ${className ?? ''}`}>
      <p className="text-sm text-muted-foreground">
        Obras, autores y corrientes con sus influencias, por lugar y época.
        {grafo.nodos.size === 0 ? ' Aún no hay nada que mostrar.' : ` ${grafo.nodos.size} elementos.`}
        {huecos.length > 0 && ` ${huecos.length} huecos por completar.`}
        {omitidos > 0 && ` ${omitidos} privados no se muestran.`}
      </p>
      <div className="relative min-h-[30rem] flex-1">
        <EscenaRamas
          grafo={grafo}
          posiciones={posiciones}
          seleccionado={seleccionado}
          onSeleccionar={setSeleccionado}
          capasVisibles={[]}
        />
      </div>
      {nodo && (
        <div className="rounded-lg border border-border bg-card/60 p-3 text-sm">
          <span className="font-medium">{nodo.titulo}</span>{' '}
          <span className="text-muted-foreground">
            ({ETIQUETA_TIPO_CULTURAL[nodo.categoria?.replace('cultura-', '') as TipoElementoCultural] ?? nodo.tipo})
          </span>{' '}
          <a href={nodo.ref} className="cursor-pointer text-primary underline-offset-2 hover:underline">
            Abrir
          </a>
        </div>
      )}
    </div>
  );
}
