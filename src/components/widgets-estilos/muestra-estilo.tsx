"use client";
/** Miniatura de un estilo: el mismo marco que se pinta en el tablero, con un contenido de muestra. */
import * as React from "react";
import { cn } from "@/lib/utils";
import type { EstiloWidget } from "@/lib/widgets/estilos/modelo";
import { pintarEstilo } from "@/lib/widgets/estilos/pintar";
import { acentoDeTipo } from "@/components/widgets-libres/acentos-categoria";
import { MarcoEstilo } from "./marco-estilo";

export function MuestraEstilo({ estilo, tipo, className }: { estilo: EstiloWidget; tipo: string; className?: string }) {
  const { acento, acento2 } = acentoDeTipo(tipo);
  const { acento: a, acento2: a2 } = pintarEstilo(estilo, { acento, acento2, vivo: false }).dentro;
  return (
    <div aria-hidden className={cn("pointer-events-none h-[84px] w-full p-2", className)}>
      <MarcoEstilo estilo={estilo} tipo={tipo} acento={acento} acento2={acento2} quieto>
        <div className="flex h-full items-center justify-between gap-2 px-3.5">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-[19px] font-semibold leading-none text-white">10:24</span>
            <span className="block h-1 w-12 rounded-full bg-white/50" />
            <span className="block h-1 w-8 rounded-full bg-white/30" />
          </div>
          <svg width="30" height="30" viewBox="-15 -15 30 30">
            <circle r="11.5" fill="none" stroke="#fff" strokeOpacity=".18" strokeWidth="4" />
            <circle r="11.5" fill="none" stroke={a} strokeWidth="4" strokeLinecap="round" strokeDasharray="47 73" transform="rotate(-90)" />
            <circle r="3" fill={a2} />
          </svg>
        </div>
      </MarcoEstilo>
    </div>
  );
}

/** Botón con la miniatura y el nombre. */
export function TarjetaEstilo({ estilo, tipo, activo, onElegir, compacta }: {
  estilo: EstiloWidget; tipo: string; activo: boolean; onElegir: () => void; compacta?: boolean;
}) {
  return (
    <button type="button" aria-pressed={activo} onClick={onElegir} title={estilo.caracter || estilo.nombre}
      className={cn(
        "flex w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl text-left outline-none transition-[background-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-white/80",
        activo ? "bg-white/15 shadow-[inset_0_0_0_2px_rgba(255,255,255,.85)]" : "bg-white/[.04] hover:bg-white/10",
      )}>
      <MuestraEstilo estilo={estilo} tipo={tipo} className={compacta ? "h-[66px] p-1.5" : undefined} />
      <span className={cn("block w-full truncate px-2.5 font-medium text-white", compacta ? "pb-1.5 text-[11.5px]" : "text-[13px]")}>{estilo.nombre}</span>
      {!compacta && <span className="mx-2.5 mb-2 line-clamp-2 min-h-[2.6em] text-[11.5px] leading-[1.3] text-white/60">{estilo.caracter}</span>}
    </button>
  );
}
