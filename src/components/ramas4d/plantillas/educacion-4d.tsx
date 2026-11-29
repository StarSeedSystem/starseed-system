'use client';

import { useMemo } from 'react';
import dynamic from 'next/dynamic';
import { Loader2 } from 'lucide-react';
import { crearGrafo } from '@/lib/ramas4d/modelo';
import { construirGrafoEducacion } from '@/lib/ramas4d/plantillas/educacion';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground"><Loader2 className="h-5 w-5 animate-spin" /> Cargando…</div>,
});

export default function Educacion4D() {
  const grafo = useMemo(() => construirGrafoEducacion({ temas: [] }).grafo, []);
  return (
    <div className="flex h-full w-full flex-col gap-3">
      <p className="text-sm text-muted-foreground">Rutas de aprendizaje: prerrequisitos y progreso en 4D.</p>
      <div className="min-h-[30rem] flex-1"><EscenaRamas grafo={grafo} posiciones={null} seleccionado={null} onSeleccionar={() => {}} capasVisibles={[]} /></div>
    </div>
  );
}
