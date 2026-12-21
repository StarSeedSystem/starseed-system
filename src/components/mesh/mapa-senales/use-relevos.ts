"use client";

/**
 * useRelevos — a qué neuronas de tu cuenta llegas por RELEVO de otra (y por cuál), según el motor de relevo de esta
 * neurona (`estadoRelevo()`, `src/lib/malla/relevo/real.ts`). Lo usa el radar 2D para los saltos: por relevo = 2.
 * Se carga perezoso (el motor no entra en el paquete de Señales si nunca hace falta) y se relee cada 5 s.
 * Sin motor arrancado, el mapa queda vacío: no se inventa ninguna ruta.
 */

import { useEffect, useState } from "react";

const VACIO: ReadonlyMap<string, string | null> = new Map();

export function useRelevos(cadaMs = 5000): ReadonlyMap<string, string | null> {
  const [relevos, setRelevos] = useState<ReadonlyMap<string, string | null>>(VACIO);
  useEffect(() => {
    let vivo = true;
    let t: ReturnType<typeof setInterval> | null = null;
    import("@/lib/malla/relevo/real")
      .then((m) => {
        if (!vivo) return;
        const leer = () => {
          try {
            const d = m.estadoRelevo().destinos;
            setRelevos((prev) => {
              const firma = d.map((x) => `${x.neurona}>${x.por ?? ""}`).sort().join(",");
              const antes = Array.from(prev.entries()).map(([n, p]) => `${n}>${p ?? ""}`).sort().join(",");
              return firma === antes ? prev : new Map(d.map((x) => [x.neurona, x.por]));
            });
          } catch {
            /* sin motor: sin relevos */
          }
        };
        leer();
        t = setInterval(leer, cadaMs);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
      if (t) clearInterval(t);
    };
  }, [cadaMs]);
  return relevos;
}
