"use client";

import Link from "next/link";
import { ArrowRight, Cloud } from "lucide-react";
import { useCuentaStarseed } from "@/lib/servidores-starseed/cuenta";
import { NO_DISPONIBLE } from "@/lib/servidores-starseed/interruptores";
import { enSemillas } from "@/lib/servidores-starseed/tarifas";

/** Acceso desde «Servidores» y «Almacenes»: informa, no vende. */
export function EnlaceServidoresStarseed({ titulo }: { titulo: string }) {
  const cuenta = useCuentaStarseed();
  const texto = cuenta.estado === "lista" ? `Tienes ${enSemillas(cuenta.cartera.saldo)}${cuenta.cartera.prueba ? " de prueba" : ""}.` : `${NO_DISPONIBLE} Puedes probar el simulador.`;
  return (
    <Link href="/servidores-starseed" className="flex min-h-14 cursor-pointer items-center gap-3 rounded-2xl border border-border/60 bg-card/50 p-4 transition-colors duration-150 hover:bg-foreground/10">
      <Cloud className="size-5 shrink-0 text-sky-300" aria-hidden />
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-foreground">{titulo}</span><span className="block text-xs text-muted-foreground">{texto}</span></span>
      <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}
