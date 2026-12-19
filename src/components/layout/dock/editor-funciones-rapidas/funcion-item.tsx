"use client";

import { useRef } from "react";
import { GripVertical, Eye, EyeOff, Settings, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { CATALOGO_FUNCIONES_BASICAS, getIconoEfectivo, type ConfigFuncionBasica, type ZonaDock } from "@/lib/dock/funciones-basicas";
import { IconoLucide } from "./icono-lucide";

interface FuncionItemProps {
  item: ConfigFuncionBasica;
  index: number;
  zona: ZonaDock;
  alToggle: (id: string) => void;
  alAbrirSelectorIcono: (id: string, iconoActual: string) => void;
  alAbrirSelectorZona: (id: string, zonaActual: ZonaDock) => void;
}

export function FuncionItem({
  item,
  index,
  zona,
  alToggle,
  alAbrirSelectorIcono,
  alAbrirSelectorZona,
}: FuncionItemProps) {
  const catalogo = CATALOGO_FUNCIONES_BASICAS.find((f) => f.id === item.id);
  const iconoNombre = getIconoEfectivo([item], item.id);
  const dragRef = useRef<HTMLDivElement>(null);

  const handleDragStart = (e: React.DragEvent) => {
    e.dataTransfer.setData("application/x-funcion-basica", item.id);
    e.dataTransfer.effectAllowed = "move";
    dragRef.current?.classList.add("dragging");
  };

  const handleDragEnd = (e: React.DragEvent) => {
    e.preventDefault();
    dragRef.current?.classList.remove("dragging");
  };

  return (
    <div
      ref={dragRef}
      role="listitem"
      draggable
      data-draggable
      data-id={item.id}
      data-zona={zona}
      data-orden={index}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-150 motion-reduce:transition-none",
        "glass-depth glass-edge border border-foreground/10 bg-card/50 backdrop-blur-3xl dark:bg-black/40",
        "cursor-grab active:cursor-grabbing",
        item.visible ? "" : "opacity-50",
      )}
      aria-grabbed="false"
      aria-label={`${catalogo?.etiqueta ?? item.id}, ${item.visible ? "activa" : "inactiva"}, zona ${zona}, posición ${index + 1}`}
    >
      <button
        type="button"
        className="cursor-grip p-1 rounded-lg hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        aria-label="Arrastrar para reordenar"
        tabIndex={-1}
      >
        <GripVertical className="size-5 text-foreground/40" aria-hidden />
      </button>

      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-foreground/10 ring-1 ring-inset ring-foreground/15">
        <IconoLucide nombre={iconoNombre} className="size-4.5" aria-hidden />
      </span>

      <span className="min-w-0 flex-1 truncate font-medium text-sm">{catalogo?.etiqueta ?? item.id}</span>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          className="cursor-pointer p-1.5 rounded-lg hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          aria-label={item.visible ? "Desactivar" : "Activar"}
          onClick={(e) => { e.stopPropagation(); alToggle(item.id); }}
        >
          {item.visible ? <Eye className="size-4 text-emerald-300" aria-hidden /> : <EyeOff className="size-4 text-foreground/40" aria-hidden />}
        </button>

        <button
          type="button"
          className="cursor-pointer p-1.5 rounded-lg hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          aria-label="Cambiar icono"
          onClick={(e) => { e.stopPropagation(); alAbrirSelectorIcono(item.id, iconoNombre); }}
        >
          <Settings className="size-4 text-foreground/60" aria-hidden />
        </button>

        <button
          type="button"
          className="cursor-pointer p-1.5 rounded-lg hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
          aria-label={`Mover a otra zona (actual: ${zona})`}
          onClick={(e) => { e.stopPropagation(); alAbrirSelectorZona(item.id, zona); }}
        >
          <ArrowUpDown className="size-4 text-foreground/60" aria-hidden />
        </button>
      </div>
    </div>
  );
}