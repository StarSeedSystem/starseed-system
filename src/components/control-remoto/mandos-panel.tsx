"use client";

import { useEffect, useState } from "react";
import { type Mando } from "@/lib/control-remoto/mando-modelo";
import { type Boton } from "@/lib/control-remoto/mando-modelo";

export type TipoBoton = "ir" | "comando" | "eje" | "tecla";

export interface Via {
  medio: string;
  disponible: boolean;
}

export interface MandosPanelProps {
  mandos: Mando[];
  activoId: string | null;
  onElegir: (id: string) => void;
  onPulsar: (mandoId: string, botonId: string) => void;
  viasDisponibles: Via[];
  vibrar?: boolean;
}

function obtenerViaMando(mando: Mando, viasDisponibles: Via[]): Via | undefined {
  return viasDisponibles.find((v) => v.medio === mando.id);
}

function tieneViaDisponible(mando: Mando, viasDisponibles: Via[]): boolean {
  return obtenerViaMando(mando, viasDisponibles)?.disponible ?? false;
}

export function MandosPanel({
  mandos,
  activoId,
  onElegir,
  onPulsar,
  viasDisponibles,
  vibrar = false,
}: MandosPanelProps) {
  const [vibrarGuardado, setVibrarGuardado] = useState(false);

  useEffect(() => {
    if (typeof navigator !== "undefined" && vibrar && navigator.vibrate) {
      const vibra = () => navigator.vibrate(10);
      setVibrarGuardado(true);
      vibra();
    }
  }, [vibrar]);

  if (mandos.length === 0) {
    return (
      <p className="text-white/60 min-h-11 min-w-11">Aún no hay mandos. Crea uno desde una plantilla.</p>
    );
  }

  const mandoActivo = mandos.find((m) => m.id === activoId);

  if (!mandoActivo) {
    return null;
  }

  const viaMando = obtenerViaMando(mandoActivo, viasDisponibles);
  const tieneVia = tieneViaDisponible(mandoActivo, viasDisponibles);

  function manejarPulsar(boton: Boton) {
    if (boton.tipo === "eje") {
      const input = document.createElement("input");
      input.type = "range";
      input.value = "0";
      input.min = "-100";
      input.max = "100";
      input.ariaLabel = boton.etiqueta;
      input.addEventListener("change", () => {
        onPulsar(mandoActivo.id, boton.id);
      });
      document.body.appendChild(input);
      input.focus();
      input.dispatchEvent(new Event("change"));
      document.body.removeChild(input);
    } else {
      onPulsar(mandoActivo.id, boton.id);
      if (vibrarGuardado && typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate(10);
      }
    }
  }

  function renderBotones(boton: Boton) {
    if (boton.tipo === "eje") {
      return (
        <input
          type="range"
          min="-100"
          max="100"
          aria-label={boton.etiqueta + " en " + mandoActivo.nombre}
          data-boton-id={boton.id}
          className="min-h-11 min-w-11 cursor-pointer"
          onChange={(e) => onPulsar(mandoActivo.id, boton.id)}
        />
      );
    }

    const disabled = !tieneVia ? true : undefined;
    const ariaLabel = `${boton.etiqueta} en ${mandoActivo.nombre}`;

    return (
      <button
        key={boton.id}
        className="min-h-11 min-w-11 cursor-pointer"
        aria-label={ariaLabel}
        data-boton-id={boton.id}
        onClick={() => manejarPulsar(boton)}
        disabled={disabled}
      >
        {boton.etiqueta}
      </button>
    );
  }

  const botones = mandoActivo.botones.map(renderBotones);

  return (
    <div className="space-y-4">
      <select
        aria-label="Mando"
        value={activoId ?? ""}
        onChange={(e) => onElegir(e.target.value)}
        className="min-h-11 min-w-11 cursor-pointer rounded-lg border border-white/15 bg-black/40 px-3 text-[13px] text-white focus:border-sky-400/70 focus:outline-none"
      >
        {mandos.map((mando) => (
          <option key={mando.id} value={mando.id}>
            {mando.nombre}
          </option>
        ))}
      </select>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {botones}
      </div>

      {!tieneVia && (
        <div role="status" className="text-white/60 text-[12px]">
          Este mando no tiene un medio disponible ahora.
        </div>
      )}
    </div>
  );
}

export default MandosPanel;