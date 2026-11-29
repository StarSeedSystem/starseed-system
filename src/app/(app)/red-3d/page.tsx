"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Boxes, GitBranch, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

// El Canvas / three.js solo puede ejecutarse en el navegador, por lo que los
// componentes se cargan con ssr:false (de lo contrario el build/SSR falla).
const Cerebros4D = dynamic(() => import("@/components/ramas4d/plantillas/cerebros-4d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo la red de cerebros…
    </div>
  ),
});

const Mesh = dynamic(() => import("@/components/brains/brain-mesh-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la red 3D…
    </div>
  ),
});

export type VistaRed = "motor" | "clasica";

export interface TextoVistaRed {
  titulo: string;
  descripcion: string;
}

/** Texto de la cabecera según la vista elegida; función pura para poder probarla. */
export function textoDeVista(vista: VistaRed): TextoVistaRed {
  if (vista === "clasica") {
    return {
      titulo: "Red 3D · Cerebros, servidores y datos",
      descripcion:
        "La vista clásica dibuja cerebros, servidores, almacenes de datos y baúles como un grafo 3D interactivo. Rota, haz zoom, enfoca un nodo y pide a Astraura que organice o explique tu red.",
    };
  }
  return {
    titulo: "Red 3D · Cerebros, servidores y datos",
    descripcion:
      "El motor Ramas 4D dibuja tus cerebros como galaxias, sus carpetas como sistemas y sus recuerdos como planetas que brillan con el uso. El grafo lleva referencias, nunca contenido privado.",
  };
}

export default function Red3DPage() {
  const [vista, setVista] = useState<VistaRed>("motor");
  const texto = textoDeVista(vista);
  return (
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">{texto.titulo}</h1>
          <div
            className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
            role="group"
            aria-label="Vista de la red"
          >
            <button
              type="button"
              aria-pressed={vista === "motor"}
              onClick={() => setVista("motor")}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                vista === "motor" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Boxes className="h-3.5 w-3.5" /> Motor 4D
            </button>
            <button
              type="button"
              aria-pressed={vista === "clasica"}
              onClick={() => setVista("clasica")}
              className={cn(
                "flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                vista === "clasica" ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <GitBranch className="h-3.5 w-3.5" /> Vista clásica
            </button>
          </div>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{texto.descripcion}</p>
        <div className="mt-2">
          <Link
            href="/multiverso"
            className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent"
          >
            Abrir en el Multiverso 5D <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </header>
      <div className="min-h-[60vh] flex-1">
        {vista === "motor" ? (
          <Cerebros4D brainId={null} className="h-full w-full" />
        ) : (
          <Mesh className="h-full w-full" />
        )}
      </div>
    </section>
  );
}
