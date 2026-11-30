"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Boxes, GitBranch, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// El Canvas / three.js solo puede ejecutarse en el navegador: se carga con
// ssr:false (de lo contrario el build/SSR falla). La vista del motor Ramas 4D
// es la principal; la malla anterior queda en «Vista clásica».
const Mesh = dynamic(() => import("@/components/brains/brain-mesh-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la red 3D…
    </div>
  ),
});

const Cerebros4D = dynamic(() => import("@/components/ramas4d/plantillas/cerebros-4d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo los recuerdos vivos…
    </div>
  ),
});

type Vista = "motor" | "clasica";

export default function Red3DPage() {
  const [vista, setVista] = useState<Vista>("motor");
  return (
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">Red 3D · Cerebros, servidores y datos</h1>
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
            ? "Tus cerebros como galaxias, sus carpetas como sistemas y sus recuerdos como planetas: brillan con el uso y se enfrían sin borrarse. El grafo guarda referencias, nunca contenido privado."
            : "Explora cómo se interconectan tus cerebros, servidores, almacenes de datos y baúles como un grafo 3D interactivo. Rota, haz zoom, enfoca un nodo y pide a Astraura que organice o explique tu red."}
        </p>
      </header>
      <div className="min-h-[60vh] flex-1">
        {vista === "motor" ? <Cerebros4D brainId={null} className="h-full w-full" /> : <Mesh className="h-full w-full" />}
      </div>
    </section>
  );
}
