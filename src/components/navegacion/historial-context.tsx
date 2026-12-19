"use client";

import { createContext, useContext, ReactNode, useEffect, useRef } from "react";
import { useHistorialAcciones } from "@/lib/navegacion";
import type { Accion } from "@/lib/navegacion";
import { RegistroDeRutas } from "./registro-de-rutas";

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
  const { historial, irAtras, deshacer, rehacer, registrarAccion } = useHistorialAcciones({ tope: 50, habilitado: true });
  
  const ref = useRef({ 
    irAtras: () => { irAtras(); }, 
    deshacer, 
    rehacer, 
    registrarAccion 
  });
  useEffect(() => {
    ref.current = { 
      irAtras: () => { irAtras(); }, 
      deshacer, 
      rehacer, 
      registrarAccion 
    };
  }, [irAtras, deshacer, rehacer, registrarAccion]);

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
