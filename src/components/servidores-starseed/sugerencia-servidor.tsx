"use client";

import Link from "next/link";
import { Cloud } from "lucide-react";
import { casoPorId } from "@/lib/servidores-starseed/casos";

/** Aviso corto donde un servidor podría ayudar (SEM1224): primero la opción gratis, y un enlace al caso con sus capas. */
export function SugerenciaServidor({ caso }: { caso: string }) {
  const c = casoPorId(caso);
  if (!c) return null;
  return (
    <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
      <Cloud className="mt-0.5 size-4 shrink-0 text-sky-300" aria-hidden />
      <span>{c.titulo}. Gratis: {c.gratis[0].toLowerCase()}{c.gratis.slice(1)} <Link href={`/servidores-starseed?pestana=casos&caso=${c.id}`} className="inline-block cursor-pointer py-1 font-medium text-foreground underline underline-offset-2">También en un servidor StarSeed, opcional</Link></span>
    </p>
  );
}
