"use client";

import { cn } from "@/lib/utils";
import { Mic, User, Settings, Cpu, Square, X, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export interface ControlDirectoOverlayProps {
  onClose: () => void;
  modo?: "ensayo" | "guia" | "segundo-plano" | "conducir";
  destino?: "esta-neurona" | "otra-neurona" | "nodo-publico" | "servidor-privado";
  escuchando?: boolean;
}

const MODOS = [
  { id: "ensayo", label: "Ensayo", desc: "Planea y no toca nada", icon: Loader2, color: "#007FFF" },
  { id: "guia", label: "Guía", desc: "Explica, señala y dibuja", icon: Settings, color: "#39FF14" },
  { id: "segundo-plano", label: "Segundo plano", desc: "Actúa en otra app", icon: Cpu, color: "#FFBF00" },
  { id: "conducir", label: "Conducir", desc: "Usa ratón y teclado reales", icon: Mic, color: "#DC143C" },
] as const;

const DESTINOS = [
  { id: "esta-neurona", label: "Esta neurona", desc: "Tu dispositivo actual", icon: Cpu, color: "#007FFF" },
  { id: "otra-neurona", label: "Otra neurona", desc: "Otro dispositivo tuyo", icon: User, color: "#39FF14" },
  { id: "nodo-publico", label: "Nodo público", desc: "Servidor de la comunidad", icon: Cpu, color: "#FFBF00" },
  { id: "servidor-privado", label: "Servidor privado", desc: "Tu servidor propio", icon: Settings, color: "#DC143C" },
] as const;

export function ControlDirectoOverlay({
  onClose,
  modo = "ensayo",
  destino = "esta-neurona",
  escuchando = true,
}: ControlDirectoOverlayProps) {
  const modoActual = MODOS.find((m) => m.id === modo) ?? MODOS[0];
  const destinoActual = DESTINOS.find((d) => d.id === destino) ?? DESTINOS[0];

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        className="fixed inset-0 z-[90] flex items-center justify-center"
        role="dialog"
        aria-label="Control directo de Astraura"
        aria-modal="true"
      >
        <motion.div
          className={cn(
            "pointer-events-auto w-full max-w-md mx-4",
            "rounded-2xl border border-white/10 shadow-2xl shadow-black/50 backdrop-blur-2xl overflow-hidden",
            "bg-gradient-to-br from-zinc-950/95 via-zinc-900/90 to-zinc-950/95",
          )}
          initial={{ opacity: 0, scale: 0.95, y: 20 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 20 }}
          transition={{ type: "spring", stiffness: 300, damping: 25 }}
        >
          {/* Filo superior aurora */}
          <div
            aria-hidden
            className="h-[2px] w-full shrink-0 bg-gradient-to-r from-[#9FE870] via-[#6FE6D6] to-[#C9A8FF] opacity-80 shadow-[0_0_14px_rgba(111,230,214,0.55)]"
          />

          <div className="p-4 space-y-4">
            {/* Cabecera */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 flex items-center justify-center">
                  <Mic className="w-5 h-5 text-fuchsia-300" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-white">Control directo</div>
                  <div className="text-[11px] text-white/50">Astraura (Freefall)</div>
                </div>
              </div>
              <button
                onClick={onClose}
                aria-label="Cerrar control directo"
                className="text-white/40 hover:text-white transition cursor-pointer p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Estado: ESCUCHANDO */}
            <div
              className={cn(
                "flex items-center gap-3 rounded-xl border p-3 transition-colors",
                escuchando
                  ? "border-cyan-400/30 bg-cyan-500/10"
                  : "border-white/10 bg-white/[0.03]",
              )}
            >
              <div
                className={cn(
                  "w-8 h-8 rounded-lg flex items-center justify-center",
                  escuchando
                    ? "bg-cyan-500/20 text-cyan-300 animate-pulse"
                    : "bg-white/5 text-white/40",
                )}
              >
                <Mic className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">Escuchando</div>
                <div className="text-[11px] text-white/60">
                  {escuchando ? "Aurora procesa tu voz en tiempo real" : "Micrófono inactivo"}
                </div>
              </div>
              <div
                className={cn(
                  "w-2 h-2 rounded-full",
                  escuchando ? "bg-cyan-400 animate-pulse" : "bg-white/20",
                )}
              />
            </div>

            {/* Compañero visible */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-fuchsia-500/20 to-cyan-500/20 flex items-center justify-center">
                  <User className="w-4 h-4 text-fuchsia-300" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-white">Compañero visible</div>
                  <div className="text-[11px] text-white/60">Se muestra dónde va a actuar Astraura</div>
                </div>
              </div>
            </div>

            {/* Modo actual */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium text-white/60 uppercase tracking-wide">
                <span>Modo</span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase"
                  style={{ background: `color-mix(in srgb, ${modoActual.color} 20%, transparent)`, color: modoActual.color }}
                >
                  {modoActual.label}
                </span>
              </div>
              <div
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                style={{
                  borderColor: `color-mix(in srgb, ${modoActual.color} 30%, transparent)`,
                  boxShadow: `0 0 16px color-mix(in srgb, ${modoActual.color} 15%, transparent)`,
                }}
              >
                <div className="flex items-center gap-3">
                  <modoActual.icon className="w-5 h-5" style={{ color: modoActual.color }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-white" style={{ color: modoActual.color }}>
                      {modoActual.label}
                    </div>
                    <div className="text-[11px] text-white/60">{modoActual.desc}</div>
                  </div>
                </div>
                <div className="mt-2 text-[11px] text-white/40">Primera vez: arranca en «ensayo»</div>
              </div>
            </div>

            {/* Destino */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium text-white/60 uppercase tracking-wide">
                <span>Destino</span>
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase"
                  style={{ background: `color-mix(in srgb, ${destinoActual.color} 20%, transparent)`, color: destinoActual.color }}
                >
                  {destinoActual.label}
                </span>
              </div>
              <div
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                style={{
                  borderColor: `color-mix(in srgb, ${destinoActual.color} 30%, transparent)`,
                  boxShadow: `0 0 16px color-mix(in srgb, ${destinoActual.color} 15%, transparent)`,
                }}
              >
                <div className="flex items-center gap-3">
                  <destinoActual.icon className="w-5 h-5" style={{ color: destinoActual.color }} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-white" style={{ color: destinoActual.color }}>
                      {destinoActual.label}
                    </div>
                    <div className="text-[11px] text-white/60">{destinoActual.desc}</div>
                  </div>
                </div>
                <div className="mt-2 text-[11px] text-white/40">Configurable en ajustes de Astraura</div>
              </div>
            </div>

            {/* Botón PARAR */}
            <button
              onClick={onClose}
              className={cn(
                "w-full flex items-center justify-center gap-2 rounded-xl border bg-rose-500/20 px-4 py-3",
                "border-rose-400/30 text-rose-100 hover:bg-rose-500/30",
                "transition cursor-pointer font-medium",
              )}
            >
              <Square className="w-5 h-5" />
              <span>Parar control directo</span>
            </button>

            {/* Tecla de seguridad */}
            <div className="text-center text-[10px] text-white/30 font-mono tracking-wide">
              Esc × 2 · o mueve el ratón / toca teclado → pausa inmediata
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}

export default ControlDirectoOverlay;