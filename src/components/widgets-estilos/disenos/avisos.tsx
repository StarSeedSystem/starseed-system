"use client";
/** Diseños interiores de Notificaciones (EST1222W): una a una, burbujas y buzón. Leer y posponer los pone el widget. */
import * as React from "react";
import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import { GRUPOS, agruparAvisos, enlaceSeguro, grupoDe, type Grupo } from "@/components/widgets-libres/familias/notificaciones-partes";
import type { NotificationRow } from "@/lib/widget-data/os-live";

const FOCO = "cursor-pointer outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/80";
const tituloDe = (n: NotificationRow) => n.title?.trim() || n.kind || "Aviso";

export function DisenoAvisos({ diseno, avisos, cuando, cabecera, pie, gota, ancho, alto, onLeer }: {
  diseno: string;
  avisos: NotificationRow[];
  cuando: (n: NotificationRow) => string;
  cabecera: React.ReactNode;
  pie: React.ReactNode;
  /** La fila completa del widget: abrir, posponer y marcar leído. */
  gota: (n: NotificationRow, i: number) => React.ReactNode;
  ancho: number;
  alto: number;
  onLeer: (id: string) => void;
}) {
  const [salto, setSalto] = React.useState(0);
  const [abierto, setAbierto] = React.useState<Grupo | null>(null);

  if (diseno === "una") {
    const n = avisos[salto % avisos.length];
    const g = GRUPOS[grupoDe(n)];
    return (
      <div className="flex h-full flex-col justify-between gap-2 overflow-hidden p-1" data-diseno="una">
        <div className="flex min-h-0 flex-1 flex-col justify-center gap-1.5">
          <p className="truncate text-[12px] font-medium" style={{ color: g.color }}>{g.etiqueta}, {cuando(n)}</p>
          <Link href={enlaceSeguro(n.link)} onClick={() => onLeer(n.id)} className={`rounded-md ${FOCO} hover:underline`}>
            <span className="line-clamp-3 font-semibold text-white" style={{ fontSize: Math.max(15, Math.min(26, ancho / 13, alto / 7)), lineHeight: 1.18, textWrap: "balance" }}>{tituloDe(n)}</span>
          </Link>
          {n.body && alto >= 170 && <p className="line-clamp-2 text-[13px] leading-snug text-white/75">{n.body}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => onLeer(n.id)} aria-label={`Marcar como leída: ${tituloDe(n)}`} className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-white ${FOCO}`} style={{ background: `${g.color}44`, boxShadow: `inset 0 0 0 1.5px ${g.color}` }}><Check aria-hidden className="size-4" />Leída</button>
          {avisos.length > 1 && <button type="button" onClick={() => setSalto((s) => s + 1)} className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-[13px] text-white/80 ${FOCO} hover:bg-white/10`}>Siguiente<ChevronRight aria-hidden className="size-4" /></button>}
          <span className="ml-auto shrink-0 text-[12px] tabular-nums text-white/65">{(salto % avisos.length) + 1} de {avisos.length}</span>
        </div>
      </div>
    );
  }

  if (diseno === "buzon") {
    const grupos = agruparAvisos(avisos);
    const activo = grupos.find((g) => g.grupo === abierto) ?? grupos[0];
    return (
      <div className="flex h-full flex-col gap-2 overflow-hidden p-1" data-diseno="buzon">
        {cabecera}
        <div className="flex shrink-0 flex-wrap gap-1.5" role="group" aria-label="Fuentes">
          {grupos.map((g) => (
            <button key={g.grupo} type="button" aria-pressed={g === activo} onClick={() => setAbierto(g.grupo)} className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-white ${FOCO}`}
              style={{ background: g === activo ? `${g.color}4d` : "rgba(255,255,255,.07)", boxShadow: `inset 0 -2px 0 ${g.color}` }}>
              <b className="text-[15px] font-semibold tabular-nums">{g.items.length}</b>{g.etiqueta}
            </button>
          ))}
        </div>
        <ul className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto">{activo.items.map((n, i) => gota(n, i))}</ul>
        {pie}
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col gap-2 overflow-hidden p-1" data-diseno="burbujas">
      {cabecera}
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {avisos.map((n) => {
          const g = GRUPOS[grupoDe(n)];
          return (
            <li key={n.id} className="flex min-w-0 items-end gap-1.5">
              <Link href={enlaceSeguro(n.link)} onClick={() => onLeer(n.id)} className={`min-w-0 max-w-[86%] rounded-[16px] rounded-bl-[4px] px-3 py-1.5 ${FOCO}`} style={{ background: `${g.color}33` }}>
                <span className="block truncate text-[11.5px]" style={{ color: g.color }}>{g.etiqueta}, {cuando(n)}</span>
                <span className="line-clamp-2 text-[13px] font-medium leading-snug text-white">{tituloDe(n)}</span>
                {n.body && ancho > 260 && <span className="line-clamp-2 text-[12px] leading-snug text-white/75">{n.body}</span>}
              </Link>
              <button type="button" onClick={() => onLeer(n.id)} aria-label={`Marcar como leída: ${tituloDe(n)}`} title="Marcar como leída" className={`ss-redondo grid size-7 shrink-0 place-items-center rounded-full text-white/65 ${FOCO} hover:bg-white/10 hover:text-white`}><Check aria-hidden className="size-4" /></button>
            </li>
          );
        })}
      </ul>
      {pie}
    </div>
  );
}
