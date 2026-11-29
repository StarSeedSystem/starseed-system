"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { enlaceMultiverso, rotuloVista, type VistaPagina } from "@/lib/ramas4d/vista-principal";

// Todo lo 3D corre solo en el navegador: se carga con ssr:false.
const Motor = dynamic(() => import("@/components/ramas4d/plantillas/cerebros-4d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Tejiendo los recuerdos vivos…
    </div>
  ),
});

const Clasica = dynamic(() => import("@/components/brains/brain-mesh-3d"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la red 3D…
    </div>
  ),
});

const VISTAS: readonly VistaPagina[] = ["motor", "clasica"];

export default function Red3DPage() {
  const [vista, setVista] = useState<VistaPagina>("motor");

  return (
    // El layout (app) ya aporta header + padding; aquí ocupamos casi toda la
    // altura disponible. min-h asegura tamaño aunque el contenedor flex no lo dé.
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-foreground">
              Red 3D · Cerebros, servidores y datos
            </h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
              El motor Ramas 4D dibuja tus cerebros como galaxias, sus servidores y almacenes como
              sistemas y cada recuerdo como un planeta. Rota, haz zoom y abre cada cuerpo en su app;
              la vista anterior queda a un clic.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Vista de la red"
              className="inline-flex rounded-xl border border-border bg-card p-1"
            >
              {VISTAS.map((opcion) => (
                <button
                  key={opcion}
                  type="button"
                  aria-pressed={vista === opcion}
                  onClick={() => setVista(opcion)}
                  className={cn(
                    "min-h-11 cursor-pointer rounded-lg px-3 text-xs transition-colors duration-200",
                    vista === opcion
                      ? "bg-accent text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {rotuloVista(opcion)}
                </button>
              ))}
            </div>
            <Link
              href={enlaceMultiverso()}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 text-xs text-foreground transition-colors duration-200 hover:bg-accent"
            >
              Abrir en el Multiverso 5D <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>
      <div className="min-h-[60vh] flex-1">
        {vista === "motor" ? (
          <Motor brainId={null} className="h-full w-full" />
        ) : (
          <Clasica className="h-full w-full" />
        )}
      </div>
    </section>
  );
}
