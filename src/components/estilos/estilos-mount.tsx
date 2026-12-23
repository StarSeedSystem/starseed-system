"use client";

/** Aplica el material elegido (transparencia y tonos) a todo el OS (EST1222B). Sin material no pinta nada. */

import { useMemo } from "react";
import { useAppearance } from "@/context/appearance-context";
import { cssMaterial, leerMaterial } from "@/lib/estilos/material/material";

export function EstilosMount() {
  const material = useAppearance().config.estilos?.material;
  const css = useMemo(() => cssMaterial(leerMaterial(material)), [material]);
  return css ? <style data-ss-material-propio="">{css}</style> : null;
}
