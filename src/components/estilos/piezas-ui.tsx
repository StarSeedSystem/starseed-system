"use client";

/** Piezas pequeñas que comparten las pestañas de «Estilos» (EST1222B). */

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Una opción entre varias. En pantallas estrechas las opciones bajan de línea completas: nunca se cortan. */
export function Opciones<T extends string>({ rotulo, valor, opciones, alElegir, visible = true }: {
  rotulo: string; valor: T; opciones: readonly (readonly [T, string])[]; alElegir: (v: T) => void; visible?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={rotulo} className="space-y-1.5">
      {visible && <p className="text-xs text-muted-foreground">{rotulo}</p>}
      <div className="flex flex-wrap gap-1.5">
        {opciones.map(([id, texto]) => (
          <button
            key={id} type="button" role="radio" aria-checked={valor === id} onClick={() => alElegir(id)}
            className={cn("min-h-11 cursor-pointer rounded-full border px-3.5 text-xs font-medium transition-colors duration-150", FOCO,
              valor === id ? "border-primary bg-primary/20 text-foreground" : "border-border bg-muted/40 text-muted-foreground hover:text-foreground")}
          >{texto}</button>
        ))}
      </div>
    </div>
  );
}

export function Deslizador({ rotulo, valor, min, max, paso = 1, unidad = "", alCambiar }: {
  rotulo: string; valor: number; min: number; max: number; paso?: number; unidad?: string; alCambiar: (v: number) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-3 text-xs"><span className="text-muted-foreground">{rotulo}</span><span className="tabular-nums">{Math.round(valor * 100) / 100}{unidad}</span></div>
      <Slider aria-label={rotulo} value={[valor]} min={min} max={max} step={paso} onValueChange={([v]) => alCambiar(v)} className="min-h-11 cursor-pointer [&>span:first-child]:bg-foreground/15" />
    </div>
  );
}

export function CampoColor({ rotulo, valor, alCambiar }: { rotulo: string; valor: string; alCambiar: (v: string) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-border bg-muted/30 px-2.5 py-1.5 text-xs">
      <input type="color" value={valor} onChange={(e) => alCambiar(e.target.value)} className="size-8 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0" />
      <span className="min-w-0">{rotulo}</span>
    </label>
  );
}

/** Tarjeta que se toca entera para usar el estilo; `acciones` queda debajo. */
export function TarjetaEstilo({ nombre, texto, enUso, vista, alUsar, acciones, pie }: {
  nombre: string; texto?: string; enUso: boolean; vista: ReactNode; alUsar: () => void; acciones?: ReactNode; pie?: string;
}) {
  return (
    <li className={cn("flex flex-col rounded-2xl border bg-muted/25 transition-colors duration-150", enUso ? "border-primary" : "border-border hover:border-primary/50")}>
      <button type="button" aria-pressed={enUso} onClick={alUsar} className={cn("flex w-full flex-1 cursor-pointer flex-col gap-2.5 rounded-2xl p-2.5 text-left", FOCO)}>
        <span className="block w-full" aria-hidden="true">{vista}</span>
        <span className="block px-1">
          <span className="flex flex-wrap items-center gap-x-2 text-sm font-semibold">{nombre}{enUso && <span className="rounded-full bg-primary/20 px-2 py-0.5 text-[11px] font-medium">En uso</span>}</span>
          {texto && <span className="mt-0.5 block text-xs text-muted-foreground">{texto}</span>}
          {pie && <span className="mt-0.5 block text-[11px] text-muted-foreground">{pie}</span>}
        </span>
      </button>
      {acciones && <div className="flex flex-wrap gap-1.5 px-2.5 pb-2.5">{acciones}</div>}
    </li>
  );
}

export const REJILLA = "grid gap-3 sm:grid-cols-2 lg:grid-cols-3";

export function Aviso({ children, cargando }: { children: ReactNode; cargando?: boolean }) {
  return (
    <p role="status" className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
      {cargando && <Loader2 className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden />}{children}
    </p>
  );
}
