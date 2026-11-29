"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Boxes, GitBranch, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import CerebroAliasBanner from "@/components/cerebro/cerebro-alias-banner";

// El Canvas / three.js solo puede ejecutarse en el navegador, por lo que los
// componentes se cargan con ssr:false (de lo contrario el build/SSR falla).
const Cerebros4D = dynamic(() => import("@/components/ramas4d/plantillas/cerebros-4d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo los recuerdos vivos…
    </div>
  ),
});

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

export type VistaMemorias = "motor" | "clasica";

export interface TextoVistaMemorias {
  titulo: string;
  descripcion: string;
}

/** Texto de la cabecera según la vista elegida; función pura para poder probarla. */
export function textoDeVista(vista: VistaMemorias): TextoVistaMemorias {
  if (vista === "clasica") {
    return {
      titulo: "Mapa 3D de memorias",
      descripcion:
        "La vista clásica muestra tus baúles, memorias y conexiones como un grafo 3D interactivo. Rota, haz zoom, cambia de vista y pide a Astraura que te ayude a organizarlo.",
    };
  }
  return {
    titulo: "Mapa 3D de memorias",
    descripcion:
      "El motor Ramas 4D convierte tus cerebros en galaxias y tus recuerdos en planetas vivos: brillan con el uso y se enfrían sin borrarse. El grafo lleva referencias, nunca contenido privado.",
  };
}

export default function Memorias3DPage() {
  const [vista, setVista] = useState<VistaMemorias>("motor");
  const texto = textoDeVista(vista);
  return (
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">{texto.titulo}</h1>
          <div
            className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
            role="group"
            aria-label="Vista de las memorias"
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
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Link
            href="/multiverso"
            className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent"
          >
            Abrir en el Multiverso 5D <ArrowUpRight className="h-4 w-4" />
          </Link>
          {/* Alias → pilar Memoria de Cerebros, vista 3D (mismo componente compartido). */}
          <CerebroAliasBanner view="3d" />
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
