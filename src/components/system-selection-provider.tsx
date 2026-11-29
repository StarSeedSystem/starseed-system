"use client";

/**
 * Monta el menú ÚNICO de selección de texto del sistema (SEL1128).
 * Antes este proveedor traía su propio menú (Leer / Al chat / Copiar) y convivía con otros dos
 * (global-selection-menu y text-selection-toolbar), que se pisaban. Ahora los tres son uno:
 * `components/seleccion/menu-seleccion-sistema.tsx`. El proveedor se queda porque el layout raíz
 * lo envuelve y así el menú vive en TODAS las rutas.
 */
import type { ReactNode } from "react";
import { MenuSeleccionSistema } from "@/components/seleccion/menu-seleccion-sistema";

export function SystemSelectionProvider({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <MenuSeleccionSistema />
    </>
  );
}
