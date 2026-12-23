"use client";
/** Diseños interiores de Tareas (EST1222B): cuaderno, fichas y enfoque. Las acciones las pone el widget. */
import * as React from "react";
import { Check } from "lucide-react";

interface Tarea { id: string; text: string; done: boolean }

export function DisenoTareas<T extends Tarea>({ diseno, tareas, fila, campo, cuenta, ancho, alto, acento, onCompletar, deshacer }: {
  diseno: string;
  tareas: T[];
  /** La fila completa del widget: casilla, vencimiento, menú y borrar. */
  fila: (t: T) => React.ReactNode;
  campo: React.ReactNode;
  cuenta: string;
  ancho: number;
  alto: number;
  acento: string;
  onCompletar: (t: T) => void;
  deshacer: React.ReactNode;
}) {
  const [salto, setSalto] = React.useState(0);
  const vacio = <p className="grid flex-1 place-items-center text-center text-[13px] text-white/70">Nada pendiente. Añade algo cuando quieras.</p>;

  if (diseno === "enfoque") {
    const pendientes = tareas.filter((t) => !t.done);
    const t = pendientes[pendientes.length ? salto % pendientes.length : 0];
    const tam = Math.max(15, Math.min(30, ancho / 11, alto / 6.5));
    return (
      <div className="relative flex h-full w-full flex-col justify-between gap-2 overflow-hidden p-1" data-diseno="enfoque">
        {t ? (
          <>
            <div className="flex min-h-0 flex-1 flex-col justify-center gap-1.5">
              <span className="text-[11.5px] font-medium" style={{ color: acento }}>Ahora</span>
              <p className="line-clamp-3 font-semibold text-white" style={{ fontSize: tam, lineHeight: 1.15, textWrap: "balance" }} title={t.text}>{t.text}</p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button type="button" onClick={() => onCompletar(t)} aria-label={`Completar: ${t.text}`}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-white transition-transform duration-200 hover:scale-[1.03]"
                style={{ background: `${acento}44`, boxShadow: `inset 0 0 0 1.5px ${acento}` }}>
                <Check aria-hidden className="size-4" />Hecho
              </button>
              {pendientes.length > 1 && (
                <button type="button" onClick={() => setSalto((n) => n + 1)} className="cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] text-white/75 transition-colors duration-200 hover:bg-white/10 hover:text-white">Otra</button>
              )}
              <span className="ml-auto truncate text-[11.5px] text-white/60">{cuenta}</span>
            </div>
          </>
        ) : vacio}
        {alto >= 170 && campo}
        {deshacer}
      </div>
    );
  }

  const fichas = diseno === "fichas";
  return (
    <div className="relative flex h-full w-full flex-col gap-2 overflow-hidden p-1" data-diseno={diseno}
      style={fichas ? undefined : { paddingLeft: 26, backgroundImage: `linear-gradient(90deg, transparent 17px, ${acento}88 17px 18.5px, transparent 18.5px)` }}>
      <div className="flex shrink-0 items-baseline justify-between gap-2">
        <span className="text-[14px] font-semibold text-white">{fichas ? "Mis tareas" : "Para hacer"}</span>
        <span className="truncate text-[11.5px] text-white/65">{cuenta}</span>
      </div>
      {tareas.length === 0 ? vacio : (
        <ul className={`min-h-0 flex-1 overflow-y-auto ${fichas ? "grid content-start gap-2" : "flex flex-col"}`}
          style={fichas ? { gridTemplateColumns: `repeat(auto-fill, minmax(${Math.min(190, Math.max(120, ancho - 12))}px, 1fr))` } : undefined}>
          {tareas.map((t) => (
            <li key={t.id} className={`group/fila min-w-0 ${fichas ? "rounded-[12px] px-2 py-1.5" : "border-b border-white/20 py-0.5"}`}
              style={fichas ? { background: "rgba(255,255,255,.07)", boxShadow: `inset 0 0 0 1px rgba(255,255,255,.14), inset 3px 0 0 ${acento}` } : undefined}>
              {fila(t)}
            </li>
          ))}
        </ul>
      )}
      {alto >= 130 && <div className="shrink-0">{campo}</div>}
      {deshacer}
    </div>
  );
}
