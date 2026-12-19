"use client";

import { useState, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DialogTitle } from "@/components/ui/dialog";
import { ICONOS_DISPONIBLES, IconoLucide } from "./icono-lucide";

interface SelectorIconoProps {
  itemId: string;
  iconoActual: string;
  alCerrar: () => void;
  alElegir: (icono: string) => void;
}

export function SelectorIcono({ itemId, iconoActual, alCerrar, alElegir }: SelectorIconoProps) {
  const [buscar, setBuscar] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  const filtrados = useMemo(() => ICONOS_DISPONIBLES.filter((i) =>
    i.nombre.toLowerCase().includes(buscar.toLowerCase())
  ), [buscar]);

  return createPortal(
    <>
      <div className="fixed inset-0 z-[88] bg-black/50" onClick={alCerrar} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-label="Elegir icono"
        aria-modal="true"
        className="fixed z-[89] left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-full max-w-md max-h-[80vh] rounded-3xl glass-depth glass-edge border border-foreground/15 bg-card/80 text-foreground backdrop-blur-3xl shadow-[0_18px_60px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden"
        style={{ position: "fixed" }}
      >
        <div className="flex items-center justify-between border-b border-foreground/10 px-4 py-3">
          <DialogTitle className="text-base font-semibold">Elegir icono</DialogTitle>
          <button type="button" className="cursor-pointer p-1 rounded-lg hover:bg-foreground/10" onClick={alCerrar} aria-label="Cerrar"><X className="size-5" aria-hidden /></button>
        </div>
        <div className="p-3 border-b border-foreground/10">
          <input
            type="search"
            placeholder="Buscar icono…"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            className="w-full rounded-xl bg-foreground/10 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 placeholder:text-foreground/40"
            aria-label="Buscar icono"
            autoFocus
          />
        </div>
        <div className="flex-1 overflow-y-auto p-3 grid grid-cols-6 gap-2" role="listbox" aria-label="Iconos disponibles">
          {filtrados.map((icono) => (
            <button
              key={icono.nombre}
              role="option"
              type="button"
              aria-selected={icono.nombre === iconoActual}
              onClick={() => { alElegir(icono.nombre); alCerrar(); }}
              className={cn(
                "cursor-pointer aspect-square rounded-xl p-2 transition-colors duration-150 motion-reduce:transition-none",
                "glass-depth glass-edge border border-foreground/10 bg-card/50 backdrop-blur-3xl dark:bg-black/40",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300",
                icono.nombre === iconoActual ? "bg-cyan-400/20 border-cyan-300/50" : "hover:bg-foreground/10",
              )}
            >
              <IconoLucide nombre={icono.nombre} className="size-6 mx-auto" aria-hidden />
            </button>
          ))}
        </div>
      </div>
    </>,
    document.body,
  );
}