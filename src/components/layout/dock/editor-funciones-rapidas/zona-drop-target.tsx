"use client";

import { ChevronLeft, ChevronRight, LayoutGrid } from "lucide-react";
import { cn } from "@/lib/utils";
import { getFuncionesZona, type ConfigFuncionBasica, type ZonaDock } from "@/lib/dock/funciones-basicas";
import { FuncionItem } from "./funcion-item";

const ZONA_LABELS: Record<ZonaDock, string> = { izquierda: "Izquierda", centro: "Centro", derecha: "Derecha" };
const ZONA_ICONOS: Record<ZonaDock, React.ComponentType<{ className?: string }>> = {
  izquierda: ChevronLeft,
  centro: LayoutGrid,
  derecha: ChevronRight,
};

interface ZonaDropTargetProps {
  zona: ZonaDock;
  config: ConfigFuncionBasica[];
  itemArrastrado: string | null;
  onDrop: (e: React.DragEvent, zona: ZonaDock) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragEnd: () => void;
  alToggle: (id: string) => void;
  alAbrirSelectorIcono: (id: string, iconoActual: string) => void;
  alAbrirSelectorZona: (id: string, zonaActual: ZonaDock) => void;
}

export function ZonaDropTarget({
  zona,
  config,
  itemArrastrado,
  onDrop,
  onDragOver,
  onDragEnd,
  alToggle,
  alAbrirSelectorIcono,
  alAbrirSelectorZona,
}: ZonaDropTargetProps) {
  const items = getFuncionesZona(config, zona);
  const vacio = items.length === 0;
  const esDestinoActivo = itemArrastrado && itemArrastrado !== items.find((i) => i.id === itemArrastrado)?.id;

  return (
    <div
      role="list"
      aria-label={`Zona ${ZONA_LABELS[zona]}`}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      className={cn(
        "min-h-[120px] rounded-2xl p-3 transition-colors duration-150 motion-reduce:transition-none",
        "glass-depth glass-edge border border-foreground/15 bg-card/60 backdrop-blur-3xl dark:bg-black/55",
        "drop-target flex flex-col gap-2",
        vacio ? "border-dashed border-foreground/20" : "border-solid",
        esDestinoActivo ? "ring-2 ring-cyan-300/50 bg-cyan-400/5" : "",
      )}
      data-zona={zona}
    >
      <div className="flex items-center gap-2 px-1 pb-1 text-xs font-bold uppercase tracking-[0.14em] text-foreground/50">
        {(() => { const Icon = ZONA_ICONOS[zona]; return <Icon className="size-4" aria-hidden />; })()}
        <span>{ZONA_LABELS[zona]}</span>
        <span className="text-foreground/40">({items.length})</span>
      </div>
      {vacio && (
        <div className="flex-1 flex items-center justify-center text-foreground/30 text-sm py-8" aria-hidden>
          Arrastra funciones aquí
        </div>
      )}
      <div role="list" className="flex-1 flex flex-col gap-1.5" data-drop-zone={zona}>
        {items.map((item, index) => (
          <FuncionItem
            key={item.id}
            item={item}
            index={index}
            zona={zona}
            alToggle={alToggle}
            alAbrirSelectorIcono={alAbrirSelectorIcono}
            alAbrirSelectorZona={alAbrirSelectorZona}
          />
        ))}
      </div>
    </div>
  );
}