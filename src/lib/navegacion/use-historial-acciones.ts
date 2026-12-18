"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  HistorialAcciones,
  crearHistorialAcciones,
  registrarAccion,
  atras,
  deshacer,
  rehacer,
  obtenerEstadoActual,
  puedeAtras,
  puedeDeshacer,
  puedeRehacer,
  AccionRegistro,
} from "./historial-acciones";

export interface UseHistorialAccionesRetorno {
  historial: HistorialAcciones;
  registrar: (accion: AccionRegistro) => void;
  atras: () => Record<string, unknown> | null;
  deshacer: () => void;
  rehacer: () => void;
  obtenerEstadoActual: () => Record<string, unknown> | null;
  puedeAtras: boolean;
  puedeDeshacer: boolean;
  puedeRehacer: boolean;
}

export function useHistorialAcciones(opciones: { tope?: number } = {}): UseHistorialAccionesRetorno {
  const { tope = 100 } = opciones;
  const router = useRouter();
  const pathname = usePathname();

  const [historial, setHistorial] = useState<HistorialAcciones>(() =>
    crearHistorialAcciones({ tope })
  );

  const historialRef = useRef(historial);
  historialRef.current = historial;

  const actualizarHistorial = useCallback((nuevoHistorial: HistorialAcciones) => {
    setHistorial({ ...nuevoHistorial });
  }, []);

  // Registrar cambio de ruta automáticamente
  useEffect(() => {
    if (pathname) {
      registrarAccion(historialRef.current, {
        tipo: "navegacion",
        etiqueta: `Navegar a ${pathname}`,
        estado: { ruta: pathname },
      });
      actualizarHistorial(historialRef.current);
    }
  }, [pathname, actualizarHistorial]);

  // Escuchar eventos de ventana starseed:accion
  useEffect(() => {
    const manejarAccion = (evento: CustomEvent) => {
      const detalle = evento.detail as AccionRegistro;
      if (detalle && detalle.tipo && detalle.etiqueta && detalle.estado) {
        registrarAccion(historialRef.current, detalle);
        actualizarHistorial(historialRef.current);
      }
    };

    window.addEventListener("starseed:accion", manejarAccion as EventListener);
    return () => window.removeEventListener("starseed:accion", manejarAccion as EventListener);
  }, [actualizarHistorial]);

  const registrar = useCallback(
    (accion: AccionRegistro) => {
      registrarAccion(historialRef.current, accion);
      actualizarHistorial(historialRef.current);
    },
    [actualizarHistorial]
  );

  const irAtras = useCallback(() => {
    const estado = atras(historialRef.current);
    actualizarHistorial(historialRef.current);
    if (estado?.ruta && typeof estado.ruta === "string") {
      router.push(estado.ruta);
    }
    return estado;
  }, [router, actualizarHistorial]);

  const hacerDeshacer = useCallback(() => {
    deshacer(historialRef.current);
    actualizarHistorial(historialRef.current);
  }, [actualizarHistorial]);

  const hacerRehacer = useCallback(() => {
    rehacer(historialRef.current);
    actualizarHistorial(historialRef.current);
  }, [actualizarHistorial]);

  const obtenerEstado = useCallback(() => {
    return obtenerEstadoActual(historialRef.current);
  }, []);

  return {
    historial,
    registrar,
    atras: irAtras,
    deshacer: hacerDeshacer,
    rehacer: hacerRehacer,
    obtenerEstadoActual: obtenerEstado,
    puedeAtras: puedeAtras(historial),
    puedeDeshacer: puedeDeshacer(historial),
    puedeRehacer: puedeRehacer(historial),
  };
}
