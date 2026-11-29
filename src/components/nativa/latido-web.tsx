"use client";

/*
 * LatidoWeb — (AUT1129) monta el latido de la página hacia la app nativa en TODAS las rutas (layout raíz).
 * Sin interfaz. Lógica: src/lib/nativa/latido-web.ts · lado nativo: native/src-tauri/src/vigia_web.rs.
 */

import { useEffect } from "react";
import { iniciarLatido } from "@/lib/nativa/latido-web";
import { puenteNativo } from "@/lib/nativa/puente";

export function LatidoWeb() {
  useEffect(() => {
    const puente = puenteNativo();
    return iniciarLatido({
      nativa: () => puente.disponible,
      llamar: (cmd) => puente.llamar<number>(cmd),
      cada: (fn, ms) => window.setInterval(fn, ms),
      parar: (id) => window.clearInterval(id as number),
      global: window as unknown as Record<string, unknown>,
    });
  }, []);
  return null;
}
