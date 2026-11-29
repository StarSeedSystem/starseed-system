"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { ArrowUpRight, GitBranch, Loader2, Sparkles } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { fuenteConocimiento } from "@/lib/ramas4d/fuentes/conocimiento";
import { useDisposicion } from "@/lib/ramas4d/use-disposicion";
import { VISTAS_MOTOR, aristasConIndices, grafoDeFuente, vistaInicial, type VistaMotor } from "@/lib/ramas4d/paginas";
import type { Grafo4D } from "@/lib/ramas4d/modelo";
import { cn } from "@/lib/utils";

function Estado({ children }: { children: ReactNode }) {
  return (
    <p className="flex min-h-[60vh] items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
      {children}
    </p>
  );
}

// La Red 3D usa @react-three/fiber + three.js: solo corre en el navegador.
const KnowledgeNetwork = dynamic(() => import("@/components/knowledge/knowledge-network"), {
  ssr: false,
  loading: () => <Estado><Loader2 className="h-5 w-5 animate-spin" /> Preparando la red de conocimiento…</Estado>,
});

const VisorRamas = dynamic(() => import("@/components/ramas4d/visor-ramas"), {
  ssr: false,
  loading: () => <Estado><Loader2 className="h-5 w-5 animate-spin" /> Abriendo la red de conocimiento…</Estado>,
});

function Conocimiento4D() {
  const { posiciones, calcular } = useDisposicion();
  const [grafo, setGrafo] = useState<Grafo4D | null>(null);
  const [dueno, setDueno] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const { data } = await createClient().auth.getUser();
        const uid = data.user?.id ?? "";
        const lectura = await fuenteConocimiento.leer({ id: uid });
        if (!vivo) return;
        setDueno(uid);
        setGrafo(grafoDeFuente(lectura.nodos.values(), lectura.aristas));
      } catch {
        if (vivo) setError("No se pudo leer la red de conocimiento.");
      }
    })();
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    if (grafo && grafo.nodos.size > 0) {
      void calcular({ modo: "fuerza", n: grafo.nodos.size, aristas: aristasConIndices(grafo) });
    }
  }, [grafo, calcular]);

  if (error) return <Estado>{error}</Estado>;
  if (!grafo) return <Estado><Loader2 className="h-5 w-5 animate-spin" /> Leyendo categorías y temas…</Estado>;
  if (grafo.nodos.size === 0) return <Estado>Aún no hay categorías ni temas que mostrar.</Estado>;
  return <VisorRamas grafo={grafo} posiciones={posiciones} capasVisibles={[]} dueno={dueno} />;
}

export default function ConocimientoPage() {
  const [vista, setVista] = useState<VistaMotor>(vistaInicial);

  return (
    <section className="flex min-h-[78vh] flex-1 flex-col">
      <header className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-foreground">
            {vista === "motor" ? "Red 4D de Conocimiento" : "Red de Conocimiento"}
          </h1>
          <div
            className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1"
            role="group"
            aria-label="Vista del conocimiento"
          >
            {VISTAS_MOTOR.map(({ id, rotulo }) => (
              <button
                key={id}
                type="button"
                onClick={() => setVista(id)}
                aria-pressed={vista === id}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                  vista === id ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {id === "motor" ? <Sparkles className="h-3.5 w-3.5" /> : <GitBranch className="h-3.5 w-3.5" />}
                {rotulo}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <p className="max-w-3xl text-sm text-muted-foreground">
            {vista === "motor"
              ? "Categorías como sistemas y temas como estrellas: la red viva del conocimiento, con filtros por tema, categoría y formato. El grafo guarda referencias, nunca contenido privado."
              : "Categorías jerárquicas, temas vinculados a varias ramas y sus vínculos de ubicación. Explóralo en tres vistas: Lista (árbol), Mapa Conceptual 2D y Red 3D (galaxia navegable)."}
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
      <div className="min-h-[60vh] flex-1">{vista === "motor" ? <Conocimiento4D /> : <KnowledgeNetwork />}</div>
    </section>
  );
}
