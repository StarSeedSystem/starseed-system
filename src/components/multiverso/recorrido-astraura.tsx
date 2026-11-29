'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, Play, Pause, SkipBack, SkipForward, X, Sparkles, Brain, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  generarRecorridoBase,
  enriquecerRecorridoConIA,
  type RecorridoCompleto,
  type PasoRecorrido,
  type ContextoRecorrido,
  type GeneradorTextoIA,
} from './recorrido-astraura.pure';
import type { Grafo4D } from '@/lib/ramas4d/modelo';

const EscenaRamas = dynamic(() => import('@/components/ramas4d/escena-ramas'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la escena…
    </div>
  ),
});

interface RecorridoAstrauraProps {
  grafo: Grafo4D;
  perspectiva?: 'yo' | 'grupo' | 'comunidad' | 'neurona' | 'universo';
  nodoCentral?: string;
  idioma?: 'es' | 'en';
  onCambiarNodo?: (nodoId: string | null) => void;
  onCambiarCamara?: (posicion: [number, number, number] | null) => void;
  className?: string;
}

function usarGeneradorIA(): GeneradorTextoIA | null {
  const [generador, setGenerador] = useState<GeneradorTextoIA | null>(null);

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const { astrauraChat } = await import('@/ai/astraura/router');
        if (!activo) return;
        setGenerador(async (prompt: string, _contexto) => {
          try {
            const res = await astrauraChat({
              messages: [{ role: 'user', content: prompt }],
              temperature: 0.7,
              maxTokens: 200,
              taskHint: 'creative',
            });
            return res.content ?? null;
          } catch {
            return null;
          }
        });
      } catch {
        setGenerador(null);
      }
    })();
    return () => {
      activo = false;
    };
  }, []);

  return generador;
}

function formatearTiempo(ms: number): string {
  const seg = Math.round(ms / 1000);
  if (seg < 60) return `${seg}s`;
  const min = Math.floor(seg / 60);
  const s = seg % 60;
  return `${min}:${s.toString().padStart(2, '0')}`;
}

