"use client";

/**
 * AvisoUbicacionRadar — por qué el radar no puede dar rumbo y distancia reales, y cómo arreglarlo (RAD1222).
 * Sin la ubicación de ESTE aparato, la de los demás no sirve; sin el canal privado de la cuenta, no llega ninguna.
 * Con todo en su sitio no ocupa nada.
 */

import { useSyncExternalStore } from "react";
import { Loader2, LocateFixed, Info } from "lucide-react";
import { ESTADO_INICIAL } from "@/lib/senales/geo/canal-posicion";
import { posicionesVivas } from "@/lib/senales/geo/posiciones-vivas";
import { useUbicacionPropia, type ContextoRadar } from "./use-contexto-radar";

export function AvisoUbicacionRadar({ miGps, hayAparatos }: { miGps: ContextoRadar["miGps"]; hayAparatos: boolean }) {
  const { permiso, pidiendo, error, pedir } = useUbicacionPropia();
  const canal = useSyncExternalStore(posicionesVivas.suscribir, posicionesVivas.estado, () => ESTADO_INICIAL);
  if (!hayAparatos) return null;
  const caja = "flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] leading-snug text-white/70";
  if (!miGps) {
    return (
      <div className={caja} data-testid="aviso-ubicacion">
        <Info className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden />
        <span className="min-w-0 flex-1 basis-full sm:basis-0">
          {error
            ? `No se pudo obtener la ubicación de este aparato: ${error}.`
            : permiso === "denegado"
              ? "Este aparato tiene la ubicación bloqueada. Actívala en los ajustes del sistema o del navegador para ver la distancia y el rumbo reales."
              : "Falta la ubicación de este aparato: con ella, y la de tus otros aparatos, el radar da distancia y rumbo reales. Solo la ven los aparatos de tu cuenta."}
        </span>
        <button
          type="button"
          onClick={pedir}
          disabled={pidiendo}
          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 font-medium text-sky-100 transition-colors duration-200 hover:bg-sky-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-default disabled:opacity-60"
        >
          {pidiendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <LocateFixed className="h-3.5 w-3.5" aria-hidden />}
          Usar mi ubicación
        </button>
      </div>
    );
  }
  if (canal.union === "rechazado") {
    return (
      <p className={caja} data-testid="aviso-ubicacion">
        <Info className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden />
        <span className="min-w-0 flex-1">No llega la ubicación de tus otros aparatos: {canal.motivo}. Se colocan por sus enlaces.</span>
      </p>
    );
  }
  return null;
}
