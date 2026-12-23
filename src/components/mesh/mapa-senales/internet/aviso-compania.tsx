"use client";

/** DSM1222L · Aviso antes de compartir internet. Se lee una vez y no bloquea nada.
 * Contrato: `architecture/dataslayer-internet-multicapa-1222.md` §4. */
import { useState, useSyncExternalStore } from "react";

const CLAVE_LEIDO = "starseed.internet-gratuito.aviso-compania.v1";

const sinSuscripcion = () => () => {};
const yaLeido = (): boolean => {
  try {
    return window.localStorage.getItem(CLAVE_LEIDO) === "1";
  } catch {
    return false;
  }
};
// En el servidor no se sabe si ya se leyó: no se pinta, para que no parpadee.
const enServidor = () => true;

export function AvisoCompania() {
  const leidoAntes = useSyncExternalStore(sinSuscripcion, yaLeido, enServidor);
  const [cerrado, setCerrado] = useState(false);
  if (leidoAntes || cerrado) return null;

  const entendido = () => {
    try {
      window.localStorage.setItem(CLAVE_LEIDO, "1");
    } catch {
      // Sin almacenamiento el aviso se cierra ahora y vuelve la próxima vez.
    }
    setCerrado(true);
  };

  return (
    <div role="note" aria-label="Aviso sobre tu compañía" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300/25 bg-amber-400/[0.06] px-2.5 py-2">
      <p className="min-w-0 flex-1 text-[11px] text-amber-100/90">
        Algunas compañías prohíben compartir o revender la conexión: mira tu contrato. StarSeed no cobra ni revende.
      </p>
      <button type="button" onClick={entendido} className="cursor-pointer rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white transition-colors duration-200 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300">
        Entendido
      </button>
    </div>
  );
}
