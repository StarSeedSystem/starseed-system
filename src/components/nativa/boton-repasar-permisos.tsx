"use client";

/*
 * BotonRepasarPermisos — la entrada a la ventana de permisos de esta neurona (PIN1224D). La misma en «Ajustes de mi
 * neurona» y en «Permisos de antenas». Solo existe en la app: en el navegador no hay nada que pedir y no pinta nada.
 * Abrirla solo lee los estados; nada se pide hasta que la persona lo pulsa.
 */

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { esAppNativa } from "@/lib/nativa/puente";
import { EVENTO_ABRIR_ASISTENTE } from "@/lib/nativa/permisos-inicio";

export function BotonRepasarPermisos({ className = "" }: { className?: string }) {
  // Se mira al montar: en el servidor no se sabe, y así el primer pintado coincide.
  const [enApp, setEnApp] = useState(false);
  useEffect(() => setEnApp(esAppNativa()), []);
  if (!enApp) return null;
  return (
    // `basis-52`: en un teléfono el texto ocupa su línea y el botón baja a la suya, en vez de estrecharlo.
    <div className={`flex flex-wrap items-center gap-2.5 rounded-xl border border-[#39FF14]/20 bg-[#39FF14]/[0.04] p-3 ${className}`} data-testid="repasar-permisos">
      <p className="min-w-0 flex-1 basis-52 text-[12px] leading-relaxed text-white/60">
        Todos los permisos de esta neurona, con su estado real y para qué sirve cada uno: antenas, VPN, llamadas, pantalla y control, segundo plano y archivos. Lo que omitiste se
        retoma aquí.
      </p>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_ASISTENTE))}
        className="inline-flex min-h-9 grow cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#39FF14]/40 bg-[#39FF14]/15 px-3 py-1.5 text-[12px] font-medium text-[#39FF14] transition-colors duration-200 hover:bg-[#39FF14]/25 sm:grow-0"
      >
        <ShieldCheck className="size-3.5" aria-hidden />
        Permisos de esta neurona
      </button>
    </div>
  );
}
