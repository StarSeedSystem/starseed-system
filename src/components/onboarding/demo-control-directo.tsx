"use client";

/**
 * ControlDirectoDemo — demostración del control directo de Astraura (Freefall).
 * ─────────────────────────────────────────────────────────────────────────────
 * Muestra la orbe activándose, los cuatro modos (Ensayo/Guía/Fondo/Conducir),
 * las capas de modelos (Reflejo → Decisor → Anclaje → Planificador → Enjambre),
 * la seguridad (Esc², tu entrada gana, confirmaciones), el control de otras
 * neuronas y las funciones básicas del dock. En modo reducido se queda estático.
 */

import { motion, type Transition } from "framer-motion";
import { Brain, MousePointer2, Shield, Zap, Users, Copy, RotateCcw, RotateCw, Settings, Layers } from "lucide-react";

function loop(t: Partial<Transition> = {}): Transition {
  return { duration: 3.2, repeat: Infinity, ease: "easeInOut", ...t };
}

function Stage({ children, accent }: { children: React.ReactNode; accent: string }) {
  return (
    <div
      className="relative h-28 w-full overflow-hidden rounded-2xl border border-white/10"
      style={{
        background: `radial-gradient(120% 120% at 50% 0%, color-mix(in srgb, ${accent} 12%, transparent), transparent 60%), rgba(6,10,16,0.6)`,
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.12]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.5) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
        }}
      />
      {children}
    </div>
  );
}

