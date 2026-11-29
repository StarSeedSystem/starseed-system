"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Boxes, GitBranch, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { anadirArista, anadirNodo, crearGrafo, type Arista, type Grafo4D, type Nodo } from "@/lib/ramas4d/modelo";
import { podarGrafo, type Observador } from "@/lib/ramas4d/alcance";
import type { AristaDisposicion } from "@/lib/ramas4d/disposicion";
import { fuenteConocimiento } from "@/lib/ramas4d/fuentes/conocimiento";
import { useDisposicion } from "@/lib/ramas4d/use-disposicion";

const cargando = (texto: string) => (
  <div className="flex min-h-[60vh] w-full items-center justify-center gap-2 text-muted-foreground" role="status">
    <Loader2 className="h-5 w-5 animate-spin" /> {texto}
  </div>
);
const VisorRamas = dynamic(() => import("@/components/ramas4d/visor-ramas"), { ssr: false, loading: () => cargando("Abriendo la red de conocimiento en 4D…") });
const KnowledgeNetwork = dynamic(() => import("@/components/knowledge/knowledge-network"), { ssr: false, loading: () => cargando("Preparando la red de conocimiento…") });

export type VistaConocimiento = "motor" | "clasica";
export interface TextoVistaConocimiento { titulo: string; descripcion: string }

/** Texto de la cabecera según la vista elegida; función pura para poder probarla. */
export function textoDeVista(vista: VistaConocimiento): TextoVistaConocimiento {
  return vista === "clasica"
    ? { titulo: "Red de Conocimiento", descripcion: "La vista clásica muestra el árbol de categorías, el mapa conceptual 2D y la red 3D navegable. Crea y organiza categorías y temas desde aquí." }
    : { titulo: "Red de Conocimiento", descripcion: "El motor Ramas 4D dibuja categorías y temas como constelaciones: cada tema se enciende junto a todas las ramas donde vive. El grafo lleva referencias, nunca contenido privado." };
}

/** Grafo del motor a partir de lo que ya existe. Solo copia referencias y poda lo que el observador no puede ver. */
export function grafoDeConocimiento(nodos: ReadonlyMap<string, Nodo>, aristas: readonly Arista[], observador: Observador): Grafo4D {
  const grafo = crearGrafo();
  for (const nodo of nodos.values()) anadirNodo(grafo, nodo);
  for (const arista of aristas) anadirArista(grafo, arista);
  for (const arista of aristas) {
    if (arista.tipo !== "contiene" || !grafo.nodos.has(arista.de) || !grafo.nodos.has(arista.a)) continue;
    const hijos = grafo.ramas.get(arista.de) ?? [];
    if (!hijos.includes(arista.a)) hijos.push(arista.a);
    grafo.ramas.set(arista.de, hijos);
  }
  return podarGrafo(grafo, observador);
}

/** Traduce las aristas del grafo a índices para la física de disposición. */
export function aristasParaDisposicion(grafo: Grafo4D): AristaDisposicion[] {
  const indice = new Map([...grafo.nodos.keys()].map((id, i) => [id, i]));
  return grafo.aristas.flatMap(({ de, a, intensidad }) => {
    const i = indice.get(de), j = indice.get(a);
    return i === undefined || j === undefined ? [] : [{ de: i, a: j, intensidad }];
  });
}

export default function ConocimientoPage() {
  const [vista, setVista] = useState<VistaConocimiento>("motor");
  const [grafo, setGrafo] = useState<Grafo4D | null>(null);
  const [uid, setUid] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { posiciones, calcular } = useDisposicion();

  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const { data } = await createClient().auth.getUser();
        const id = data.user?.id ?? "";
        const { nodos, aristas } = await fuenteConocimiento.leer({ id });
        if (!vivo) return;
        setUid(id);
        setGrafo(grafoDeConocimiento(nodos, aristas, { id }));
      } catch {
        if (vivo) setError("No se pudo leer la red de conocimiento. Inténtalo de nuevo.");
      }
    })();
    return () => { vivo = false; };
  }, []);

  const listaAristas = useMemo(() => (grafo ? aristasParaDisposicion(grafo) : []), [grafo]);
  useEffect(() => {
    if (grafo && grafo.nodos.size > 0) void calcular({ modo: "fuerza", n: grafo.nodos.size, aristas: listaAristas });
  }, [grafo, listaAristas, calcular]);

  const texto = textoDeVista(vista);
  const boton = (id: VistaConocimiento, rotulo: string, Icono: typeof Boxes) => (
    <button type="button" aria-pressed={vista === id} onClick={() => setVista(id)} className={cn("flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors", vista === id ? "bg-accent text-foreground" : "text-muted-foreground hover:text-foreground")}>
      <Icono className="h-3.5 w-3.5" /> {rotulo}
    </button>
  );

  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto flex min-h-[70vh] max-w-6xl flex-col">
        <header className="mb-4 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-foreground">{texto.titulo}</h1>
            <div className="ml-auto flex flex-wrap items-center gap-1 rounded-xl border border-border bg-card p-1" role="group" aria-label="Vista del conocimiento">
              {boton("motor", "Motor 4D", Boxes)}
              {boton("clasica", "Vista clásica", GitBranch)}
            </div>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{texto.descripcion}</p>
          <Link href="/multiverso" className="mt-2 inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-accent">
            Abrir en el Multiverso 5D <ArrowUpRight className="h-4 w-4" />
          </Link>
        </header>
        {vista === "clasica" ? <KnowledgeNetwork /> : (
          <div className="flex min-h-[60vh] flex-1 flex-col gap-2">
            {error && <p role="alert" className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">{error}</p>}
            {!grafo && !error && cargando("Abriendo la red de conocimiento…")}
            {grafo && grafo.nodos.size === 0 && <p className="rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground">Todavía no hay categorías ni temas. Crea los primeros en la vista clásica y aparecerán aquí como constelaciones.</p>}
            {grafo && grafo.nodos.size > 0 && <div className="min-h-[24rem] flex-1"><VisorRamas grafo={grafo} posiciones={posiciones} dueno={uid} /></div>}
          </div>
        )}
      </div>
    </main>
  );
}
