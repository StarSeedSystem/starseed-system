"use client";

/**
 * SEL1128A · Barra de selección antigua, retirada.
 *
 * Convive con `GlobalSelectionMenu` y con `SystemSelectionProvider` en el
 * layout; tener tres menús abiertos a la vez era parte del problema (se tapaban
 * y competían por la selección). El menú único vive en
 * `SystemSelectionProvider`; este componente se conserva como no-op para los
 * imports históricos.
 */
export function TextSelectionToolbar() {
    return null;
}
