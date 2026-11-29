"use client";

/**
 * SystemSelectionProvider — punto ÚNICO de montaje del menú de selección del OS.
 *
 * Antes este archivo pintaba su propia barra flotante (Leer · Al chat · Copiar)
 * mientras `global-selection-menu` y `text-selection-toolbar` pintaban otras dos.
 * Desde SEL1128A hay UN solo menú, `GlobalSelectionMenu`, y este provider lo
 * monta una vez en el layout raíz para que cubra todas las rutas y pantallas.
 */

import type { ReactNode } from "react";
import { GlobalSelectionMenu } from "@/components/layout/global-selection-menu";

export function SystemSelectionProvider({ children }: { children: ReactNode }) {
    return (
        <>
            {children}
            <GlobalSelectionMenu />
        </>
    );
}
