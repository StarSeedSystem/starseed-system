"use client";

/** SEN1128 · Apunta (por sesión, local) cada ruta visitada, para que la tarjeta de error ofrezca volver a la última que funcionó. */

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { registrarRutaVisitada } from "@/lib/sistema/rutas-seguras";

export function RegistroRutas(): null {
  const ruta = usePathname();
  useEffect(() => {
    if (ruta) registrarRutaVisitada(ruta);
  }, [ruta]);
  return null;
}

export default RegistroRutas;
