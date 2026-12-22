"use client";

import * as React from "react";
import { getAuroraBridge } from "@/lib/aurora/open-aurora";
import { derivarEstado, type EstadoAsistente } from "@/lib/widgets/astraura/estado-forma";

export interface EstadoVivo {
  estado: EstadoAsistente;
  voz: boolean;
  /** El aparato tiene voz pero está apagada: se puede encender desde el widget. */
  vozApagada: boolean;
  /** Lo que va oyendo mientras hablas. */
  oyendo: string;
  escuchar: () => void;
  callar: () => void;
  encenderVoz: () => void;
}

export function useEstadoAstraura(
  visible: boolean,
  ultimaMs: number | null
): EstadoVivo {
  const [estado, setEstado] = React.useState<EstadoAsistente>("calma");
  const [voz, setVoz] = React.useState(false);
  const [vozApagada, setVozApagada] = React.useState(false);
  const [oyendo, setOyendo] = React.useState("");

  React.useEffect(() => {
    if (!visible) return;

    let desuscribir: (() => void) | undefined;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    let vivo = true;

    const leer = () => {
      const puente = getAuroraBridge();
      if (!puente || !vivo) return;

      try {
        const snapshot = puente.getState?.();
        if (!snapshot || !vivo) return;

        setVoz(!!snapshot.supported && !!snapshot.enabled);
        setVozApagada(!!snapshot.supported && !snapshot.enabled);
        setOyendo(snapshot.listening ? (snapshot.interim || "").trim() : "");
        setEstado(derivarEstado(snapshot, ultimaMs, Date.now()));
      } catch {
        if (vivo) setEstado("error");
      }
    };

    const conectar = () => {
      if (!vivo) return;
      const puente = getAuroraBridge();
      if (puente?.subscribe) {
        leer();
        desuscribir = puente.subscribe(leer);
        return;
      }
      temporizador = setTimeout(conectar, 5000);
    };

    conectar();

    return () => {
      vivo = false;
      desuscribir?.();
      if (temporizador) clearTimeout(temporizador);
    };
  }, [visible, ultimaMs]);

  const escuchar = React.useCallback(() => {
    try {
      getAuroraBridge()?.start?.();
    } catch {
      // sin voz
    }
  }, []);

  const callar = React.useCallback(() => {
    try {
      getAuroraBridge()?.stop?.();
    } catch {
      // sin voz
    }
  }, []);

  const encenderVoz = React.useCallback(() => {
    try {
      getAuroraBridge()?.setEnabled?.(true);
    } catch {
      // sin voz
    }
  }, []);

  return { estado, voz, vozApagada, oyendo, escuchar, callar, encenderVoz };
}