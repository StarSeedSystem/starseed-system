'use client';

import { useMemo, useState } from 'react';
import { Check, X, Lightbulb, FolderOpen, Tag, Link2, Copy, Eye, EyeOff } from 'lucide-react';
import type { Grafo4D } from '@/lib/ramas4d/modelo';
import {
  AcomodoSugerencia,
  type SugerenciaAcomodo,
  type ContextoAcomodo,
} from '@/lib/ramas4d/acomodo-inteligente';

const ICONOS: Record<SugerenciaAcomodo['tipo'], React.ComponentType<{ className?: string }>> = {
  agrupacion: FolderOpen,
  etiqueta: Tag,
  enlace: Link2,
  duplicado: Copy,
};

const COLORES: Record<SugerenciaAcomodo['tipo'], string> = {
  agrupacion: 'border-blue-500/50 bg-blue-500/10 text-blue-300',
  etiqueta: 'border-green-500/50 bg-green-500/10 text-green-300',
  enlace: 'border-purple-500/50 bg-purple-500/10 text-purple-300',
  duplicado: 'border-amber-500/50 bg-amber-500/10 text-amber-300',
};

const ROTULOS: Record<SugerenciaAcomodo['tipo'], string> = {
  agrupacion: 'Agrupación',
  etiqueta: 'Etiqueta',
  enlace: 'Enlace',
  duplicado: 'Duplicado',
};

export interface SugerenciasAcomodoProps {
  grafo: Grafo4D;
  dueno?: string;
  soloPropio?: boolean;
  aceptarSolo?: boolean;
  onAceptar?: (sugerencia: SugerenciaAcomodo) => void;
  onDescartar?: (sugerencia: SugerenciaAcomodo) => void;
  onToggleAceptarSolo?: (valor: boolean) => void;
}

export function SugerenciasAcomodo({
  grafo,
  dueno = 'yo',
  soloPropio = false,
  aceptarSolo = false,
  onAceptar,
  onDescartar,
  onToggleAceptarSolo,
}: SugerenciasAcomodoProps) {
  const [descartadas, setDescartadas] = useState<Set<string>>(new Set());
  const [filtrarTipo, setFiltrarTipo] = useState<SugerenciaAcomodo['tipo'] | 'todas'>('todas');

  const contexto = useMemo<ContextoAcomodo>(
    () => ({ dueno, soloPropio, aceptarSolo }),
    [dueno, soloPropio, aceptarSolo]
  );

  const sugerencias = useMemo(() => {
    const todas = AcomodoSugerencia(grafo, contexto);
    return todas.filter((s) => !descartadas.has(s.id) && (filtrarTipo === 'todas' || s.tipo === filtrarTipo));
  }, [grafo, contexto, descartadas, filtrarTipo]);

  const tiposConteo = useMemo(() => {
    const conteo: Record<string, number> = {
      todas: sugerencias.length,
      agrupacion: 0,
      etiqueta: 0,
      enlace: 0,
      duplicado: 0,
    };
    for (const s of sugerencias) conteo[s.tipo]++;
    return conteo;
  }, [sugerencias]);

  const manejarAceptar = (sugerencia: SugerenciaAcomodo) => {
    onAceptar?.(sugerencia);
    setDescartadas((prev) => new Set(prev).add(sugerencia.id));
  };

  const manejarDescartar = (sugerencia: SugerenciaAcomodo) => {
    onDescartar?.(sugerencia);
    setDescartadas((prev) => new Set(prev).add(sugerencia.id));
  };

  if (sugerencias.length === 0) {
    return (
      <section aria-label="Sugerencias de acomodo" className="rounded-2xl border border-border bg-card/80 p-4 text-card-foreground backdrop-blur">
        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Lightbulb className="h-4 w-4 opacity-50" aria-hidden="true" />
          <span>No hay sugerencias de acomodo en este momento</span>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Sugerencias de acomodo inteligente" className="rounded-2xl border border-border bg-card/80 p-4 text-card-foreground backdrop-blur">
      <header className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold">Sugerencias de Astraura</h2>
          <span className="text-xs text-muted-foreground">({sugerencias.length})</span>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 cursor-pointer text-xs text-muted-foreground">
            <input
              type="checkbox"
              checked={aceptarSolo}
              onChange={(e) => onToggleAceptarSolo?.(e.target.checked)}
              className="rounded border-border text-primary focus-visible:ring-primary"
              aria-label="Aceptar solo sugerencias propias"
            />
            <span>Aceptar solo</span>
          </label>
        </div>
      </header>

      <div className="flex flex-wrap gap-1.5 mb-3" role="group" aria-label="Filtrar por tipo">
        {(['todas', 'agrupacion', 'etiqueta', 'enlace', 'duplicado'] as const).map((tipo) => (
          <button
            key={tipo}
            type="button"
            onClick={() => setFiltrarTipo(tipo)}
            aria-pressed={filtrarTipo === tipo}
            className={`cursor-pointer rounded-full border px-2 py-1 text-xs transition-colors ${
              filtrarTipo === tipo
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border text-foreground hover:bg-muted'
            }`}
          >
            {tipo === 'todas' ? 'Todas' : ROTULOS[tipo]} <span className="opacity-70">· {tiposConteo[tipo]}</span>
          </button>
        ))}
      </div>

      <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
        {sugerencias.map((sugerencia) => {
          const Icono = ICONOS[sugerencia.tipo];
          const clasesColor = COLORES[sugerencia.tipo];
          return (
            <article
              key={sugerencia.id}
              className={`flex items-start gap-3 rounded-xl border p-3 transition-colors ${clasesColor}`}
            >
              <Icono className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium uppercase tracking-wide">{ROTULOS[sugerencia.tipo]}</span>
                  <span className="text-xs opacity-70">{Math.round(sugerencia.confianza * 100)}%</span>
                </div>
                <p className="mt-1 text-sm">{sugerencia.detalle}</p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => manejarAceptar(sugerencia)}
                  className="cursor-pointer rounded-full border border-primary px-2 py-1 text-xs text-primary transition-colors hover:bg-primary/10"
                  aria-label={`Aceptar sugerencia: ${sugerencia.detalle}`}
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => manejarDescartar(sugerencia)}
                  className="cursor-pointer rounded-full border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted"
                  aria-label={`Descartar sugerencia: ${sugerencia.detalle}`}
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {descartadas.size > 0 && (
        <button
          type="button"
          onClick={() => setDescartadas(new Set())}
          className="mt-3 w-full cursor-pointer rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted"
        >
          <EyeOff className="h-3.5 w-3.5 inline mr-1" aria-hidden="true" />
          Mostrar {descartadas.size} descartada{descartadas.size > 1 ? 's' : ''}
        </button>
      )}
    </section>
  );
}

export default SugerenciasAcomodo;