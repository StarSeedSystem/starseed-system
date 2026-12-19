"use client";

import { useCallback, useState } from "react";
import { useAurora } from "./aurora-provider";
import { Button } from "@/lib/design/button";

type ModoControlDirecto = "ensayo" | "guia" | "segundo-plano" | "conducir";

interface ControlDirectoOverlayProps {
  abierta: boolean;
  toggle: () => void;
  cerrar: () => void;
  modo: ModoControlDirecto;
  setModo: (m: ModoControlDirecto) => void;
  destino: string;
  setDestino: (d: string) => void;
}

export function ControlDirectoOverlay({ abierta, toggle, cerrar, modo, setModo, destino, setDestino }: ControlDirectoOverlayProps) {
  const { speaking, listening, engaged, actionStatus, capabilities } = useAurora() || {};

  const voiceMode = capabilities?.voiceMode;

  return (
    <div
      className="fixed inset-0 z-[50] flex items-center justify-center pointer-events-none"
      style={{
        background: "rgba(0,0,0,0.7)",
      }}
    >
      <div
        className="fixed z-[51] rounded-2xl border-2 border-white/20 bg-black/60 p-6 max-w-sm w-full backdrop-blur-md text-left"
        style={{ pointerEvents: "auto" }}
      >
        <h2 className="text-xl font-bold text-white mb-4">Control Directo de Astraura</h2>

        <div className="space-y-3 mb-4">
          <div>
            <span className="text-sm text-white/60">Modo:</span>
            <span className="font-medium text-white">
              {modo === "ensayo"
                ? "Ensayo (planea, no toca)"
                : modo === "guia"
                  ? "Guía (señala, no actúa)"
                  : modo === "segundo-plano"
                    ? "Segundo plano (actúa en otra app)"
                    : "Conducir (ratón/teclado reales)"}
            </span>
          </div>

          <div>
            <span className="text-sm text-white/60">Destino:</span>
            <span className="font-medium text-white" id="control-directo-destino">{destino || "—"}</span>
          </div>

          {voiceMode && (
            <div>
              <span className="text-sm text-white/60">Voz:</span>
              <span className="font-medium text-white">
                {voiceMode === "full" ? "Completa" : voiceMode === "tts-only" ? "Solo TTS" : "Solo texto"}
              </span>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <button
            onClick={cerrar}
            className="w-full py-2 rounded-md border border-white/30 bg-white/10 text-white hover:bg-white/20 transition cursor-pointer text-sm"
            title="Detener control directo"
          >
            Detener (Esc × 2)
          </button>

          {abierta && (
            <button
              onClick={toggle}
              className="w-full py-2 rounded-md border border-white/30 bg-white/10 text-white hover:bg-white/20 transition cursor-pointer text-sm"
              title="Volver al menú Trinity"
            >
              Menú Trinity
            </button>
          )}
        </div>

        <p className="text-xs text-white/40 mt-4">
          Pulsar = activar/desactivar · Mantener = menú Trinity · Esc × 2 = detener
        </p>
      </div>
    </div>
  );
}