"use client";

import { cn } from "@/lib/utils";
import { useQuantumOrbParams } from "./QuantumOrbParamsProvider";
import type { QuantumOrbParams } from "@/lib/aurora/quantum-orb-theme";

const PARAM_LABELS: Record<keyof QuantumOrbParams, string> = {
  turbulence: "Turbulencia",
  spikiness: "Filo",
  symmetry: "Simetría",
  hueShift: "Matiz",
  breath: "Respiración",
};

const PARAM_COLORS: Record<keyof QuantumOrbParams, string> = {
  turbulence: "text-amber-300",
  spikiness: "text-rose-300",
  symmetry: "text-emerald-300",
  hueShift: "text-violet-300",
  breath: "text-cyan-300",
};

export function QuantumOrbParamsDisplay({ className, compact = false }: { className?: string; compact?: boolean }) {
  const params = useQuantumOrbParams();

  if (compact) {
    return (
      <div className={cn("flex flex-wrap items-center gap-1.5 text-[10px]", className)} aria-label="Parámetros de la orbe cuántica">
        {(Object.keys(params) as (keyof QuantumOrbParams)[]).map((key) => (
          <span key={key} className={cn("flex items-center gap-1", PARAM_COLORS[key])} title={PARAM_LABELS[key]}>
            <span className="font-mono">{Math.round(params[key] * 100)}%</span>
          </span>
        ))}
      </div>
    );
  }

  return (
    <div className={cn("space-y-2", className)} aria-label="Vector visual de la orbe cuántica">
      {(Object.keys(params) as (keyof QuantumOrbParams)[]).map((key) => {
        const value = params[key];
        const pct = Math.round(value * 100);
        return (
          <div key={key} className="flex items-center gap-2">
            <span className="w-24 text-[11px] text-white/60 truncate">{PARAM_LABELS[key]}</span>
            <div className="flex-1 h-2 bg-white/10 rounded-full overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={PARAM_LABELS[key]}>
              <div
                className={cn("h-full rounded-full transition-all duration-300", PARAM_COLORS[key].replace("text-", "bg-"))}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-10 text-right font-mono text-[11px] text-white/70">{pct}%</span>
          </div>
        );
      })}
    </div>
  );
}