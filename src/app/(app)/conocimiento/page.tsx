"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Boxes, GitBranch, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { crearGrafo, type Grafo4D } from "@/lib/ramas4d/modelo";
import { fuenteConocimiento } from "@/lib/ramas4d/fuentes/conocimiento";
import { construirGrafoConocimiento, padresConocimiento } from "@/lib/ramas4d/plantillas/conocimiento";
import { useDisposicion } from "@/lib/ramas4d/use-disposicion";

// La vista clásica usa @react-three/fiber + three.js, que solo corren en el
// navegador; se carga con ssr:false. La vista del motor Ramas 4D es la principal.
const KnowledgeNetwork = dynamic(() => import("@/components/knowledge/knowledge-network"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[60vh] w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la red de conocimiento…
    </div>
  ),
});

const VisorRamas = dynamic(() => import("@/components/ramas4d/visor-ramas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full min-h-[60vh] w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando el universo de conocimiento…
    </div>
  ),
});

type Vista = "motor" | "clasica";

export default function ConocimientoPage() {
  const [vista, setVista] = useState<Vista>("motor");
  const [grafo, setGrafo] = useState<Grafo4D>(() => crearGrafo());
  const { posiciones, calcular } = useDisposicion();

  useEffect(() => {
    let vivo = true;
    void fuenteConocimiento
      .leer({ id: "" })
      .then(({ nodos, aristas }) => {
        if (vivo) setGrafo(construirGrafoConocimiento({ nodos, aristas }, Date.now()));
      })
      .catch(() => {
        /* sin sesión o sin datos: el visor queda vacío, nunca inventa */
      });
    return () => {
      vivo = false;
    };
  }, []);

  const ids = useMemo(() => [...grafo.nodos.keys()], [grafo]);
  useEffect(() => {
    if (ids.length === 0) return;
    void calcular({
      modo: "radial",
      padres: padresConocimiento(grafo, ids),
      opciones: { radioAnillo: 3.2, alturaAnillo: 1.1 },
    });
  }, [grafo, ids, calcular]);

  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto flex max-w-6xl flex-col">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">Red de Conocimiento</h1>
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
        <p className="mb-6 mt-1 text-sm text-muted-foreground">
          {vista === "motor"
            ? "Categorías como sistemas y temas como cuerpos: la distancia es afinidad y cada vínculo de ubicación acerca un tema a sus ramas. El grafo lleva referencias públicas, nunca contenido privado."
            : "Categorías jerárquicas, temas vinculados a varias ramas y sus vínculos de ubicación. Explóralo en tres vistas: Lista (árbol), Mapa Conceptual 2D y Red 3D (galaxia navegable)."}
        </p>
        {vista === "motor" ? (
          <div className="h-[70vh] min-h-[60vh] w-full">
            <VisorRamas grafo={grafo} posiciones={posiciones} capasVisibles={[]} />
          </div>
        ) : (
          <KnowledgeNetwork />
        )}
      </div>
    </main>
  );
}
