"use client";
/** Diseños interiores de Estado del sistema (EST1222W): tablero de testigos y barras. Medir y arreglar los pone el widget. */
import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { COLOR_NIVEL, type Diagnostico } from "@/components/widgets-libres/familias/estado-partes";

export function DisenoEstado({ diseno, senales, frase, color, icono, accion, ancho, alto }: {
  diseno: string;
  /** Ordenadas por gravedad. */
  senales: Diagnostico[];
  frase: string;
  color: string;
  icono: (d: Diagnostico) => LucideIcon;
  /** El botón que arregla una señal, o nada. */
  accion: (d: Diagnostico) => React.ReactNode;
  ancho: number;
  alto: number;
}) {
  const peor = senales.find((d) => d.arreglo && d.nivel !== "bien");
  const tono = (d: Diagnostico) => (d.nivel === "sin-dato" ? "rgba(255,255,255,.62)" : COLOR_NIVEL[d.nivel]);
  const titular = <p className="line-clamp-2 min-w-0 flex-1 text-[14px] font-semibold leading-tight text-white" title={frase}>{frase}</p>;

  if (diseno === "tablero") {
    const columnas = Math.max(2, Math.floor(ancho / 96));
    const caben = Math.max(columnas, columnas * Math.max(1, Math.floor((alto - 52) / 62)));
    return (
      <div className="flex h-full flex-col gap-2 overflow-hidden p-1" data-diseno="tablero">
        <div className="flex shrink-0 items-center gap-2">
          <span aria-hidden className="ss-redondo size-3 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 10px ${color}` }} />
          {titular}{peor && accion(peor)}
        </div>
        <ul className="grid min-h-0 flex-1 gap-1.5" style={{ gridTemplateColumns: `repeat(${columnas}, minmax(0,1fr))`, gridAutoRows: "minmax(54px, 1fr)" }}>
          {senales.slice(0, caben).map((d) => {
            const Icono = icono(d);
            return (
              <li key={d.clave} title={d.detalle} className="flex min-w-0 flex-col justify-between rounded-[10px] p-2" style={{ background: `${COLOR_NIVEL[d.nivel]}26`, boxShadow: `inset 0 3px 0 ${COLOR_NIVEL[d.nivel]}` }}>
                <span className="flex items-center gap-1.5 text-[11.5px] text-white/80"><Icono aria-hidden className="size-3.5 shrink-0" /><span className="truncate">{d.nombre}</span></span>
                <b className="truncate text-[13px] font-semibold tabular-nums" style={{ color: tono(d) }}>{d.valor}</b>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const filas = Math.max(2, Math.floor((alto - 44) / 32));
  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden p-1" data-diseno="barras">
      <div className="flex shrink-0 items-center gap-2">{titular}{peor && accion(peor)}</div>
      <ul className="flex min-h-0 flex-1 flex-col justify-evenly">
        {senales.slice(0, filas).map((d) => (
          <li key={d.clave} title={d.detalle} className="min-w-0">
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]"><span className="truncate text-white/85">{d.nombre}</span><span className="shrink-0 tabular-nums" style={{ color: tono(d) }}>{d.valor}</span></div>
            {/* Sin cantidad que medir no hay barra llena: solo el raíl del color de su estado. */}
            <div aria-hidden className="mt-1 h-[5px] overflow-hidden rounded-full" style={{ background: d.progreso === null ? `repeating-linear-gradient(90deg, ${COLOR_NIVEL[d.nivel]}aa 0 5px, transparent 5px 9px)` : "rgba(255,255,255,.14)" }}>
              {d.progreso !== null && <div className="h-full rounded-full" style={{ width: `${Math.max(3, d.progreso * 100)}%`, background: COLOR_NIVEL[d.nivel] }} />}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
