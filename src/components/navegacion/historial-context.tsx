"use client";

import { createContext, useContext, ReactNode, useEffect, useRef } from "react";
import { useHistorialAcciones } from "@/lib/navegacion";
import type { Accion } from "@/lib/navegacion";
import { conectarHistorialOS } from "@/lib/navegacion/deshacer-activo";
import { RegistroDeRutas } from "./registro-de-rutas";

/**
 * (DCK1220A) «Atrás» del dock: vuelve de verdad a la página anterior. Antes llamaba a
 * `historial.atras()`, que solo quitaba una entrada del diario y no navegaba: el botón
 * no hacía nada. El dock lo desactiva cuando no hay página anterior en la sesión.
 */
function volverAtras() {
  if (typeof window !== "undefined") window.history.back();
}

interface HistorialContextType {
  irAtras: () => void;
  deshacer: () => void;
  rehacer: () => void;
  registrarAccion: (accion: Omit<Accion, "timestamp">) => void;
}

const noop = () => {};
const noopRegistrar = (_accion: Omit<Accion, "timestamp">) => {};

const defaultContext: HistorialContextType = {
  irAtras: noop,
  deshacer: noop,
  rehacer: noop,
  registrarAccion: noopRegistrar,
};

const HistorialContext = createContext<HistorialContextType | null>(null);

export function HistorialProvider({ children }: { children: ReactNode }) {
  const { historial, deshacer, rehacer, registrarAccion } = useHistorialAcciones({ tope: 50, habilitado: true });

  // El historial del OS es el respaldo de Deshacer/Rehacer cuando ningún editor tiene nada.
  useEffect(() => {
    conectarHistorialOS(historial);
    return () => conectarHistorialOS(null);
  }, [historial]);

  const ref = useRef<HistorialContextType>({ irAtras: volverAtras, deshacer, rehacer, registrarAccion });
  useEffect(() => {
    ref.current = { irAtras: volverAtras, deshacer, rehacer, registrarAccion };
  }, [deshacer, rehacer, registrarAccion]);

  return (
    <HistorialContext.Provider value={ref.current}>
      <RegistroDeRutas historial={historial} />
      {children}
    </HistorialContext.Provider>
  );
}

export function useHistorial() {
  const context = useContext(HistorialContext);
  return context ?? defaultContext;
}