export default function RecorridoAstraura({
  grafo,
  perspectiva = 'universo',
  nodoCentral,
  idioma = 'es',
  onCambiarNodo,
  onCambiarCamara,
  className,
}: RecorridoAstrauraProps) {
  const generadorIA = usarGeneradorIA();
  const [recorrido, setRecorrido] = useState<RecorridoCompleto | null>(null);
  const [pasoActual, setPasoActual] = useState(0);
  const [reproduciendo, setReproduciendo] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [enriqueciendo, setEnriqueciendo] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const contexto: ContextoRecorrido = useMemo(
    () => ({ grafo, perspectiva, nodoCentral, idioma }),
    [grafo, perspectiva, nodoCentral, idioma],
  );

  useEffect(() => {
    const base = generarRecorridoBase(contexto);
    setRecorrido(base);
    setCargando(false);
    setPasoActual(0);
    setReproduciendo(false);
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  }, [contexto]);

  const enriquecerConIA = useCallback(async () => {
    if (!recorrido || !generadorIA || enriqueciendo) return;
    setEnriqueciendo(true);
    try {
      const enriquecido = await enriquecerRecorridoConIA(recorrido, generadorIA, contexto);
      setRecorrido(enriquecido);
    } finally {
      setEnriqueciendo(false);
    }
  }, [recorrido, generadorIA, contexto, enriqueciendo]);

  useEffect(() => {
    if (generadorIA && recorrido && !recorrido.pasos.some((p) => p.textoGenerado)) {
      void enriquecerConIA();
    }
  }, [generadorIA, recorrido, enriquecerConIA]);

  const paso = recorrido?.pasos[pasoActual];

  useEffect(() => {
    if (!reproduciendo || !recorrido || pasoActual >= recorrido.pasos.length) {
      if (pasoActual >= (recorrido?.pasos.length ?? 0)) {
        setReproduciendo(false);
        setPasoActual(0);
      }
      return;
    }

    const duracion = paso?.duracionMs ?? 3000;
    timeoutRef.current = setTimeout(() => {
      setPasoActual((prev) => prev + 1);
    }, duracion);

    if (paso?.nodoObjetivo) {
      onCambiarNodo?.(paso.nodoObjetivo);
      const pos = paso.posicionObjetivo ?? [10, 3, 5];
      onCambiarCamara?.(pos);
    }

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
    };
  }, [reproduciendo, pasoActual, recorrido, onCambiarNodo, onCambiarCamara, paso]);

  const alternarReproduccion = useCallback(() => {
    if (!recorrido) return;
    setReproduciendo((prev) => !prev);
  }, [recorrido]);

  const pasoAnterior = useCallback(() => {
    setPasoActual((prev) => Math.max(0, prev - 1));
    setReproduciendo(false);
  }, []);

  const pasoSiguiente = useCallback(() => {
    if (!recorrido) return;
    setPasoActual((prev) => Math.min(recorrido.pasos.length - 1, prev + 1));
  }, [recorrido]);

  const irAPaso = useCallback((indice: number) => {
    if (!recorrido) return;
    setPasoActual(Math.max(0, Math.min(recorrido.pasos.length - 1, indice)));
  }, [recorrido]);

  const reiniciar = useCallback(() => {
    setPasoActual(0);
    setReproduciendo(false);
    onCambiarNodo?.(null);
    onCambiarCamara?.(null);
  }, [onCambiarNodo, onCambiarCamara]);

  if (cargando || !recorrido) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3', className)}>
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>{idioma === 'es' ? 'Preparando el recorrido…' : 'Preparing tour…'}</span>
        </div>
      </div>
    );
  }

  if (recorrido.pasos.length === 0) {
    return (
      <div className={cn('flex h-full w-full flex-col gap-3 items-center justify-center', className)}>
        <Sparkles className="h-12 w-12 text-muted-foreground" />
        <p className="text-center text-muted-foreground">
          {idioma === 'es' ? 'No hay contenido para recorrer en esta perspectiva.' : 'No content to tour in this perspective.'}
        </p>
      </div>
    );
  }

  const progreso = recorrido.pasos.length > 0 ? ((pasoActual + 1) / recorrido.pasos.length) * 100 : 0;
  const tiempoRestante = recorrido.pasos.slice(pasoActual).reduce((sum, p) => sum + p.duracionMs, 0);

  return (
    <div className={cn('flex h-full w-full flex-col gap-3', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-1.5">
            <Brain className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium text-primary">
              {idioma === 'es' ? 'Recorrido guiado' : 'Guided tour'}
            </span>
          </div>
          <h2 className="text-lg font-semibold text-foreground">{recorrido.titulo}</h2>
          {enriqueciendo && (
            <span className="flex items-center gap-1 text-xs text-primary">
              <Zap className="h-3 w-3 animate-pulse" />
              {idioma === 'es' ? 'Generando textos con IA…' : 'Generating AI texts…'}
            </span>
          )}
          {generadorIA && !enriqueciendo && recorrido.pasos.some((p) => p.textoGenerado) && (
            <span className="flex items-center gap-1 text-xs text-emerald-500">
              <Sparkles className="h-3 w-3" />
              {idioma === 'es' ? 'Textos enriquecidos con IA' : 'AI-enriched texts'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{formatearTiempo(tiempoRestante)}</span>
          <span>·</span>
          <span>{pasoActual + 1} / {recorrido.pasos.length}</span>
        </div>
      </div>

      <div className="relative flex-1 min-h-[20rem] rounded-xl border border-border bg-background/40 overflow-hidden">
        <EscenaRamas
          grafo={grafo}
          posiciones={null}
          seleccionado={paso?.nodoObjetivo ?? null}
          onSeleccionar={onCambiarNodo ?? (() => {})}
          capasVisibles={[]}
        />
        {paso && (
          <div className="absolute bottom-4 left-4 right-4 pointer-events-none">
            <div className="max-w-2xl mx-auto pointer-events-auto">
              <div className="rounded-xl border border-border/50 bg-background/95 backdrop-blur-sm px-4 py-3 shadow-lg">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-primary uppercase tracking-wide">{paso.tipo}</span>
                  <span className="text-xs text-muted-foreground">{paso.titulo}</span>
                </div>
                <p className="text-sm text-foreground leading-relaxed">{paso.texto}</p>
                {paso.textoGenerado && (
                  <span className="inline-flex items-center gap-1 mt-1.5 text-xs text-emerald-500">
                    <Sparkles className="h-3 w-3" />
                    {idioma === 'es' ? 'Generado por Astraura' : 'Generated by Astraura'}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
        <div className="absolute top-4 right-4 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border/50 bg-background/95 backdrop-blur-sm px-3 py-1.5 shadow-lg">
            <div className="w-32 h-1.5 rounded-full bg-border overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300 ease-out"
                style={{ width: `${progreso}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={reiniciar}
            disabled={pasoActual === 0 && !reproduciendo}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed',
            )}
            aria-label={idioma === 'es' ? 'Reiniciar recorrido' : 'Restart tour'}
          >
            <SkipBack className="h-4 w-4" />
            <span className="hidden sm:inline">{idioma === 'es' ? 'Reiniciar' : 'Restart'}</span>
          </button>
          <button
            type="button"
            onClick={pasoAnterior}
            disabled={pasoActual === 0}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed',
            )}
            aria-label={idioma === 'es' ? 'Paso anterior' : 'Previous step'}
          >
            <SkipBack className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={alternarReproduccion}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border border-primary bg-primary px-3 py-1.5 text-sm text-primary-foreground transition-colors hover:bg-primary/90',
            )}
            aria-label={reproduciendo ? (idioma === 'es' ? 'Pausar' : 'Pause') : (idioma === 'es' ? 'Reproducir' : 'Play')}
          >
            {reproduciendo ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span className="hidden sm:inline">{reproduciendo ? (idioma === 'es' ? 'Pausar' : 'Pause') : (idioma === 'es' ? 'Reproducir' : 'Play')}</span>
          </button>
          <button
            type="button"
            onClick={pasoSiguiente}
            disabled={pasoActual >= recorrido.pasos.length - 1}
            className={cn(
              'flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed',
            )}
            aria-label={idioma === 'es' ? 'Siguiente paso' : 'Next step'}
          >
            <SkipForward className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1" role="tablist" aria-label={idioma === 'es' ? 'Pasos del recorrido' : 'Tour steps'}>
          {recorrido.pasos.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={i === pasoActual}
              aria-label={`${p.titulo} (${i + 1}/${recorrido.pasos.length})`}
              onClick={() => irAPaso(i)}
              className={cn(
                'min-h-8 cursor-pointer rounded-full border px-2.5 py-0.5 text-xs transition-colors duration-200',
                i === pasoActual
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-foreground hover:bg-accent',
              )}
            >
              {i + 1}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            onCambiarNodo?.(null);
            onCambiarCamara?.(null);
          }}
          className={cn(
            'flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent',
          )}
          aria-label={idioma === 'es' ? 'Salir del recorrido' : 'Exit tour'}
        >
          <X className="h-4 w-4" />
          <span className="hidden sm:inline">{idioma === 'es' ? 'Salir' : 'Exit'}</span>
        </button>
      </div>
    </div>
  );
}