export function ControlDirectoDemo({ accent, reduce }: { accent: string; reduce: boolean }) {
  return (
    <Stage accent={accent}>
      <div className="absolute inset-0 grid place-items-center px-4">
        {/* Orbe central que pulsa */}
        <motion.div
          className="relative z-10 grid h-10 w-10 place-items-center rounded-full"
          style={{
            background: `radial-gradient(circle at 34% 30%, #fff, ${accent} 60%, color-mix(in srgb, ${accent} 40%, #150826) 100%)`,
            boxShadow: `0 0 20px color-mix(in srgb, ${accent} 65%, transparent)`,
          }}
          animate={reduce ? undefined : { scale: [1, 1.1, 1] }}
          transition={reduce ? undefined : loop({ duration: 2 })}
        >
          <Brain className="h-5 w-5 text-white drop-shadow-[0_0_4px_rgba(255,255,255,0.8)]" />
        </motion.div>

        {/* Anillos de pulsación que salen de la orbe */}
        {!reduce && [0, 1, 2].map((i) => (
          <motion.span
            key={i}
            className="absolute rounded-full"
            style={{ border: `1.5px solid ${accent}` }}
            initial={{ width: 40, height: 40, opacity: 0.5 }}
            animate={{ width: 100, height: 100, opacity: 0 }}
            transition={loop({ duration: 2.5, delay: i * 0.8, ease: "easeOut" })}
          />
        ))}

        {/* Cuatro modos alrededor de la orbe */}
        <motion.div
          className="absolute"
          animate={reduce ? undefined : { rotate: 360 }}
          transition={reduce ? undefined : { duration: 20, repeat: Infinity, ease: "linear" }}
        >
          {[
            { icon: Zap, label: "Ensayo", angle: 0, color: "#FFBF00" },
            { icon: MousePointer2, label: "Guía", angle: 90, color: "#39FF14" },
            { icon: Layers, label: "Fondo", angle: 180, color: "#007FFF" },
            { icon: RotateCcw, label: "Conducir", angle: 270, color: "#DC143C" },
          ].map((m, i) => {
            const rad = (m.angle * Math.PI) / 180;
            const r = 56;
            const x = Math.cos(rad) * r + 48 - 14;
            const y = Math.sin(rad) * r + 48 - 14;
            return (
              <motion.div
                key={m.label}
                className="absolute flex flex-col items-center gap-1"
                style={{ left: x, top: y }}
                initial={reduce ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.5 }}
                animate={reduce ? { opacity: 1, scale: 1 } : { opacity: 1, scale: 1 }}
                transition={reduce ? undefined : { type: "spring", stiffness: 200, damping: 18, delay: i * 0.15 }}
              >
                <span
                  className="h-7 w-7 grid place-items-center rounded-full text-white text-[10px] font-medium"
                  style={{
                    background: `color-mix(in srgb, ${m.color} 35%, rgba(10,14,20,0.9))`,
                    border: `1px solid ${m.color}`,
                    boxShadow: `0 0 10px color-mix(in srgb, ${m.color} 50%, transparent)`,
                  }}
                >
                  <m.icon className="h-3.5 w-3.5" style={{ color: m.color }} />
                </span>
                <span className="text-[9px] font-medium text-white/80 whitespace-nowrap">{m.label}</span>
              </motion.div>
            );
          })}
          {/* Anillo de órbita */}
          <span className="absolute inset-0 -left-48 -top-48 h-[104px] w-[104px] rounded-full" style={{ border: `1px dashed color-mix(in srgb, ${accent} 30%, transparent)` }} />
        </motion.div>

        {/* Capas de modelos - barra inferior */}
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
          {[
            { icon: Zap, label: "Reflejo", color: "#FFBF00", desc: "<5 ms" },
            { icon: Brain, label: "Decisor", color: "#39FF14", desc: "<100 ms" },
            { icon: MousePointer2, label: "Anclaje", color: "#007FFF", desc: "<300 ms" },
            { icon: Layers, label: "Planificador", color: "#C9A8FF", desc: "<1 s" },
            { icon: Users, label: "Enjambre", color: "#DC143C", desc: "∞" },
          ].map((c, i) => (
            <motion.div
              key={c.label}
              className="flex flex-col items-center gap-0.5"
              initial={reduce ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 }}
              animate={reduce ? { opacity: 1, y: 0 } : { opacity: 1, y: 0 }}
              transition={reduce ? undefined : { type: "spring", stiffness: 240, damping: 20, delay: i * 0.08 }}
            >
              <span
                className="h-5 w-5 grid place-items-center rounded-lg text-white/90 text-[9px]"
                style={{
                  background: `color-mix(in srgb, ${c.color} 25%, rgba(10,14,20,0.9))`,
                  border: `1px solid ${c.color}`,
                }}
              >
                <c.icon className="h-3 w-3" style={{ color: c.color }} />
              </span>
              <span className="text-[8.5px] font-medium text-white/70">{c.label}</span>
              <span className="text-[7.5px] text-white/40">{c.desc}</span>
            </motion.div>
          ))}
        </div>

        {/* Indicadores de seguridad y dock - esquina superior derecha */}
        <div className="absolute top-2 right-2 flex flex-col items-end gap-1.5">
          {/* Esc² - tu entrada gana */}
          <motion.div
            className="flex items-center gap-1.5 rounded-lg px-2 py-1"
            style={{
              background: `color-mix(in srgb, ${accent} 18%, rgba(10,14,20,0.9))`,
              border: `1px solid color-mix(in srgb, ${accent} 35%, transparent)`,
            }}
            initial={reduce ? { opacity: 1 } : { opacity: 0, x: 20 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1 }}
            transition={reduce ? undefined : { type: "spring", stiffness: 200, damping: 18, delay: 0.6 }}
          >
            <Shield className="h-3.5 w-3.5 text-emerald-300" />
            <span className="text-[9px] font-medium text-white/85">Esc² · Tu entrada gana</span>
          </motion.div>

          {/* Dock básico: Atrás, Deshacer, Rehacer, Portapapeles, Editor */}
          <motion.div
            className="flex items-center gap-1 rounded-lg px-2 py-1"
            style={{
              background: `color-mix(in srgb, ${accent} 12%, rgba(10,14,20,0.9))`,
              border: `1px solid color-mix(in srgb, ${accent} 25%, transparent)`,
            }}
            initial={reduce ? { opacity: 1 } : { opacity: 0, x: 20 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1 }}
            transition={reduce ? undefined : { type: "spring", stiffness: 200, damping: 18, delay: 0.8 }}
          >
            <RotateCcw className="h-3 w-3 text-white/60" aria-label="Atrás" />
            <RotateCcw className="h-3 w-3 text-white/60" aria-label="Deshacer" style={{ transform: "scaleX(-1)" }} />
            <RotateCw className="h-3 w-3 text-white/60" aria-label="Rehacer" />
            <Copy className="h-3 w-3 text-white/60" aria-label="Portapapeles" />
            <Settings className="h-3 w-3 text-white/60" aria-label="Editor funciones" />
          </motion.div>

          {/* Control otras neuronas */}
          <motion.div
            className="flex items-center gap-1.5 rounded-lg px-2 py-1"
            style={{
              background: `color-mix(in srgb, ${accent} 18%, rgba(10,14,20,0.9))`,
              border: `1px solid color-mix(in srgb, ${accent} 35%, transparent)`,
            }}
            initial={reduce ? { opacity: 1 } : { opacity: 0, x: 20 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1 }}
            transition={reduce ? undefined : { type: "spring", stiffness: 200, damping: 18, delay: 1.0 }}
          >
            <Users className="h-3.5 w-3.5 text-cyan-300" />
            <span className="text-[9px] font-medium text-white/85">Otras neuronas (permisos)</span>
          </motion.div>
        </div>
      </div>
    </Stage>
  );
}

export default ControlDirectoDemo;