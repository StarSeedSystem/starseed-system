"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, GitBranch, Loader2, Sparkles } from "lucide-react";
import CerebroAliasBanner from "@/components/cerebro/cerebro-alias-banner";
import { cn } from "@/lib/utils";
import { VISTAS_MOTOR, vistaInicial, type VistaMotor } from "@/lib/ramas4d/paginas";

// El Canvas / three.js solo puede ejecutarse en el navegador, por lo que los
// componentes se cargan con ssr:false (de lo contrario el build/SSR falla).
const Cerebros4D = dynamic(() => import("@/components/ramas4d/plantillas/cerebros-4d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo los recuerdos vivos…
    </div>
  ),
});

const Mesh = dynamic(
  () => import("@/components/exocortex/memory-mesh-3d").then((m) => m.MemoryMesh3D),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" /> Preparando el mapa 3D…
      </div>
    ),
  },
);

export default function Memorias3DPage() {
  const [vista, setVista] = useState<VistaMotor>(vistaInicial);

  return (
    // El layout (app) ya aporta header + padding; aquí ocupamos casi toda la
    // altura disponible. min-h asegura tamaño aunque el contenedor flex no lo dé.
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">
            {vista === "motor" ? "Memorias vivas 4D" : "Mapa 3D de memorias"}
          </h1>
          <div
            className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
            role="group"
            aria-label="Vista de las memorias"
          >
            {VISTAS_MOTOR.map(({ id, rotulo }) => (
              <button
                key={id}
                type="button"
                onClick={() => setVista(id)}
                aria-pressed={vista === id}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                  vista === id
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {id === "motor" ? (
                  <Sparkles className="h-3.5 w-3.5" />
                ) : (
                  <GitBranch className="h-3.5 w-3.5" />
                )}
                {rotulo}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <p className="max-w-3xl text-sm text-muted-foreground">
            {vista === "motor"
              ? "Tus baúles y memorias como recuerdos vivos: cada carpeta es un sistema y cada recuerdo un planeta que brilla con el uso. El grafo guarda referencias, nunca contenido privado."
              : "Explora tus baúles, memorias y conexiones como un grafo 3D interactivo. Rota, haz zoom, cambia de vista y pide a Astraura que te ayude a organizarlo."}
          </p>
          {vista === "motor" && (
            <Link
              href="/multiverso"
              className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 text-sm text-foreground transition-colors hover:bg-accent"
            >
              Abrir en el Multiverso 5D <ArrowUpRight className="h-4 w-4" />
            </Link>
          )}
        </div>
        {/* Alias → pilar Memoria de Cerebros, vista 3D (mismo componente compartido). */}
        <div className="mt-3">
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
