"use client";

// Ventana remota (§9, tarea R): usar la ventana de otra neurona. La imagen es el último fotograma que
// manda el anfitrión (o su pista de vídeo WebRTC cuando la haya); el ratón, el teclado y el tacto se
// mandan por el canal de datos con `crearCliente`. La barra enseña quién presta y el tamaño MEDIDO de lo
// que llega (nunca inventado), avisa si la latencia pasa de 150 ms y ofrece Cortar la sesión.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { AlertTriangle, Keyboard, Loader2, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { crearCliente, type Enviar, type EventoVideo } from "@/lib/apps-remotas/cliente";
import type { FotogramaRemoto } from "@/lib/apps-remotas/sesion-cliente";

/** Aviso visible cuando la latencia medida pasa de este tope (§9: calidad y latencia). */
export const TOPE_LATENCIA_MS = 150;
/** Un dedo que se mueve más que esto no era un toque. */
const TOQUE_PX = 12;

export type HistoriasVentanaRemota = {
  fotograma?: FotogramaRemoto | null;
  pista?: MediaStream | null;
  app: string;
  prestador: string;
  sesionId: string;
  enviar: Enviar;
  alCortar: () => void;
  latenciaMs?: number | null;
  aviso?: string | null;
};

export default function VentanaRemota({
  fotograma = null,
  pista = null,
  app,
  prestador,
  sesionId,
  enviar,
  alCortar,
  latenciaMs = null,
  aviso = null,
}: HistoriasVentanaRemota) {
  const video = useRef<HTMLVideoElement | null>(null);
  const superficie = useRef<HTMLDivElement | null>(null);
  const dedo = useRef<{ x: number; y: number } | null>(null);
  const [medidaVideo, setMedidaVideo] = useState<{ ancho: number; alto: number } | null>(null);
  const [escribiendo, setEscribiendo] = useState(false);
  const cliente = useMemo(() => crearCliente({ enviar, sesionId }), [enviar, sesionId]);
  const medida = pista ? medidaVideo : fotograma;

  useEffect(() => {
    const el = video.current;
    if (el && el.srcObject !== pista) el.srcObject = pista;
  }, [pista]);

  const lanzar = (evento: EventoVideo) => {
    const el = superficie.current;
    if (el && medida) cliente.entrar(evento, el.getBoundingClientRect(), medida);
  };
  const tecla = (key: string) => {
    lanzar({ tipo: "teclado", accion: "pulsar", tecla: key });
  };
  const alPulsar = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    superficie.current?.focus({ preventScroll: true });
    // El tacto se manda al levantar el dedo, y solo si fue un toque: el otro aparato recibe un clic.
    if (e.pointerType === "touch") { dedo.current = { x: e.clientX, y: e.clientY }; return; }
    lanzar({ tipo: "raton", accion: "pulsar", boton: e.button, x: e.clientX, y: e.clientY });
  };
  const alSoltar = (e: ReactPointerEvent<HTMLDivElement>) => {
    const inicio = dedo.current;
    dedo.current = null;
    if (e.pointerType !== "touch" || !inicio) return;
    if (Math.hypot(e.clientX - inicio.x, e.clientY - inicio.y) <= TOQUE_PX) {
      lanzar({ tipo: "raton", accion: "pulsar", boton: 0, x: e.clientX, y: e.clientY });
    }
  };
  const alTeclear = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    // Los atajos (Ctrl, Cmd, Alt) son de este aparato: el otro solo admite texto y unas pocas teclas.
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    tecla(e.key);
  };

  return (
    <div className="absolute inset-0 flex flex-col bg-black text-white">
      <div
        ref={superficie}
        role="application"
        tabIndex={0}
        aria-label={`Ventana de ${app} en ${prestador}`}
        className="relative min-h-0 flex-1 cursor-pointer touch-none select-none outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/60"
        onPointerDown={alPulsar}
        onPointerUp={alSoltar}
        onPointerCancel={() => { dedo.current = null; }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={alTeclear}
      >
        {pista ? (
          <video
            ref={video}
            className="pointer-events-none absolute inset-0 h-full w-full object-contain"
            playsInline
            autoPlay
            muted
            onLoadedMetadata={() => {
              const el = video.current;
              if (el && el.videoWidth > 0 && el.videoHeight > 0) setMedidaVideo({ ancho: el.videoWidth, alto: el.videoHeight });
            }}
          />
        ) : fotograma ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={fotograma.src} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
        ) : (
          <div role="status" className="absolute inset-0 grid place-items-center text-sm text-white/70">
            <span className="inline-flex items-center gap-2"><Loader2 className="size-4 animate-spin" aria-hidden /> Esperando la primera imagen…</span>
          </div>
        )}
      </div>

      {aviso && (
        <div role="status" className="flex items-center gap-2 border-t border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs text-amber-200">
          <AlertTriangle className="size-4 shrink-0" aria-hidden /> {aviso}
        </div>
      )}
      {latenciaMs !== null && latenciaMs > TOPE_LATENCIA_MS && (
        <div className="flex items-center gap-2 border-t border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs text-amber-200">
          <AlertTriangle className="size-4 shrink-0" aria-hidden />
          Hay {Math.round(latenciaMs)} ms de retraso con {prestador}. La app sigue, pero puede ir a tirones.
        </div>
      )}

      {escribiendo && (
        // En tableta y teléfono el teclado en pantalla solo sale con un campo de texto.
        <input
          autoFocus
          value=""
          aria-label={`Escribir en ${app}`}
          placeholder={`Lo que escribas va a ${app}`}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          className="border-t border-white/15 bg-white/5 px-4 py-2 text-base text-white outline-none placeholder:text-white/50"
          onChange={(e) => { for (const letra of e.target.value) tecla(letra); }}
          onKeyDown={(e) => { if (e.key.length > 1 && e.key !== "Unidentified" && e.key !== "Process") { e.stopPropagation(); tecla(e.key); } }}
        />
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-white/10 px-4 py-2 text-sm">
        <span className="min-w-0 truncate text-white/70">
          {medida ? `${medida.ancho}×${medida.alto}` : "Tamaño sin medir"}
          {latenciaMs !== null && <> · {Math.round(latenciaMs)} ms</>}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" className="cursor-pointer bg-transparent text-white hover:bg-white/10 hover:text-white" aria-pressed={escribiendo} onClick={() => setEscribiendo((x) => !x)}>
            <Keyboard className="size-4" aria-hidden /> Escribir
          </Button>
          <Button variant="destructive" size="sm" className="cursor-pointer" onClick={alCortar}>
            <Scissors className="size-4" aria-hidden /> Cortar
          </Button>
        </span>
      </div>
    </div>
  );
}
