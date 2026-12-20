"use client";

/**
 * Gancho para que un editor ponga su pila de deshacer al alcance del dock (DCK1220A).
 * Mientras el editor está montado es el «activo» (el último montado gana) y los botones
 * Deshacer/Rehacer del dock trabajan sobre él; al desmontarse vuelve el historial del OS.
 * Lo que se pasa puede cambiar en cada render: se lee siempre lo último.
 */

import { useEffect, useId, useRef } from "react";
import { avisarDeshacer, registrarPilaActiva } from "@/lib/navegacion/deshacer-activo";

export interface PilaEditor {
  etiqueta: string;
  puedeDeshacer: boolean | (() => boolean);
  puedeRehacer: boolean | (() => boolean);
  deshacer: () => void;
  rehacer: () => void;
}

const leer = (v: boolean | (() => boolean)) => (typeof v === "function" ? v() : v);

export function usePilaDeshacerActiva(pila: PilaEditor, activa = true) {
  const id = useId();
  const ref = useRef(pila);
  ref.current = pila;

  useEffect(() => {
    if (!activa) return;
    return registrarPilaActiva(id, {
      get etiqueta() { return ref.current.etiqueta; },
      puedeDeshacer: () => leer(ref.current.puedeDeshacer),
      puedeRehacer: () => leer(ref.current.puedeRehacer),
      deshacer: () => ref.current.deshacer(),
      rehacer: () => ref.current.rehacer(),
    });
  }, [id, activa]);

  // El editor se repinta tras cada cambio: el dock vuelve a mirar si hay algo que deshacer.
  useEffect(() => {
    if (activa) avisarDeshacer();
  });
}
