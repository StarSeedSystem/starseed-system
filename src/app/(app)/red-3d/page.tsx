"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, GitBranch, Loader2, Sparkles } from "lucide-react";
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

const Mesh = dynamic(() => import("@/components/brains/brain-mesh-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la red 3D…
    </div>
  ),
});

export default function Red3DPage() {
  const [vista, setVista] = useState<VistaMotor>(vistaInicial);

  return (
    // El layout (app) ya aporta header + padding; aquí ocupamos casi toda la
    // altura disponible. min-h asegura tamaño aunque el contenedor flex no lo dé.
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">
            {vista === "motor"
              ? "Red 4D · Cerebros, servidores y datos"
              : "Red 3D · Cerebros, servidores y datos"}
          </h1>
          <div
            className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
            role="group"
            aria-label="Vista de la red"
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
              ? "Tus cerebros como galaxias, sus carpetas como sistemas y cada recuerdo como un planeta: brillan con el uso y se enfrían sin borrarse. El grafo guarda referencias, nunca contenido privado."
              : "Explora cómo se interconectan tus cerebros, servidores, almacenes de datos y baúles como un grafo 3D interactivo. Rota, haz zoom, cambia de vista, enfoca un nodo y pide a Astraura que organice o explique tu red."}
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
