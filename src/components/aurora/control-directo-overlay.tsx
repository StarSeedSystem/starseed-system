"use client";

import { cn } from "@/lib/utils";
import { Square, RotateCcw, Target, MousePointer, Eye, Zap } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export type ModoControlDirecto = "ensayo" | "guia" | "segundo-plano" | "conducir";

export interface ControlDirectoOverlayProps {
  modo: ModoControlDirecto;
  destino: string;
  enEnsayo: boolean;
  onParar: () => void;
  onCambiarModo: () => void;
  onCambiarDestino: () => void;
}

const DESCRIPCIONES: Record<ModoControlDirecto, string> = {
  ensayo: "Ensayo: no toca nada, solo planea",
  guia: "Guía: explica, señala y dibuja, nunca actúa",
  "segundo-plano": "Segundo plano: actúa en otra app y tu puntero no se mueve",
  conducir: "Conducir: usa el ratón y el teclado reales",
};

const ICONOS: Record<ModoControlDirecto, React.ComponentType<{ className?: string }>> = {
  ensayo: RotateCcw,
  guia: Eye,
  "segundo-plano": Target,
  conducir: MousePointer,
};

export function ControlDirectoOverlay({
  modo,
  destino,
  enEnsayo,
  onParar,
  onCambiarModo,
  onCambiarDestino,
}: ControlDirectoOverlayProps) {
  const IconoModo = ICONOS[modo];
  const descripcion = DESCRIPCIONES[modo];

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 10 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: -10 }}
        transition={{ type: "spring", stiffness: 300, damping: 25 }}
        className="fixed z-[70] bottom-24 left-1/2 -translate-x-1/2 w-full max-w-md px-4 pointer-events-auto"
        role="dialog"
        aria-label="Control directo de Astraura"
        aria-describedby="control-directo-descripcion"
      >
        <div className={cn(
          "rounded-2xl border bg-black/80 backdrop-blur-2xl shadow-2xl shadow-black/50 overflow-hidden",
          enEnsayo ? "border-amber-400/50" : "border-cyan-400/50",
        )}>
          {/* Filo superior aurora */}
          <div
            aria-hidden
            className="h-1 w-full bg-gradient-to-r from-[#9FE870] via-[#6FE6D6] to-[#C9A8FF] opacity-90"
          />

          <div className="p-4 space-y-3">
            {/* Cabecera: Astraura actuando + indicador modo ensayo */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Zap className={cn("h-5 w-5 flex-shrink-0", enEnsayo ? "text-amber-300" : "text-cyan-300")} />
                <div>
                  <p className="text-sm font-semibold text-white">Astraura está actuando</p>
                  <p id="control-directo-descripcion" className="text-xs text-white/60">
                    Sobre: <span className="font-mono text-white/80">{destino}</span>
                  </p>
                </div>
              </div>
              {enEnsayo && (
                <span className="flex-shrink-0 inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-200">
                  Ensayo
                </span>
              )}
            </div>

            {/* Modo actual con descripción */}
            <div className={cn("rounded-xl p-3 space-y-2", enEnsayo ? "bg-amber-500/5 border border-amber-400/20" : "bg-cyan-500/5 border border-cyan-400/20")}>
              <div className="flex items-center gap-2">
                <IconoModo className={cn("h-4 w-4 flex-shrink-0", enEnsayo ? "text-amber-300" : "text-cyan-300")} />
                <span className="text-xs font-medium text-white/70">Modo:</span>
                <span className={cn("font-mono text-sm font-semibold", enEnsayo ? "text-amber-200" : "text-cyan-200")}>
                  {modo === "segundo-plano" ? "segundo plano" : modo}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed ml-6 text-white/55">{descripcion}</p>
            </div>

            {/* Controles */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onCambiarModo}
                className={cn(
                  "col-span-1 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors",
                  enEnsayo
                    ? "border-amber-400/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20"
                    : "border-cyan-400/40 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/20",
                )}
                title="Cambiar modo de control"
              >
                <RotateCcw className="h-3.5 w-3.5 mx-auto mb-1" />
                Cambiar modo
              </button>
              <button
                type="button"
                onClick={onCambiarDestino}
                className={cn(
                  "col-span-1 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors",
                  enEnsayo
                    ? "border-amber-400/40 bg-amber-500/10 text-amber-100 hover:bg-amber-500/20"
                    : "border-cyan-400/40 bg-cyan-500/10 text-cyan-100 hover:bg-cyan-500/20",
                )}
                title="Cambiar neurona de destino"
              >
                <Target className="h-3.5 w-3.5 mx-auto mb-1" />
                Cambiar destino
              </button>
              <button
                type="button"
                onClick={onParar}
                className={cn(
                  "col-span-1 rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors",
                  "border-rose-400/40 bg-rose-500/10 text-rose-100 hover:bg-rose-500/20",
                )}
                title="Parar control directo (Esc x2)"
              >
                <Square className="h-3.5 w-3.5 mx-auto mb-1" />
                Parar
              </button>
            </div>

            {/* Recordatorio de seguridad */}
            <p className="text-[10px] text-center text-white/40">
              Esc dos veces o mueve el ratón/teclado para parar al instante
            </p>
          </div>
        </div>
      </motion.div>
    </AnimatePresence>
  );
}

export default ControlDirectoOverlay;