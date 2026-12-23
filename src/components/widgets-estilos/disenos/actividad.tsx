"use client";
/** Diseños interiores de Actividad reciente (EST1222W): crónica, burbujas, mosaico y registro. */
import * as React from "react";
import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { EntradaActividad } from "@/components/dashboard/widgets/_social-d/actividad";
import { agruparPorDia, recortar } from "@/components/dashboard/widgets/_social-d/formato";
import { Tiempo } from "@/components/dashboard/widgets/_social-d/piezas";

interface Aspecto { icono: LucideIcon; color: string; etiqueta: string }

const CAJA = "h-full min-h-0 overflow-y-auto pr-0.5 ss-scroll";
const FOCO = "cursor-pointer outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/80";
const nombre = (x: EntradaActividad) => `${x.actor} ${x.accion} ${x.objeto}`.trim();
const hora = (ms: number) => new Date(ms).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
const inicial = (s: string) => (s.trim()[0] ?? "·").toUpperCase();

export function DisenoActividad({ diseno, entradas, aspecto, ancho, acento }: {
  diseno: string;
  entradas: EntradaActividad[];
  aspecto: (x: EntradaActividad) => Aspecto;
  ancho: number;
  acento: string;
}) {
  if (diseno === "cronica") {
    const [primera, ...resto] = entradas;
    return (
      <div className={CAJA} data-diseno="cronica">
        <Link href={primera.href} className={`block rounded-md pb-2.5 ${FOCO} hover:bg-white/5`}>
          <p className="font-semibold text-white" style={{ fontSize: Math.max(16, Math.min(26, ancho / 15)), lineHeight: 1.18, textWrap: "balance" }}>{nombre(primera)}</p>
          {primera.detalle && <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-white/75">{recortar(primera.detalle, 160)}</p>}
          <p className="mt-1 text-[11.5px]" style={{ color: acento }}>{aspecto(primera).etiqueta}, <Tiempo ms={primera.ms} /></p>
        </Link>
        <ol className="grid gap-x-5 border-t border-white/25" style={{ gridTemplateColumns: ancho > 460 ? "1fr 1fr" : "1fr" }}>
          {resto.slice(0, 12).map((x) => (
            <li key={x.id} className="min-w-0 border-b border-white/15">
              <Link href={x.href} className={`block py-1.5 text-[13px] leading-snug text-white/85 ${FOCO} hover:text-white`}>{nombre(x)} <Tiempo ms={x.ms} corto className="text-[11.5px] text-white/55" /></Link>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  if (diseno === "burbujas") {
    return (
      <ol className={`${CAJA} flex flex-col gap-2`} data-diseno="burbujas">
        {entradas.slice(0, 14).map((x) => {
          const a = aspecto(x);
          return (
            <li key={x.id} className="flex min-w-0 items-end gap-2">
              <span aria-hidden className="ss-redondo grid size-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold text-white" style={{ background: `${a.color}66`, boxShadow: `inset 0 0 0 1px ${a.color}` }}>{inicial(x.actor)}</span>
              <Link href={x.href} className={`min-w-0 max-w-[88%] rounded-[16px] rounded-bl-[4px] px-3 py-1.5 ${FOCO}`} style={{ background: `${a.color}2b` }}>
                <span className="flex items-baseline gap-2 text-[11.5px]"><b className="truncate font-semibold" style={{ color: a.color }}>{x.actor}</b><Tiempo ms={x.ms} corto className="text-[11px] text-white/55" /></span>
                <span className="block text-[13px] leading-snug text-white">{`${x.accion} ${x.objeto}`.trim()}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    );
  }

  if (diseno === "mosaico") {
    return (
      <ul className={`${CAJA} grid content-start gap-2`} style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${ancho < 300 ? 112 : 132}px, 1fr))` }} data-diseno="mosaico">
        {entradas.slice(0, 16).map((x, i) => {
          const a = aspecto(x);
          return (
            <li key={x.id} className="min-w-0" style={i === 0 && ancho >= 280 ? { gridColumn: "span 2" } : undefined}>
              <Link href={x.href} aria-label={nombre(x)} className={`flex h-full min-h-[84px] flex-col justify-between gap-1.5 rounded-[14px] p-2.5 ${FOCO}`} style={{ background: `linear-gradient(150deg, ${a.color}55, ${a.color}1f)` }}>
                <span className="flex items-center justify-between"><a.icono aria-hidden className="size-4 text-white" /><Tiempo ms={x.ms} corto className="text-[11px] text-white/75" /></span>
                <span className="min-w-0"><b className="line-clamp-2 text-[13px] font-semibold leading-tight text-white">{x.objeto || x.accion}</b><span className="block truncate text-[11.5px] text-white/75">{x.actor}</span></span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div className={`${CAJA} font-mono text-[12px]`} data-diseno="registro">
      {agruparPorDia(entradas.slice(0, 24), (x) => x.ms, Date.now()).map((g) => (
        <section key={g.clave} aria-label={g.rotulo}>
          <h4 className="py-1 text-[11.5px]" style={{ color: acento }}>{g.rotulo}</h4>
          <ol>
            {g.elementos.map((x) => (
              <li key={x.id}>
                <Link href={x.href} title={nombre(x)} className={`grid items-baseline gap-2 rounded px-1 py-0.5 ${FOCO} hover:bg-white/10`} style={{ gridTemplateColumns: ancho > 340 ? "3.2em minmax(0,9em) minmax(0,1fr)" : "3.2em minmax(0,1fr)" }}>
                  <time dateTime={new Date(x.ms).toISOString()} className="tabular-nums text-white/60">{hora(x.ms)}</time>
                  {ancho > 340 && <span className="truncate" style={{ color: aspecto(x).color }}>{x.actor}</span>}
                  <span className="truncate text-white/90">{ancho > 340 ? `${x.accion} ${x.objeto}` : nombre(x)}</span>
                </Link>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}
