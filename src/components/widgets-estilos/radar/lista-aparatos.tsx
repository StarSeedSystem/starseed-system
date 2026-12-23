"use client";
/** Los aparatos en lista (EST1222B): una entrada por aparato, con sus antenas desplegables. */
import { useEffect, useRef } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { COLOR_FUENTE, TEXTO_FUENTE } from "@/components/mesh/mapa-senales/radar-aparatos-2d";
import type { PosicionEstimada } from "@/lib/malla/senales/posiciones-radar";
import { ETIQUETA_POSICION, type GrupoAparato } from "@/lib/network/agrupar-por-aparato";
import { cn } from "@/lib/utils";

const ESTADO: Record<string, { texto: string; color: string }> = {
  activa: { texto: "activa", color: "#34d399" },
  "segundo-plano": { texto: "en segundo plano", color: "#fbbf24" },
  "en-linea": { texto: "en línea", color: "#38bdf8" },
  desconectada: { texto: "desconectada", color: "#94a3b8" },
};
const CUENTA: Record<string, string> = { propia: "tu cuenta", otra: "otra cuenta", ninguna: "sin cuenta" };

export function distanciaCorta(p: PosicionEstimada | undefined): string {
  if (!p) return "";
  if (p.distanciaM != null) return p.distanciaM >= 1000 ? `${(p.distanciaM / 1000).toFixed(1)} km` : `${p.distanciaM < 10 ? p.distanciaM.toFixed(1) : Math.round(p.distanciaM)} m`;
  if (p.rttMs != null) return `${Math.round(p.rttMs)} ms`;
  if (p.saltos != null) return `${p.saltos} ${p.saltos === 1 ? "salto" : "saltos"}`;
  return "sin medir";
}

export function ListaAparatos({ grupos, posicionDe, seleccionId, onSeleccionar, tactil = false }: {
  grupos: readonly GrupoAparato[];
  posicionDe: ReadonlyMap<string, PosicionEstimada>;
  seleccionId: string | null;
  onSeleccionar: (id: string | null) => void;
  tactil?: boolean;
}) {
  const ref = useRef<HTMLUListElement>(null);
  // Lo elegido en el radar se ve en la lista, moviendo solo la lista (no la página).
  useEffect(() => {
    const li = seleccionId ? ref.current?.querySelector<HTMLElement>(`[data-grupo="${CSS.escape(seleccionId)}"]`) : null;
    const caja = li?.closest<HTMLElement>("[data-desplaza]");
    if (!li || !caja) return;
    const a = li.getBoundingClientRect();
    const b = caja.getBoundingClientRect();
    if (a.top < b.top || a.bottom > b.bottom) caja.scrollTop += a.top - b.top - 8;
  }, [seleccionId]);

  const ordenados = [...grupos].sort((a, b) => Number(b.esYo) - Number(a.esYo) || (b.mejorCalidad ?? -1) - (a.mejorCalidad ?? -1) || a.nombre.localeCompare(b.nombre));
  if (ordenados.every((g) => g.esYo)) {
    return <p className="px-1 py-3 text-[12.5px] leading-snug text-white/70">Ahora no se oye ningún otro aparato. Abre StarSeed en otro con tu cuenta o busca por Bluetooth.</p>;
  }
  return (
    <ul ref={ref} className="flex flex-col gap-1" aria-label="Aparatos detectados">
      {ordenados.map((g) => {
        const p = posicionDe.get(g.id);
        const abierto = seleccionId === g.id;
        const estado = g.estado ? ESTADO[g.estado] : null;
        const color = p ? COLOR_FUENTE[p.fuente] : "#f8fafc";
        return (
          <li key={g.id} data-grupo={g.id} className={cn("rounded-xl transition-colors duration-200", abierto ? "bg-white/[0.09]" : "hover:bg-white/[0.05]")}>
            <button type="button" aria-expanded={abierto} onClick={() => onSeleccionar(abierto ? null : g.id)}
              className={cn("flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 text-left", tactil ? "min-h-11 py-1.5" : "py-1.5")}>
              <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: color, opacity: g.estado === "desconectada" ? 0.5 : 1 }} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium text-white" title={g.nombre}>{g.nombre}</span>
                <span className="block truncate text-[11px] text-white/65">
                  {g.esYo ? "este aparato" : [estado?.texto, g.aparato].filter(Boolean).join(" · ") || CUENTA[g.cuenta]}
                </span>
              </span>
              {!g.esYo && <span className="shrink-0 text-[11.5px] tabular-nums text-white/80">{distanciaCorta(p)}</span>}
              <ChevronDown aria-hidden className={cn("size-3.5 shrink-0 text-white/55 transition-transform duration-200", abierto && "rotate-180")} />
            </button>
            {abierto && (
              <div className="flex flex-col gap-1.5 px-2 pb-2.5 pl-7 text-[11.5px] leading-snug text-white/75">
                <p>{[g.perfil && `${g.perfil.nombre}${g.perfil.usuario ? ` (@${g.perfil.usuario})` : ""}`, CUENTA[g.cuenta], g.simulado && "simulado"].filter(Boolean).join(" · ")}</p>
                {p && <p><span className="font-medium" style={{ color }}>Posición por {TEXTO_FUENTE[p.fuente]}.</span> {p.detalle}</p>}
                {g.antenas.length > 0 && (
                  <ul className="flex flex-col gap-1" aria-label={`Antenas de ${g.nombre}`}>
                    {g.antenas.map((a) => (
                      <li key={a.senal.id} className="flex items-baseline justify-between gap-2">
                        <span className="min-w-0 truncate text-white/90" title={a.etiqueta}>{a.etiqueta}</span>
                        <span className="shrink-0 tabular-nums">{a.calidad != null ? `${Math.round(a.calidad <= 1 ? a.calidad * 100 : a.calidad)} %` : ETIQUETA_POSICION[a.posicion]}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <Link href="/senales" className="w-fit cursor-pointer font-medium text-white underline decoration-white/35 underline-offset-2 transition-colors duration-200 hover:decoration-white">Vínculos y permisos en Señales</Link>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
