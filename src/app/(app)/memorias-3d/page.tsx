"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Boxes, GitBranch, Loader2 } from "lucide-react";
import CerebroAliasBanner from "@/components/cerebro/cerebro-alias-banner";
import { cn } from "@/lib/utils";

// El Canvas / three.js solo puede ejecutarse en el navegador: se carga con
// ssr:false. La vista del motor Ramas 4D es la principal; el mapa anterior
// queda en «Vista clásica».
const Mesh = dynamic(
  () => import("@/components/exocortex/memory-mesh-3d").then((m) => m.MemoryMesh3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
        <Loader2 className="h-5 w-5 animate-spin" /> Preparando el mapa 3D…
      </div>
    ),
  },
);

const Cerebros4D = dynamic(() => import("@/components/ramas4d/plantillas/cerebros-4d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo los recuerdos vivos…
    </div>
  ),
});

type Vista = "motor" | "clasica";

export default function Memorias3DPage() {
  const [vista, setVista] = useState<Vista>("motor");
  return (
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">Mapa 3D de memorias</h1>
          <div className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1">
            <button
              type="button"
              onClick={() => setVista("motor")}
              aria-pressed={vista === "motor"}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                vista === "motor" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Boxes className="h-3.5 w-3.5" /> Ramas 4D
            </button>
            <button
              type="button"
              onClick={() => setVista("clasica")}
              aria-pressed={vista === "clasica"}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                vista === "clasica" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <GitBranch className="h-3.5 w-3.5" /> Vista clásica
            </button>
            <Link
              href="/multiverso"
              className="flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Abrir en el Multiverso 5D <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {vista === "motor"
            ? "Tus baúles, carpetas y memorias como recuerdos vivos en 4D: se acercan cuando se usan juntos y se enfrían sin desaparecer. Solo se ven los recuerdos que ya puedes ver."
            : "Explora tus baúles, memorias y conexiones como un grafo 3D interactivo. Rota, haz zoom, cambia de vista y pide a Astraura que te ayude a organizarlo."}
        </p>
        {/* Alias → pilar Memoria de Cerebros, vista 3D (mismo componente compartido). */}
        <div className="mt-3">
          <CerebroAliasBanner view="3d" />
        </div>
      </header>
      <div className="min-h-[60vh] flex-1">
        {vista === "motor" ? <Cerebros4D brainId={null} className="h-full w-full" /> : <Mesh className="h-full w-full" />}
      </div>
    </section>
  );
}
