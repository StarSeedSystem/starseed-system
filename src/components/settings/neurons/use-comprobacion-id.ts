"use client";

/**
 * (NEU1128B) Comprobación del ID único de aparato MIENTRAS SE ESCRIBE: con retardo, sin molestar.
 * «desconocido» (sin internet o migración sin aplicar) no enseña nada. Nunca cambia el valor escrito.
 */

import { useEffect, useState } from "react";
import { comprobarIdLibreEsteAparato } from "@/lib/neurons/neurons";
import { validarIdAparato, sugerenciasId, MENSAJE_OCUPADO, type EstadoComprobacion } from "@/lib/neurons/id-unico-red";

export type EstadoCampoId = "quieto" | "comprobando" | EstadoComprobacion | "invalido";

export interface ComprobacionId {
  estado: EstadoCampoId;
  mensaje: string;
  sugerencias: string[];
}

const RETARDO_MS = 450;

export function useComprobacionId(valor: string, activo = true, semilla?: string): ComprobacionId {
  const [r, setR] = useState<ComprobacionId>({ estado: "quieto", mensaje: "", sugerencias: [] });

  useEffect(() => {
    if (!activo || !valor.trim()) {
      setR({ estado: "quieto", mensaje: "", sugerencias: [] });
      return;
    }
    const v = validarIdAparato(valor);
    if (!v.ok) {
      setR({ estado: "invalido", mensaje: v.mensaje, sugerencias: [] });
      return;
    }
    let vigente = true;
    setR({ estado: "comprobando", mensaje: "Comprobando…", sugerencias: [] });
    const t = window.setTimeout(() => {
      void comprobarIdLibreEsteAparato(v.visible).then((estado) => {
        if (!vigente) return;
        if (estado === "libre") setR({ estado, mensaje: "Libre en toda la red", sugerencias: [] });
        else if (estado === "ocupado") setR({ estado, mensaje: MENSAJE_OCUPADO, sugerencias: sugerenciasId(v.visible, { semilla }) });
        else setR({ estado: "quieto", mensaje: "", sugerencias: [] });
      });
    }, RETARDO_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [valor, activo, semilla]);

  return r;
}
