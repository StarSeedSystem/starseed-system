"use client";

import { useEffect } from "react";
import { HistorialAcciones } from "./historial-acciones";

export function usarHistorialAcciones(historial: HistorialAcciones) {
  useEffect(() => {
    function handleStarseedAccion(e: Event) {
      const customEvent = e as CustomEvent<{
        tipo?: "ruta" | "ventana" | "seccion" | "accion";
        etiqueta?: string;
        deshacer?: () => void;
        rehacer?: () => void;
      }>;
      if (customEvent.detail && customEvent.detail.etiqueta) {
        historial.registrar({
          tipo: customEvent.detail.tipo || "accion",
          etiqueta: customEvent.detail.etiqueta,
          deshacer: customEvent.detail.deshacer,
          rehacer: customEvent.detail.rehacer,
        });
      }
    }

    window.addEventListener("starseed:accion", handleStarseedAccion as EventListener);
    return () => {
      window.removeEventListener("starseed:accion", handleStarseedAccion as EventListener);
    };
  }, [historial]);
}
