'use client';

/**
 * Recorridos guiados de Astraura para el Multiverso 5D (MV1125T).
 * «Explícame esta galaxia» construye un recorrido por los cuerpos más vivos del grafo y
 * vuela la cámara de paso en paso con su texto. El texto lo escribe la IA de Astraura que ya
 * existe en el OS; si no hay IA disponible, el recorrido sigue sin texto generado (nunca se
 * queda en un bucle ni deja al usuario sin recorrido). Solo lee el grafo ya podado por
 * permisos: no crea registros ni pide contenido privado.
 */

import { useCallback, useState, type ReactElement } from 'react';
import { Compass, Loader2, SkipBack, SkipForward, Sparkles, X } from 'lucide-react';
import { trozoDeLineaSSE } from '@/lib/astraura/conversacion-rapida';
import type { Grafo4D, Nodo } from '@/lib/ramas4d/modelo';
import { cn } from '@/lib/utils';

export interface PasoRecorrido {
  id: string;
  titulo: string;
  tipo: string;
  formato: string;
  ref: string;
  alcance: Nodo['alcance'];
  /** Índice del nodo en el orden del grafo, para ordenar el vuelo de cámara. */
  orden: number;
  /** Texto de respaldo sin IA (también sirve de contexto para el modelo). */
  textoBase: string;
  /** Texto que se muestra: el que explica Astraura o el de respaldo si no hay IA. */
  texto: string;
}

export type EstadoRecorrido = 'inactivo' | 'generando' | 'listo' | 'sin-ia' | 'vacio';

export const MAX_PASOS_RECORRIDO = 7;
export const PLAZO_IA_MS = 20_000;

export function textoRespaldo(nodo: Pick<Nodo, 'titulo' | 'tipo' | 'formato' | 'alcance'>): string {
  return `«${nodo.titulo}». ${nodo.tipo} en formato ${nodo.formato}, alcance ${nodo.alcance}.`;
}

/**
 * Recorre los cuerpos más vivos del grafo (peso y actividad) en un orden estable y los
 * convierte en pasos del recorrido. No inventa contenido: solo título, tipo, formato y
 * alcance de lo que ya es visible.
 */
export function construirPasosRecorrido(grafo: Grafo4D, max = MAX_PASOS_RECORRIDO): PasoRecorrido[] {
  const nodos: { nodo: Nodo; orden: number }[] = [];
  let orden = 0;
  for (const nodo of grafo.nodos.values()) nodos.push({ nodo, orden: orden++ });
  if (nodos.length === 0) return [];
  nodos.sort(
    (a, b) => b.nodo.peso - a.nodo.peso || b.nodo.t_actividad - a.nodo.t_actividad || a.orden - b.orden
  );
  return nodos.slice(0, Math.max(1, max)).map(({ nodo, orden: indice }) => {
    const textoBase = textoRespaldo(nodo);
    return {
      id: nodo.id,
      titulo: nodo.titulo,
      tipo: nodo.tipo,
      formato: nodo.formato,
      ref: nodo.ref,
      alcance: nodo.alcance,
      orden: indice,
      textoBase,
      texto: textoBase,
    };
  });
}

/** Petición a Astraura: una línea por cuerpo, en orden, sin numerar ni markdown. */
export function construirPromptRecorrido(pasos: readonly PasoRecorrido[]): string {
  const lista = pasos
    .map((p, i) => `${i + 1}. «${p.titulo}» (${p.tipo}, formato ${p.formato}, alcance ${p.alcance})`)
    .join('\n');
  return [
    'Eres Astraura, la inteligencia de StarSeed OS, guiando a una persona por su Multiverso 5D.',
    `Explícale esta galaxia en un recorrido de ${pasos.length} pasos, en español natural y cercano.`,
    'Devuelve exactamente una línea por paso, en el mismo orden, sin numerar, sin viñetas, sin markdown y sin enlaces.',
    'Cada línea, de una o dos frases, dice qué es ese cuerpo y por qué importa dentro de su galaxia.',
    'Cuerpos del recorrido:',
    lista,
  ].join('\n');
}

/** Quita viñetas y numeración de una línea del modelo sin tocar números del texto. */
function limpiarLinea(linea: string): string {
  return linea
    .replace(/^[\s>*•\-–—]+/, '')
    .replace(/^\d+[.)]\s*/, '')
    .trim();
}

/**
 * Reparte la explicación de Astraura entre los pasos. Si falta texto (sin IA, respuesta
 * vacía o corta) cada paso conserva su texto de respaldo: el recorrido nunca se queda mudo.
 */
export function repartirExplicacion(texto: string | null, pasos: readonly PasoRecorrido[]): PasoRecorrido[] {
  if (!texto || !texto.trim()) return pasos.map((p) => ({ ...p, texto: p.textoBase }));
  const lineas = texto
    .split(/\r?\n/)
    .map(limpiarLinea)
    .filter((linea) => linea.length > 0);
  return pasos.map((p, i) => ({ ...p, texto: lineas[i] || p.textoBase }));
}

export interface RecorridoAstrauraProps {
  grafo: Grafo4D;
  /** Avisa al visor del nodo enfocado para que la cámara vuele hasta él. */
  onPaso?: (id: string | null) => void;
  /** Generador inyectable (pruebas y vistas previas): sin red. */
  pedirExplicacion?: (prompt: string) => Promise<string | null>;
  /** Desactiva la IA a propósito: recorrido sin texto generado. */
  sinIA?: boolean;
  className?: string;
}

