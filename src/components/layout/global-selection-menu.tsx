"use client";

/**
 * SEL1128A · Menú de selección antiguo, retirado.
 *
 * El sistema tiene UN único menú de selección, montado globalmente por
 * `SystemSelectionProvider` (raíz del layout). Este componente se conserva solo
 * para no romper los imports históricos de `(app)/app-providers.tsx`; no pinta
 * nada, para no duplicar botones ni robar la selección.
 */
export function GlobalSelectionMenu() {
    return null;
}
