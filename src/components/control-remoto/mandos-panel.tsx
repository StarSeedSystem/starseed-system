"use client";

import { type Mando, type Via, type Boton, type AccionMando, viaPreferida } from "@/lib/control-remoto/mando-modelo";

interface MandosPanelProps {
  mandos: Mando[];
  activoId: string | null;
  onElegir: (id: string) => void;
  onPulsar: (mandoId: string, botonId: string) => void;
  viasDisponibles: Via[];
  vibrar?: boolean;
}

function esEje(accion: AccionMando): accion is AccionMando & { tipo: "eje" } {
  return accion.tipo === "eje";
}

function vibrarSiCorresponde(vibrar: boolean | undefined) {
  if (!vibrar) return;
  if (typeof navigator === "undefined") return;
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(10);
  }
}

export function MandosPanel({ mandos, activoId, onElegir, onPulsar, viasDisponibles, vibrar }: MandosPanelProps) {
  const mandoActivo = mandos.find((m) => m.id === activoId) ?? null;
  const hayVia = mandoActivo ? viaPreferida(mandoActivo, viasDisponibles) !== null : false;

  if (mandos.length === 0) {
    return (
      <div className="flex flex-col items-center gap-4 p-8 text-center text-white/70">
        <p className="text-base">Aún no hay mandos. Crea uno desde una plantilla.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 w-full max-w-md">
      <label htmlFor="mando-select" className="sr-only">Mando</label>
      <select
        id="mando-select"
        value={activoId ?? ""}
        onChange={(e) => onElegir(e.target.value)}
        aria-label="Mando"
        className="w-full min-h-11 cursor-pointer rounded-lg border border-white/20 bg-[#10131a]/95 px-4 py-2 text-white placeholder-white/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-cyan"
      >
        {mandos.map((m) => (
          <option key={m.id} value={m.id}>
            {m.nombre}
          </option>
        ))}
      </select>

      {mandoActivo && (
        <>
          {!hayVia && (
            <div role="status" aria-live="polite" aria-label="Este mando no tiene un medio disponible ahora." className="rounded-lg border border-amber-400/35 bg-amber-400/[0.06] px-4 py-3 text-sm text-amber-100">
              Este mando no tiene un medio disponible ahora.
            </div>
          )}

          <div
            role="group"
            aria-label={mandoActivo.nombre}
            className="grid gap-3"
            style={{ gridTemplateColumns: "repeat(auto-fill, minmax(80px, 1fr))" }}
          >
            {mandoActivo.botones.map((boton) => {
              const accion = boton.accion;
              const desactivado = !hayVia;

              if (esEje(accion)) {
                return (
                  <label
                    key={boton.id}
                    htmlFor={boton.id}
                    className="flex flex-col items-center gap-2 min-h-11"
                  >
                    <span className="text-xs text-white/70 text-center">{boton.etiqueta}</span>
                    <input
                      type="range"
                      id={boton.id}
                      min={accion.min}
                      max={accion.max}
                      step={1}
                      aria-label={`${boton.etiqueta} en ${mandoActivo.nombre}`}
                      data-boton-id={boton.id}
                      disabled={desactivado}
                      onChange={() => onPulsar(mandoActivo.id, boton.id)}
                      className="w-full h-5 cursor-pointer accent-trinity-cyan focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-cyan disabled:opacity-50 disabled:cursor-not-allowed"
                    />
                  </label>
                );
              }

              return (
                <button
                  key={boton.id}
                  type="button"
                  id={boton.id}
                  aria-label={`${boton.etiqueta} en ${mandoActivo.nombre}`}
                  data-boton-id={boton.id}
                  disabled={desactivado}
                  onClick={() => {
                    vibrarSiCorresponde(vibrar);
                    onPulsar(mandoActivo.id, boton.id);
                  }}
                  className="min-h-11 min-w-11 cursor-pointer flex flex-col items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs text-white transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-trinity-cyan disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {boton.icono && <span aria-hidden="true" className="text-lg">{boton.icono}</span>}
                  <span className="text-center leading-tight">{boton.etiqueta}</span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}