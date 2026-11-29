"use client";

/**
 * Garantiza que la selección SIEMPRE se vea (SEL1128).
 *
 * El tema y el lienzo de diseño escriben `--selection-background` / `--selection-foreground`
 * con lo que elija el usuario. Aquí se validan contra el fondo real de la página (contraste
 * >= 3:1 de la marca y >= 4.5:1 del texto) y se publican en `--ss-selection-bg` / `-fg`, que
 * son las que leen `::selection` en globals.css y mando-cristal.css. Si el valor está vacío,
 * es transparente o casi igual al fondo, se usa el color por defecto del tema (claro u oscuro).
 * Se reevalúa al cambiar `class` o `style` del <html> (tema, apariencia, cristal).
 */
import { useEffect } from "react";
import {
  componerSobre,
  FONDO_REFERENCIA,
  leerColor,
  resolverSeleccion,
  type Rgb,
} from "@/lib/seleccion/validar-color";

function fondoDePagina(oscuro: boolean): Rgb {
  const ref = oscuro ? FONDO_REFERENCIA.oscuro : FONDO_REFERENCIA.claro;
  try {
    const c = leerColor(getComputedStyle(document.body).backgroundColor);
    if (c && c.a > 0) return componerSobre(c, ref);
  } catch {
    /* sin fondo medible: el de referencia */
  }
  return ref;
}

export function aplicarSeleccionVisible(raiz: HTMLElement = document.documentElement): void {
  const estilo = getComputedStyle(raiz);
  const oscuro = raiz.classList.contains("dark");
  const r = resolverSeleccion(
    estilo.getPropertyValue("--selection-background"),
    estilo.getPropertyValue("--selection-foreground"),
    oscuro,
    fondoDePagina(oscuro),
  );
  if (raiz.style.getPropertyValue("--ss-selection-bg") !== r.fondo) raiz.style.setProperty("--ss-selection-bg", r.fondo);
  if (raiz.style.getPropertyValue("--ss-selection-fg") !== r.texto) raiz.style.setProperty("--ss-selection-fg", r.texto);
}

export function MarcaSeleccionVisible(): null {
  useEffect(() => {
    const raiz = document.documentElement;
    let marco = 0;
    const revisar = () => {
      cancelAnimationFrame(marco);
      marco = requestAnimationFrame(() => aplicarSeleccionVisible(raiz));
    };
    aplicarSeleccionVisible(raiz);
    const observador = new MutationObserver(revisar);
    observador.observe(raiz, { attributes: true, attributeFilter: ["class", "style"] });
    return () => {
      cancelAnimationFrame(marco);
      observador.disconnect();
    };
  }, []);
  return null;
}
