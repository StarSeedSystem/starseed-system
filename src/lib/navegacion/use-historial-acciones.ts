// src/lib/navegacion/use-historial-acciones.ts
/**
 * HOOK DE HISTORIAL DE ACCIONES — conecta el router de Next y el evento
 * `starseed:accion` al diario puro de HistorialAcciones.
 * ═══════════════════════════════════════════════════════════════════════════
 * Uso en componentes cliente:
 *   const { atras, deshacer, rehacer, puedeDeshacer, puedeRehacer } = useHistorialAcciones();
 */

"use client";

import { useEffect, useRef, useCallback, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { HistorialAcciones, crearHistorial, type EntradaHistorial, type AccionReversible } from "./historial-acciones";

const EVENTO_ACCION = "starseed:accion";

interface DetalleAccion {
  tipo: "ruta" | "ventana" | "seccion" | "accion";
  etiqueta: string;
  ruta?: string;
  ventanaId?: string;
  accionVentana?: "abrir" | "cerrar";
  seccion?: string;
  reversible?: AccionReversible;
}

interface UseHistorialAccionesReturn {
  historial: EntradaHistorial[];
  atras: () => EntradaHistorial | null;
  deshacer: () => boolean;
  rehacer: () => boolean;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  registrar: (entrada: Omit<EntradaHistorial, "timestamp">) => void;
  limpiar: () => void;
}

export function useHistorialAcciones(maxEntradas: number = 50): UseHistorialAccionesReturn {
  const pathname = usePathname();
  const router = useRouter();
  const historialRef = useRef<HistorialAcciones>(crearHistorial({ maxEntradas }));
  const [historial, setHistorial] = useState<EntradaHistorial[]>([]);
  const [puedeDeshacer, setPuedeDeshacer] = useState(false);
  const [puedeRehacer, setPuedeRehacer] = useState(false);
  const ultimaRutaRef = useRef<string | null>(null);

  const actualizarEstado = useCallback(() => {
    const h = historialRef.current;
    setHistorial(h.obtenerTodas());
    setPuedeDeshacer(h.puedeDeshacer());
    setPuedeRehacer(h.puedeRehacer());
  }, []);

  const registrar = useCallback((entrada: Omit<EntradaHistorial, "timestamp">) => {
    historialRef.current.registrar(entrada);
    actualizarEstado();
  }, [actualizarEstado]);

  const atras = useCallback(() => {
    const resultado = historialRef.current.atras();
    actualizarEstado();
    return resultado;
  }, [actualizarEstado]);

  const deshacer = useCallback(() => {
    const resultado = historialRef.current.deshacer();
    actualizarEstado();
    return resultado;
  }, [actualizarEstado]);

  const rehacer = useCallback(() => {
    const resultado = historialRef.current.rehacer();
    actualizarEstado();
    return resultado;
  }, [actualizarEstado]);

  const limpiar = useCallback(() => {
    historialRef.current.limpiar();
    actualizarEstado();
  }, [actualizarEstado]);

  useEffect(() => {
    if (pathname && pathname !== ultimaRutaRef.current) {
      historialRef.current.registrar({
        tipo: "ruta",
        etiqueta: pathname,
        ruta: pathname,
      });
      ultimaRutaRef.current = pathname;
      actualizarEstado();
    }
  }, [pathname, actualizarEstado]);

  useEffect(() => {
    const manejarAccion = (event: CustomEvent<DetalleAccion>) => {
      const { tipo, etiqueta, ...resto } = event.detail;

      switch (tipo) {
        case "ruta": {
          if (resto.ruta) {
            historialRef.current.registrar({
              tipo: "ruta",
              etiqueta,
              ruta: resto.ruta,
            });
          }
          break;
        }
        case "ventana": {
          if (resto.ventanaId && resto.accionVentana) {
            historialRef.current.registrar({
              tipo: "ventana",
              etiqueta,
              ventanaId: resto.ventanaId,
              accion: resto.accionVentana,
            });
          }
          break;
        }
        case "seccion": {
          if (resto.seccion) {
            historialRef.current.registrar({
              tipo: "seccion",
              etiqueta,
              seccion: resto.seccion,
            });
          }
          break;
        }
        case "accion": {
          if (resto.reversible) {
            historialRef.current.registrar({
              tipo: "accion",
              etiqueta,
              reversible: resto.reversible,
            });
          }
          break;
        }
      }
      actualizarEstado();
    };

    window.addEventListener(EVENTO_ACCION, manejarAccion as EventListener);
    return () => window.removeEventListener(EVENTO_ACCION, manejarAccion as EventListener);
  }, [actualizarEstado]);

  return {
    historial,
    atras,
    deshacer,
    rehacer,
    puedeDeshacer,
    puedeRehacer,
    registrar,
    limpiar,
  };
}

export function emitirAccion(detalle: DetalleAccion): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENTO_ACCION, { detail: detalle }));
  }
}

export { EVENTO_ACCION };