/** Un turno con la IA de Astraura que ya existe en el OS, por su puente SSE. Sin IA, `null`. */
async function explicarConAstraura(prompt: string): Promise<string | null> {
  try {
    const r = await fetch('/api/starseed/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages: [{ role: 'user', content: prompt }],
        persona_id: 'astraura_prime',
        stream: true,
      }),
      signal: AbortSignal.timeout(PLAZO_IA_MS),
    });
    if (!r.ok || !r.body) return null;
    const lector = r.body.getReader();
    const dec = new TextDecoder();
    let resto = '';
    let fuera = '';
    for (;;) {
      const { value, done } = await lector.read();
      if (done) break;
      resto += dec.decode(value, { stream: true });
      const lineas = resto.split('\n');
      resto = lineas.pop() ?? '';
      for (const linea of lineas) {
        const trozo = trozoDeLineaSSE(linea);
        if (trozo === '[FIN]') return fuera.trim() || null;
        if (trozo) fuera += trozo;
      }
    }
    return fuera.trim() || null;
  } catch {
    return null;
  }
}

export default function RecorridoAstraura({
  grafo,
  onPaso,
  pedirExplicacion,
  sinIA = false,
  className,
}: RecorridoAstrauraProps): ReactElement {
  const [estado, setEstado] = useState<EstadoRecorrido>('inactivo');
  const [pasos, setPasos] = useState<PasoRecorrido[]>([]);
  const [indice, setIndice] = useState(0);
  const total = pasos.length;
  const activo = estado !== 'inactivo';
  const actual = pasos[indice] ?? null;

  const iniciar = useCallback(async () => {
    const base = construirPasosRecorrido(grafo);
    if (base.length === 0) {
      setPasos([]);
      setIndice(0);
      setEstado('vacio');
      onPaso?.(null);
      return;
    }
    setPasos(base);
    setIndice(0);
    setEstado(sinIA ? 'sin-ia' : 'generando');
    onPaso?.(base[0].id);
    if (sinIA) return;
    try {
      const respuesta = await (pedirExplicacion ?? explicarConAstraura)(construirPromptRecorrido(base));
      const hayTexto = Boolean(respuesta && respuesta.trim());
      setPasos(repartirExplicacion(respuesta, base));
      setEstado(hayTexto ? 'listo' : 'sin-ia');
    } catch {
      setEstado('sin-ia');
    }
  }, [grafo, onPaso, pedirExplicacion, sinIA]);

  const ir = useCallback(
    (destino: number) => {
      if (pasos.length === 0) return;
      const siguiente = Math.min(Math.max(0, destino), pasos.length - 1);
      setIndice(siguiente);
      onPaso?.(pasos[siguiente].id);
    },
    [pasos, onPaso]
  );

  const cerrar = useCallback(() => {
    setEstado('inactivo');
    setPasos([]);
    setIndice(0);
    onPaso?.(null);
  }, [onPaso]);

  return (
    <section
      className={cn('rounded-lg border border-border bg-card px-3 py-2', className)}
      aria-label="Recorrido guiado de Astraura"
    >
      <header className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Compass className="h-4 w-4 text-primary" /> Recorridos de Astraura
        </h2>
        {activo && (
          <button
            type="button"
            onClick={cerrar}
            aria-label="Salir del recorrido"
            className="flex min-h-8 min-w-8 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </header>

      {!activo && (
        <button
          type="button"
          onClick={() => void iniciar()}
          className="mt-2 flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
        >
          <Sparkles className="h-4 w-4" /> Explícame esta galaxia
        </button>
      )}

      {activo && estado === 'vacio' && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted-foreground" role="status">
            No hay cuerpos que recorrer con esta vista y estos filtros.
          </p>
          <button
            type="button"
            onClick={cerrar}
            className="min-h-8 cursor-pointer rounded-lg border border-border px-2.5 text-xs text-foreground transition-colors hover:bg-accent"
          >
            Volver
          </button>
        </div>
      )}

      {activo && actual && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            Paso {indice + 1} de {total}
          </p>
          <p className="text-sm font-medium text-foreground">{actual.titulo}</p>
          <p className="text-xs leading-relaxed text-muted-foreground" aria-live="polite">
            {actual.texto}
          </p>
          {estado === 'generando' && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Astraura está escribiendo el recorrido…
            </p>
          )}
          {estado === 'sin-ia' && (
            <p className="text-xs text-muted-foreground" role="status">
              Recorrido sin texto generado: Astraura no está disponible ahora.
            </p>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => ir(indice - 1)}
              disabled={indice === 0}
              className="flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 text-xs text-foreground transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
            >
              <SkipBack className="h-3.5 w-3.5" /> Anterior
            </button>
            {indice < total - 1 ? (
              <button
                type="button"
                onClick={() => ir(indice + 1)}
                className="flex min-h-8 cursor-pointer items-center gap-1 rounded-lg border border-border px-2.5 text-xs text-foreground transition-colors hover:bg-accent"
              >
                Siguiente <SkipForward className="h-3.5 w-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={cerrar}
                className="min-h-8 cursor-pointer rounded-lg border border-primary px-2.5 text-xs text-foreground transition-colors hover:bg-accent"
              >
                Terminar
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
