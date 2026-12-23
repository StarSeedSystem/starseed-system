"use client";
/** Diseños interiores de Accesos rápidos (EST1222B): fichas con nombre o teclado de botones. */
import * as React from "react";
import Link from "next/link";
import { Pencil } from "lucide-react";
import type { Access } from "@/components/dashboard/widgets/quick-access-widget";

export function DisenoAccesos({ diseno, accesos, ancho, alto, onAbrir, onEditar, entrar }: {
  diseno: string;
  accesos: Access[];
  ancho: number;
  alto: number;
  onAbrir: (a: Access) => void;
  /** Solo cuando el tamaño tiene editor de fijados. */
  onEditar?: () => void;
  entrar?: React.ReactNode;
}) {
  const teclas = diseno === "teclas";
  const minimo = teclas ? 58 : ancho < 200 ? 88 : 116;
  const columnas = Math.max(1, Math.floor((ancho + 8) / (minimo + 8)));
  const altoFila = teclas ? 58 : 46;
  const filas = Math.max(1, Math.floor((alto - (onEditar || entrar ? 36 : 0) + 8) / (altoFila + 8)));
  const vistos = accesos.slice(0, columnas * filas);
  if (!vistos.length) return <div className="grid h-full place-items-center">{entrar}</div>;
  return (
    <div className="flex h-full w-full flex-col justify-center gap-2 overflow-hidden" data-diseno={diseno}>
      <ul className="grid min-h-0 gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(columnas, vistos.length)}, minmax(0, 1fr))`, gridAutoRows: `minmax(${altoFila}px, ${teclas ? 84 : 64}px)` }}>
        {vistos.map((a) => {
          const Icono = a.icon;
          return (
            <li key={a.href + a.label} className="min-w-0">
              <Link href={a.href} onClick={() => onAbrir(a)} title={a.label}
                className={`flex h-full min-w-0 cursor-pointer items-center gap-2 text-white outline-none transition-[transform,background-color,box-shadow] duration-200 focus-visible:ring-2 focus-visible:ring-white/70 ${teclas
                  ? "flex-col justify-center rounded-[12px] px-1 active:translate-y-[3px]"
                  : "rounded-[12px] px-2.5 hover:bg-white/10"}`}
                style={teclas
                  ? { background: "rgba(255,255,255,.09)", boxShadow: `inset 0 0 0 1px rgba(255,255,255,.2), 0 3px 0 0 ${a.color}` }
                  : { background: "rgba(255,255,255,.05)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.14)" }}>
                <Icono aria-hidden className={teclas ? "size-5 shrink-0" : "size-[18px] shrink-0"} style={{ color: a.color }} />
                <span className={`min-w-0 truncate font-medium ${teclas ? "max-w-full text-[10.5px] leading-tight" : "flex-1 text-[12.5px]"}`}>{a.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
      {(onEditar || entrar) && (
        <div className="flex shrink-0 items-center justify-between gap-2">
          {entrar ?? <span />}
          {onEditar && (
            <button type="button" onClick={onEditar} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium text-white/75 transition-colors duration-200 hover:bg-white/10 hover:text-white">
              <Pencil aria-hidden className="size-3.5" />Elegir accesos
            </button>
          )}
        </div>
      )}
    </div>
  );
}
