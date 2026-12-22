"use client";

/**
 * El compañero en pantalla del control directo: una gota con el color de la neurona que actúa, que
 * vuela al rectángulo real antes de actuar (o, en el ensayo, adonde actuaría), con su burbuja (lo que
 * dice el planificador) y su pastilla de estado con Parar.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallClient/UI/BuddyViews.swift` (forma «Drop» con la punta en el punto real,
 * `LabelPill` con Stop, burbuja), `Flight.swift` (duración del vuelo = distancia/900, 0,55–1,2 s,
 * por la velocidad del puntero) y `Theme.swift` (Reduce Motion: sin vuelos).
 *
 * Es superficie propia (`data-companero`): el ejecutor nunca la toma como objetivo. Solo la pastilla
 * recibe el puntero; el resto deja pasar los clics.
 */

import { Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PALABRA_ESTADO, type EstadoCompanero } from "@/lib/control-directo/control-ui";
import { centroDe, type RectViewport } from "@/lib/control-directo/objetivo-linea";
import type { VelocidadCompanero } from "@/lib/control-directo/perfil";

const FACTOR_VELOCIDAD: Record<VelocidadCompanero, number> = { lenta: 0.65, normal: 1, rapida: 1.6 };

/** `prefers-reduced-motion`: sin vuelos ni ondas. */
export function usePrefiereMenosMovimiento(): boolean {
  const [menos, setMenos] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const actualizar = () => setMenos(mq.matches);
    actualizar();
    try {
      mq.addEventListener("change", actualizar);
      return () => mq.removeEventListener("change", actualizar);
    } catch {
      return undefined;
    }
  }, []);
  return menos;
}

/** Duración del vuelo como en Freefall: distancia/900 px/s, entre 0,55 y 1,2 s, dividida por la velocidad. */
export function duracionVuelo(distancia: number, velocidad: VelocidadCompanero = "normal"): number {
  const base = Math.min(1.2, Math.max(0.55, distancia / 900));
  return base / FACTOR_VELOCIDAD[velocidad];
}

const COLOR_ESTADO: Record<EstadoCompanero, string> = {
  inactivo: "#7d8b99",
  escuchando: "#007FFF",
  pensando: "#007FFF",
  apuntando: "#FFBF00",
  actuando: "#39FF14",
  esperando: "#FFBF00",
  pausado: "#FFBF00",
  parado: "#DC143C",
  hecho: "#39FF14",
  error: "#DC143C",
  sin_clave: "#FF6B6B",
};

export interface CompaneroProps {
  estado: EstadoCompanero;
  objetivo: RectViewport | null;
  color: string;
  neurona: string;
  dicho: string | null;
  velocidad?: VelocidadCompanero;
  activo: boolean;
  onParar: () => void;
}

export function Companero({ estado, objetivo, color, neurona, dicho, velocidad = "normal", activo, onParar }: CompaneroProps) {
  const menosMovimiento = usePrefiereMenosMovimiento();
  const previo = useRef<{ x: number; y: number } | null>(null);
  const destino = objetivo ? centroDe(objetivo) : null;
  const distancia = destino && previo.current ? Math.hypot(destino.x - previo.current.x, destino.y - previo.current.y) : 0;
  const segundos = menosMovimiento ? 0 : duracionVuelo(distancia, velocidad);
  useEffect(() => {
    if (destino) previo.current = destino;
  }, [destino?.x, destino?.y]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!destino) return null;
  const palabra = PALABRA_ESTADO[estado];
  return (
    <div
      data-companero=""
      aria-hidden={false}
      className="pointer-events-none fixed left-0 top-0 z-[90]"
      style={{
        transform: `translate(${Math.round(destino.x)}px, ${Math.round(destino.y)}px)`,
        transition: segundos > 0 ? `transform ${segundos.toFixed(2)}s cubic-bezier(0.65, 0, 0.35, 1)` : "none",
      }}
      data-estado={estado}
    >
      {/* Marco del objetivo (dónde actúa o actuaría). */}
      {objetivo && (
        <div
          aria-hidden
          className="absolute rounded-md border-2"
          style={{
            left: objetivo.x - destino.x - 3,
            top: objetivo.y - destino.y - 3,
            width: objetivo.width + 6,
            height: objetivo.height + 6,
            borderColor: color,
            boxShadow: `0 0 18px ${color}66`,
          }}
        />
      )}
      {/* La gota: la punta (3,3) coincide con el punto real. */}
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden className={menosMovimiento ? "" : "motion-safe:animate-pulse"} style={{ marginLeft: -3, marginTop: -3 }}>
        <path d="M3 3 L25 11 Q17 13 15 15 Q13 17 11 25 Z" fill={color} stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
      </svg>
      {dicho && (
        <div className="absolute left-7 top-[-2.75rem] max-w-[16rem] rounded-2xl border border-white/15 bg-zinc-950/80 px-3 py-1.5 text-[12px] leading-snug text-white shadow-xl backdrop-blur-xl">
          {dicho}
        </div>
      )}
      <div
        className="pointer-events-auto absolute left-7 top-5 flex items-center gap-1.5 rounded-full border border-white/15 bg-zinc-950/85 py-1 pl-2.5 pr-1 text-[11px] text-white shadow-lg backdrop-blur-xl"
        style={{ boxShadow: `0 0 0 1px ${color}55, 0 8px 24px rgba(0,0,0,0.45)` }}
      >
        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: COLOR_ESTADO[estado] }} />
        <span className="max-w-[14rem] truncate">
          {palabra.slice(0, 40)} · <span style={{ color }}>{neurona}</span>
        </span>
        {activo && (
          <button
            type="button"
            onClick={onParar}
            className="ml-1 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-rose-200 hover:bg-rose-500/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-300"
            aria-label="Parar a Astraura"
            title="Parar (también Esc dos veces)"
          >
            <Square className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
