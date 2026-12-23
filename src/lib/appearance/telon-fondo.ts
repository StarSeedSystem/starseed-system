/**
 * Qué pinta el telón fijo del OS (`PerfStaticBackdrop`, z -20) según el fondo elegido.
 *
 * El telón es opaco: tapaba los fondos de color, degradado e imagen (que solo se escribían en
 * <body>, debajo de él) y dejaba el fondo vivo (z -40) a un 15 % como mucho. Regla:
 *  - color, degradado o imagen: el telón pinta el fondo elegido;
 *  - fondo vivo: el telón pasa detrás de su lienzo, que es transparente y necesita una base;
 *  - lo demás (Spline, WebGL, líquidos…): el telón de siempre.
 */
import type { CSSProperties } from "react";
import type { AppearanceConfig } from "@/context/appearance-context";

type Fondo = Pick<AppearanceConfig["background"], "type" | "value" | "overlayColor" | "overlayOpacity">;

export interface Telon {
  /** Estilo del fondo elegido, o null para el telón de siempre. */
  propio: CSSProperties | null;
  /** true si debe quedar por detrás del lienzo del fondo vivo. */
  detras: boolean;
}

export function telonDe(fondo: Fondo | undefined): Telon {
  const valor = fondo?.value;
  if (fondo && valor) {
    if (fondo.type === "solid" || fondo.type === "gradient") {
      return { propio: { background: valor }, detras: false };
    }
    if (fondo.type === "image") {
      const rgb = fondo.overlayColor === "white" ? "255, 255, 255" : "0, 0, 0";
      const velo = `rgba(${rgb}, ${fondo.overlayOpacity ?? 0})`;
      return {
        propio: {
          backgroundImage: `linear-gradient(${velo}, ${velo}), url('${valor.replace(/'/g, "%27")}')`,
          backgroundSize: "cover",
          backgroundPosition: "center",
        },
        detras: false,
      };
    }
  }
  return { propio: null, detras: fondo?.type === "living" };
}
