"use client";

import { useCallback, useState } from "react";
import { motion } from "framer-motion";
import { X } from "lucide-react";

type ModoDirecto = "ensayo" | "guia" | "fondo" | "conducir";
type NivelDestino = "ver" | "controlar" | "modificar" | "administrar";

interface Props {
  abierto: boolean;
  modo: ModoDirecto;
  nivelDestino: NivelDestino;
  neuronaActiva: string;
  onCerrar: () => void;
  onParar: () => void;
}

export function ControlDirectoOverlay({abierto, modo, nivelDestino, neuronaActiva, onCerrar, onParar}: Props) {
  if (!abierto) return null;

  const modoLabels: Record<ModoDirecto, string> = {
    ensayo: "Ensayo",
    guia: "Guía",
    fondo: "Segundo plano",
    conducir: "Conducir",
  };

  const nivelLabels: Record<NivelDestino, string> = {
    ver: "Ver",
    controlar: "Controlar",
    modificar: "Modificar",
    administrar: "Administrar",
  };

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      className="fixed inset-0 z-[100] flex items-center justify-center p-8 bg-black/60 backdrop-blur-sm"
    >
      <motion.div
        className="relative bg-zinc-950/90 rounded-2xl p-6 max-w-sm w-full border border-cyan-400/20 shadow-2xl shadow-cyan/90"
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold text-white">Control Directo Astraura</h2>
          <button
            onClick={onCerrar}
            className="text-white/40 hover:text-white transition"
            aria-label="Cerrar control directo"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <span className="text-cyan-400 font-medium">Modo:</span>
            <span className="text-white">{modoLabels[modo]}</span>
          </div>
          <div>
            <span className="text-cyan-400 font-medium">Nivel de neurona:</span>
            <span className="text-white">{nivelLabels[nivelDestino]}</span>
          </div>
          <div>
            <span className="text-cyan-400 font-medium">Neurona activa:</span>
            <span className="text-white">{neuronaActiva}</span>
          </div>
        </div>

        <div className="mt-6 pt-6 border-t border-cyan-400/20">
          <button
            onClick={onParar}
            className="w-full py-3 bg-rose-500/20 text-rose-100 font-medium rounded-lg hover:bg-rose-500/30 transition cursor-pointer"
            aria-label="Parar control directo"
          >
            Detener control directo
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}