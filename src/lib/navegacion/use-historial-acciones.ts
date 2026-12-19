"use client";

import { useEffect, useRef, useCallback } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  crearHistorialAcciones,
  type HistorialAcciones,
  type Accion,
  type EntradaHistorial,
} from "./historial-acciones";

export interface ConfigHook {
  tope?: number;
  habilitado?: boolean;
}

export interface UseHistorialAccionesRetorno {
  historial: HistorialAcciones;
  registrarAccion: (accion: Omit<Accion, "timestamp">) => void;
  irAtras: () => EntradaHistorial | null;
  deshacer: () => void;
  rehacer: () => void;
}

export function useHistorialAcciones(
  config: ConfigHook = {}
): UseHistorialAccionesRetorno {
  const { tope = 50, habilitado = true } = config;
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const historialRef = useRef<HistorialAcciones | null>(null);
  const ultimaRutaRef = useRef<string>("");
  const inicializadoRef = useRef(false);

  if (!historialRef.current) {
    historialRef.current = crearHistorialAcciones({ tope });
  }

  const historial = historialRef.current;

  const registrarAccion = useCallback(
    (accion: Omit<Accion, "timestamp">) => {
      if (!habilitado) return;
      historial.registrar(accion);
    },
    [historial, habilitado]
  );

  const irAtras = useCallback(() => {
    if (!habilitado) return null;
    return historial.atras();
  }, [historial, habilitado]);

  const deshacer = useCallback(() => {
    if (!habilitado) return;
    historial.deshacer();
  }, [historial, habilitado]);

  const rehacer = useCallback(() => {
    if (!habilitado) return;
    historial.rehacer();
  }, [historial, habilitado]);

  useEffect(() => {
    if (!habilitado) return;

    const rutaCompleta = pathname + (searchParams?.toString() ? `?${searchParams.toString()}` : "");

    if (!inicializadoRef.current) {
      inicializadoRef.current = true;
      ultimaRutaRef.current = rutaCompleta;
      historial.registrar({
        tipo: "ruta",
        etiqueta: pathname === "/" ? "Inicio" : pathname,
        datos: { ruta: rutaCompleta },
      });
      return;
    }

    if (rutaCompleta !== ultimaRutaRef.current) {
      historial.registrar({
        tipo: "ruta",
        etiqueta: pathname === "/" ? "Inicio" : pathname,
        datos: { ruta: rutaCompleta },
      });
      ultimaRutaRef.current = rutaCompleta;
    }
  }, [pathname, searchParams, historial, habilitado]);

  useEffect(() => {
    if (!habilitado) return;

    function manejarAccionVentana(event: CustomEvent) {
      const { tipo, etiqueta, datos, deshacer, rehacer } = event.detail;

      if (tipo === "ventana" || tipo === "seccion" || tipo === "accion") {
        historial.registrar({
          tipo,
          etiqueta,
          datos: datos ?? {},
          ...(deshacer ? { deshacer } : {}),
          ...(rehacer ? { rehacer } : {}),
        });
      }
    }

    window.addEventListener("starseed:accion", manejarAccionVentana as EventListener);

    return () => {
      window.removeEventListener("starseed:accion", manejarAccionVentana as EventListener);
    };
  }, [historial, habilitado]);

  return {
    historial,
    registrarAccion,
    irAtras,
    deshacer,
    rehacer,
  };
}

export function emitirAccionVentana(
  accion: Omit<Accion, "timestamp"> & { tipo: "ventana" | "seccion" | "accion" }
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("starseed:accion", { detail: accion }));
}
