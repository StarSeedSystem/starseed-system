"use client";

/**
 * Hook que conecta el historial de acciones con el router de Next.js
 * y el evento de ventana `starseed:accion`.
 *
 * Registra automáticamente:
 * - Cambios de ruta (navegación)
 * - Eventos personalizados `starseed:accion` (ventanas, secciones, acciones reversibles)
 *
 * Expone: estado del historial, funciones `atras`, `deshacer`, `rehacer`.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

import {
  crearHistorialAcciones,
  registrarAccion,
  atras,
  deshacer,
  rehacer,
  obtenerEstado,
  type HistorialAcciones,
  type EstadoHistorial,
  type EntradaHistorial,
  type EntradaNavegacion,
  type EntradaVentana,
  type EntradaSeccion,
  type EntradaAccion,
} from "./historial-acciones";

export const EVENTO_ACCION = "starseed:accion";

export interface DetalleAccion {
  tipo: "navegacion" | "ventana" | "seccion" | "accion";
  etiqueta: string;
  ruta?: string;
  ventanaId?: string;
  accionVentana?: "abrir" | "cerrar";
  seccion?: string;
  deshacer?: () => unknown;
  rehacer?: () => unknown;
}

export interface UseHistorialAcciones {
  estado: EstadoHistorial;
  puedeAtras: boolean;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
  registrar: (detalle: DetalleAccion) => void;
  irAtras: () => EntradaHistorial | null;
  irDeshacer: () => unknown;
  irRehacer: () => unknown;
}

function detalleAEntrada(detalle: DetalleAccion): Omit<EntradaHistorial, "id" | "timestamp"> {
  const base = { tipo: detalle.tipo, etiqueta: detalle.etiqueta };

  switch (detalle.tipo) {
    case "navegacion": {
      const entrada: Omit<EntradaNavegacion, "id" | "timestamp"> = {
        ...base,
        tipo: "navegacion",
        ruta: detalle.ruta ?? "",
      };
      return entrada;
    }
    case "ventana": {
      const entrada: Omit<EntradaVentana, "id" | "timestamp"> = {
        ...base,
        tipo: "ventana",
        ventanaId: detalle.ventanaId ?? "",
        accionVentana: detalle.accionVentana ?? "abrir",
      };
      return entrada;
    }
    case "seccion": {
      const entrada: Omit<EntradaSeccion, "id" | "timestamp"> = {
        ...base,
        tipo: "seccion",
        seccion: detalle.seccion ?? "",
      };
      return entrada;
    }
    case "accion": {
      const entrada: Omit<EntradaAccion, "id" | "timestamp"> = {
        ...base,
        tipo: "accion",
        deshacer: detalle.deshacer!,
        rehacer: detalle.rehacer!,
      };
      return entrada;
    }
  }
}

export function useHistorialAcciones(config?: { tope?: number }): UseHistorialAcciones {
  const router = useRouter();
  const pathname = usePathname();

  const [estado, setEstado] = useState<EstadoHistorial>(() => {
    const h = crearHistorialAcciones(config);
    return obtenerEstado(h);
  });

  const historialRef = useRef<HistorialAcciones>(null);
  if (!historialRef.current) {
    historialRef.current = crearHistorialAcciones(config);
  }

  // Sincronizar estado reactivo con el historial puro
  function sincronizar() {
    setEstado(obtenerEstado(historialRef.current!));
  }

  // Registrar ruta inicial y cambios de ruta
  useEffect(() => {
    if (pathname && historialRef.current) {
      const entrada: Omit<EntradaNavegacion, "id" | "timestamp"> = {
        tipo: "navegacion",
        etiqueta: `Ir a ${pathname}`,
        ruta: pathname,
      };
      registrarAccion(historialRef.current, entrada);
      sincronizar();
    }
  }, [pathname]);

  // Escuchar eventos de acción personalizados
  useEffect(() => {
    function manejarAccion(event: CustomEvent<DetalleAccion>) {
      const detalle = event.detail;
      if (!detalle || !historialRef.current) return;

      registrarAccion(historialRef.current, detalleAEntrada(detalle));
      sincronizar();
    }

    window.addEventListener(EVENTO_ACCION, manejarAccion as EventListener);
    return () => window.removeEventListener(EVENTO_ACCION, manejarAccion as EventListener);
  }, []);

  // Funciones de control expuestas
  const registrar = useCallback((detalle: DetalleAccion) => {
    if (!historialRef.current) return;
    registrarAccion(historialRef.current, detalleAEntrada(detalle));
    sincronizar();
  }, []);

  const irAtras = useCallback(() => {
    if (!historialRef.current) return null;
    const resultado = atras(historialRef.current);
    sincronizar();

    // Si el resultado es una navegación, usar router.back()
    if (resultado && resultado.tipo === "navegacion" && "ruta" in resultado) {
      router.back();
    }
    return resultado;
  }, [router]);

  const irDeshacer = useCallback(() => {
    if (!historialRef.current) return null;
    const resultado = deshacer(historialRef.current);
    sincronizar();
    return resultado;
  }, []);

  const irRehacer = useCallback(() => {
    if (!historialRef.current) return null;
    const resultado = rehacer(historialRef.current);
    sincronizar();
    return resultado;
  }, []);

  const puedeAtras = estado.entradas.length > 1 || (estado.entradas.length === 1 && estado.entradas[0].tipo === "ventana");
  const puedeDeshacer = estado.entradas.some((e) => e.tipo === "accion" && "deshacer" in e);
  const puedeRehacer = estado.pilaRehacer.length > 0;

  return {
    estado,
    puedeAtras,
    puedeDeshacer,
    puedeRehacer,
    registrar,
    irAtras,
    irDeshacer,
    irRehacer,
  };
}