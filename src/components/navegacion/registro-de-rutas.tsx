"use client";

import { Suspense, useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { HistorialAcciones } from "@/lib/navegacion";

function Registro({ historial }: { historial: Pick<HistorialAcciones, "registrar"> }) {
  const pathname = usePathname();
  const busqueda = useSearchParams()?.toString() ?? "";
  const ultima = useRef<string | null>(null);

  useEffect(() => {
    const ruta = pathname + (busqueda ? `?${busqueda}` : "");
    if (ruta === ultima.current) return;
    ultima.current = ruta;
    historial.registrar({
      tipo: "ruta",
      etiqueta: pathname === "/" ? "Inicio" : pathname,
      datos: { ruta },
    });
  }, [pathname, busqueda, historial]);

  return null;
}

/**
 * Apunta en el historial cada ruta que se visita.
 *
 * (SUP1219E) `useSearchParams()` obliga a un límite de Suspense: sin él, Next no puede prerenderizar ninguna página
 * que lo tenga por encima («useSearchParams() should be wrapped in a suspense boundary at page "/404"») y el build de
 * producción muere. El historial envuelve el layout raíz entero, así que aquí va aparte, con el suyo, y no pinta nada.
 */
export function RegistroDeRutas({ historial }: { historial: Pick<HistorialAcciones, "registrar"> }) {
  return (
    <Suspense fallback={null}>
      <Registro historial={historial} />
    </Suspense>
  );
}
