"use client";
/** Pone un estilo donde se pida y guarda la elección en la apariencia de la cuenta (EST1222B). */
import * as React from "react";
import { useAppearance } from "@/context/appearance-context";
import { CLAVE_ESTILO_WIDGET, estiloDeWidget } from "@/lib/estilos/seleccion";
import { DE_SIEMPRE, seleccionCon, type AlcanceEstilo } from "@/lib/widgets/estilos/aplicar";

export type CambiarAjustes = (patch: Record<string, unknown>) => void;

export function useAplicarEstilo({ tipo, ajustes, onAjustes, onAjustesTodos }: {
  tipo: string;
  ajustes?: Record<string, unknown> | null;
  /** Escribe en los ajustes de ESTE widget. Sin él no existe el alcance «este». */
  onAjustes?: CambiarAjustes;
  /** Escribe en los ajustes de todos los widgets del tablero (o solo los de un tipo). */
  onAjustesTodos?: (patch: Record<string, unknown>, soloTipo?: string) => void;
}) {
  const { config, updateSection } = useAppearance();
  const actual = estiloDeWidget(config.estilos, tipo, ajustes);
  const aplicar = React.useCallback((id: string | null, alcance: AlcanceEstilo) => {
    if (alcance === "este") { onAjustes?.({ [CLAVE_ESTILO_WIDGET]: id ?? DE_SIEMPRE }); return; }
    updateSection("estilos", { widgets: seleccionCon(config.estilos, alcance, tipo, id) });
    // Lo elegido a mano en un widget gana siempre: para que «todos» sea todos, se suelta.
    const soltar = { [CLAVE_ESTILO_WIDGET]: undefined };
    if (onAjustesTodos) onAjustesTodos(soltar, alcance === "tipo" ? tipo : undefined);
    else onAjustes?.(soltar);
  }, [config.estilos, onAjustes, onAjustesTodos, tipo, updateSection]);
  return { actual, aplicar };
}
