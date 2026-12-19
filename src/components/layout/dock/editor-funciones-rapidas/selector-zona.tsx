"use client";

import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";
import { DialogTitle } from "@/components/ui/dialog";
import { type ZonaDock } from "@/lib/dock/funciones-basicas";

const ZONAS: ZonaDock[] = ["izquierda", "centro", "derecha"];
const ZONA_LABELS: Record<ZonaDock, string> = { izquierda: "Izquierda", centro: "Centro", derecha: "Derecha" };
const ZONA_ICONOS: Record<ZonaDock, React.ComponentType<{ className?: string }>> = {
  izquierda: ChevronLeft,
  centro: LayoutGrid,
  derecha: ChevronRight,
};

interface SelectorZonaProps {
  itemId: string;
  zonaActual: ZonaDock;
  alCerrar: () => void;
  alElegir: (zona: ZonaDock) => void;
}

export function SelectorZona({ itemId, zonaActual, alCerrar, alElegir }: SelectorZonaProps) {
  return createPortal(
    <>
      <div className="fixed inset-0 z-[88] bg-black/50" onClick={alCerrar} aria-hidden />
      <div
        role="dialog"
        aria-label="Elegir zona"
        aria-modal="true"
        className="fixed z-[89] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-sm rounded-3xl glass-depth glass-edge border border-foreground/15 bg-card/80 text-foreground backdrop-blur-3xl shadow-[0_18px_60px_rgba(0,0,0,0.45)] p-4"
        style={{ position: "fixed" }}
      >
        <DialogTitle className="text-base font-semibold mb-4 text-center">Mover a zona</DialogTitle>
        <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Zonas del dock">
          {ZONAS.map((zona) => (
            <label
              key={zona}
              className={cn(
                "cursor-pointer aspect-square rounded-2xl p-4 flex flex-col items-center gap-2 transition-all duration-150 motion-reduce:transition-none",
                "glass-depth glass-edge border-2",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300",
                zona === zonaActual
                  ? "border-cyan-300/50 bg-cyan-400/10 ring-2 ring-cyan-300/30"
                  : "border-foreground/10 hover:border-foreground/30 hover:bg-foreground/5",
              )}
            >
              <input
                type="radio"
                name="zona-dock"
                value={zona}
                checked={zona === zonaActual}
                onChange={() => { alElegir(zona); alCerrar(); }}
                className="sr-only"
              />
              {(() => { const Icon = ZONA_ICONOS[zona]; return <Icon className="size-8 text-foreground/70" aria-hidden />; })()}
              <span className="text-sm font-medium">{ZONA_LABELS[zona]}</span>
            </label>
          ))}
        </div>
      </div>
    </>,
    document.body,
  );
}