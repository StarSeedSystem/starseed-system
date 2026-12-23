"use client";
/** Estilo que envuelve al widget que se está pintando (EST1222B). `null` = el diseño de siempre. */
import { createContext, useContext } from "react";
import { disenoInterior } from "@/lib/widgets/estilos/catalogo";
import type { EstiloWidget } from "@/lib/widgets/estilos/modelo";

export interface ContextoEstilo {
  /** Tipo de widget (`CLOCK_DATE`…). */
  tipo: string;
  estilo: EstiloWidget | null;
  ajustes: Record<string, unknown> | null;
  acento: string | null;
  acento2: string | null;
}

export const EstiloWidgetContexto = createContext<ContextoEstilo | null>(null);

export const useEstiloWidget = (): ContextoEstilo | null => useContext(EstiloWidgetContexto);

/** Diseño interior que toca: el elegido en el widget › el que propone el estilo › `null` (el de siempre). */
export function useDisenoInterior(tipo: string): string | null {
  const c = useContext(EstiloWidgetContexto);
  return disenoInterior(tipo, c?.ajustes, c?.estilo ?? null);
}

/** Vista previa: el estilo que se está probando o editando manda sobre la selección guardada. */
export const EstiloEnPrueba = createContext<EstiloWidget | null>(null);
