"use client";
/** Diseños interiores de Eventos (EST1222B): agenda por días y billete del próximo evento. */
import * as React from "react";
import Link from "next/link";
import { agruparPorDia, cuentaAtras, type EventoAgenda } from "@/components/widgets-libres/familias/eventos-partes";

const hora = (d: Date) => d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

export function DisenoEventos({ diseno, eventos, ahora, ancho, alto, acento, tipoDe, acciones }: {
  diseno: string;
  eventos: EventoAgenda[];
  ahora: Date;
  ancho: number;
  alto: number;
  acento: string;
  tipoDe: (t: string | null) => { etiqueta: string; color: string };
  acciones: React.ReactNode;
}) {
  const ev = eventos[0];
  if (!ev) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2.5 text-center" data-diseno={`${diseno}-vacio`}>
        <p className="text-[14px] font-medium text-white">Semana libre</p>
        {alto >= 120 && <p className="max-w-[26ch] text-[12.5px] text-white/65">Cuando haya un encuentro en la red aparecerá aquí.</p>}
        {alto >= 90 && <div className="flex flex-wrap justify-center gap-2">{acciones}</div>}
      </div>
    );
  }

  if (diseno === "billete") {
    const tipo = tipoDe(ev.tipo), lado = ancho >= 250;
    const falta = ev.enCurso ? "En curso" : cuentaAtras(ev.inicio.getTime() - ahora.getTime());
    const talon = (
      <div className={`flex shrink-0 items-center justify-center gap-x-2 text-center ${lado ? "flex-col border-l-2 border-dashed pl-3" : "border-t-2 border-dashed pt-2"}`} style={{ borderColor: "rgba(255,255,255,.35)", minWidth: lado ? 88 : undefined }}>
        <span className="text-[11.5px] text-white/65 first-letter:uppercase">{ev.inicio.toLocaleDateString("es-ES", { month: "short" }).replace(".", "")}</span>
        <span className="tabular-nums font-bold leading-none text-white" style={{ fontSize: lado ? Math.min(46, alto * 0.32) : 26 }}>{ev.inicio.getDate()}</span>
        <span className="tabular-nums text-[13px] font-medium" style={{ color: acento }}>{hora(ev.inicio)}</span>
      </div>
    );
    return (
      <div className="flex h-full flex-col justify-center gap-2 overflow-hidden" data-diseno="billete">
        <Link href={`/evento/${ev.slug}`} className={`flex min-h-0 cursor-pointer gap-3 rounded-[12px] p-2 outline-none transition-colors duration-200 hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-white/70 ${lado ? "items-stretch" : "flex-col"}`}>
          <div className="flex min-w-0 flex-1 flex-col justify-center gap-1">
            <span className="text-[12px] font-medium" style={{ color: tipo.color }}>{tipo.etiqueta}</span>
            <span className="line-clamp-2 font-semibold leading-tight text-white" style={{ fontSize: Math.max(14, Math.min(22, ancho / 15)) }}>{ev.titulo}</span>
            {alto >= 110 && <span className="truncate text-[12px] text-white/70">{ev.lugar ?? "Lugar por anunciar"}</span>}
            <span className="text-[12px] tabular-nums text-white/80">{ev.enCurso ? falta : `Faltan ${falta}`}</span>
          </div>
          {alto >= 84 && talon}
        </Link>
        {alto >= 190 && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden p-1" data-diseno="agenda">
      <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto" aria-label="Agenda">
        {agruparPorDia(eventos, ahora).map((g) => (
          <li key={g.clave} className="flex min-w-0 gap-3">
            <div className="w-9 shrink-0 text-center leading-none" title={g.etiqueta}>
              <span className="block text-[20px] font-semibold tabular-nums text-white">{g.fecha.getDate()}</span>
              <span className="text-[11px] text-white/60">{g.fecha.toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "")}</span>
            </div>
            <ul className="flex min-w-0 flex-1 flex-col border-t border-white/20 pt-1">
              {g.items.map((e) => (
                <li key={e.id}>
                  <Link href={`/evento/${e.slug}`} className="flex min-w-0 cursor-pointer items-baseline gap-2 rounded-md px-1 py-0.5 text-[13px] text-white transition-colors duration-200 hover:bg-white/10">
                    <span className="shrink-0 text-[11.5px] tabular-nums" style={{ color: e.enCurso ? "#34d399" : tipoDe(e.tipo).color }}>{e.enCurso ? "ahora" : hora(e.inicio)}</span>
                    <span className="min-w-0 flex-1 truncate">{e.titulo}</span>
                    {ancho >= 320 && e.lugar && <span className="max-w-[35%] truncate text-[11.5px] text-white/55">{e.lugar}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {alto >= 150 && <div className="flex shrink-0 flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  );
}
