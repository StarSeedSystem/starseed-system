"use client";

/**
 * Una fila de aparato dentro de la tarjeta de neurona (CER1128A): punto con su color, nombre, @ID único,
 * modelo y sistema, estado de sincronización CON TEXTO y desde cuándo está vinculado / cuándo se vio.
 * Solo pinta lo que existe en el modelo (`aparatosDe`); lo que falta no se inventa.
 */

import { Check, Clock, WifiOff } from "lucide-react";
import { colorAparatoDe, estadoSyncAparato, idUnicoPorDefecto, type AparatoDeNeurona } from "@/lib/neurons/aparatos-de-neurona";

const DIA = 86_400_000;

/** «hace 5 min» / «hace 3 h» / «hace 2 días»; vacío si no hay dato. Pura. */
export function haceDesde(ms: number | undefined, ahora: number): string {
  if (!ms || ms <= 0) return "";
  const d = Math.max(0, ahora - ms);
  if (d < 60_000) return "ahora mismo";
  if (d < 3_600_000) return `hace ${Math.floor(d / 60_000)} min`;
  if (d < DIA) return `hace ${Math.floor(d / 3_600_000)} h`;
  const dias = Math.floor(d / DIA);
  return `hace ${dias} ${dias === 1 ? "día" : "días"}`;
}

export function textoSync(estado: "activa" | "pendiente" | "sin-enlace", pendientes: number): string {
  if (estado === "activa") return "Sincronización activa";
  if (estado === "pendiente") return pendientes > 0 ? `Pendiente (${pendientes})` : "Pendiente";
  return "Sin enlace";
}

export interface AparatoFilaProps {
  aparato: AparatoDeNeurona;
  ahora: number;
  /** ¿Es el aparato que tienes en las manos? */
  esEste: boolean;
  /** La neurona está en línea (solo cuenta para este aparato; de los demás se fía de su último latido). */
  neuronaEnLinea: boolean;
}

export default function AparatoFila({ aparato, ahora, esEste, neuronaEnLinea }: AparatoFilaProps) {
  const sync = estadoSyncAparato(aparato, { ahora, presente: esEste && neuronaEnLinea });
  const color = colorAparatoDe(aparato);
  const modelo = [aparato.equipo, aparato.so].filter(Boolean).join(" · ");
  const desde = aparato.desde ? new Date(aparato.desde).toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" }) : "";
  const visto = haceDesde(aparato.visto, ahora);
  const Icono = sync.estado === "activa" ? Check : sync.estado === "pendiente" ? Clock : WifiOff;
  const tono = sync.estado === "activa" ? "text-emerald-300" : sync.estado === "pendiente" ? "text-amber-200" : "text-white/60";
  return (
    <li className="flex items-start gap-2 rounded-xl border border-white/10 bg-black/25 p-2" data-testid="aparato-fila" style={{ borderLeft: `3px solid ${color}` }}>
      <span className="mt-1 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="break-words text-sm font-medium text-white">
          {aparato.nombre}
          {esEste && <span className="ml-1.5 rounded-full border border-cyan-300/40 px-1.5 text-[11px] font-normal text-cyan-200">Este aparato</span>}
        </p>
        <p className="break-all font-mono text-[11px] text-white/70">
          @{aparato.idUnico || idUnicoPorDefecto(aparato)}
          {!aparato.idUnico && <span className="font-sans text-white/50"> (sin personalizar)</span>}
        </p>
        {modelo && <p className="break-words text-[11px] text-white/60">{modelo}</p>}
        <p className={`flex items-center gap-1 text-[11px] ${tono}`}>
          <Icono className="size-3 shrink-0" aria-hidden />
          <span>{textoSync(sync.estado, sync.pendientes)}</span>
        </p>
        {(desde || visto) && (
          <p className="text-[11px] text-white/50">
            {desde && `Vinculado desde ${desde}`}
            {desde && visto && " · "}
            {visto && `visto ${visto}`}
          </p>
        )}
      </div>
    </li>
  );
}
