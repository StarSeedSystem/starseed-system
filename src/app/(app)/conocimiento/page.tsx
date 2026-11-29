"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, Loader2 } from "lucide-react";
import { createClient } from "@/utils/supabase/client";
import { cn } from "@/lib/utils";
import { podarGrafo } from "@/lib/ramas4d/alcance";
import { fuenteConocimiento } from "@/lib/ramas4d/fuentes/conocimiento";
import { crearGrafo, type Grafo4D } from "@/lib/ramas4d/modelo";
import { useDisposicion } from "@/lib/ramas4d/use-disposicion";
import {
  aristasIndices,
  enlaceMultiverso,
  grafoDeFuente,
  rotuloVista,
  type VistaPagina,
} from "@/lib/ramas4d/vista-principal";

// Todo lo 3D corre solo en el navegador: se carga con ssr:false.
const Motor = dynamic(() => import("@/components/ramas4d/visor-ramas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Abriendo la red de conocimiento…
    </div>
  ),
});

const Clasica = dynamic(() => import("@/components/knowledge/knowledge-network"), {
  ssr: false,
  loading: () => (
    <div className="flex min-h-[60vh] w-full items-center justify-center gap-2 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" /> Preparando la red de conocimiento…
    </div>
  ),
});

const VISTAS: readonly VistaPagina[] = ["motor", "clasica"];

/** Lee la fuente de conocimiento una vez y la pasa al visor Ramas 4D. */
function Conocimiento4D() {
  const { posiciones, calcular } = useDisposicion();
  const [grafo, setGrafo] = useState<Grafo4D>(() => crearGrafo());
  const [dueno, setDueno] = useState("yo");
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    let vivo = true;
    void (async () => {
      const { data } = await createClient().auth.getUser();
      const uid = data.user?.id ?? "";
      const lectura = await fuenteConocimiento.leer({ id: uid });
      if (!vivo) return;
      setDueno(uid || "yo");
      setGrafo(podarGrafo(grafoDeFuente(lectura), { id: uid }));
      setCargando(false);
    })().catch(() => {
      if (vivo) setCargando(false);
    });
    return () => {
      vivo = false;
    };
  }, []);

  useEffect(() => {
    if (grafo.nodos.size === 0) return;
    void calcular({ modo: "fuerza", n: grafo.nodos.size, aristas: aristasIndices(grafo) });
  }, [grafo, calcular]);

  if (cargando) {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground" role="status">
        <Loader2 className="h-5 w-5 animate-spin" /> Cargando la red de conocimiento…
      </div>
    );
  }

  return <Motor grafo={grafo} posiciones={posiciones} capasVisibles={[]} dueno={dueno} />;
}

export default function ConocimientoPage() {
  const [vista, setVista] = useState<VistaPagina>("motor");

  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto flex min-h-[78vh] max-w-6xl flex-col">
        <header className="mb-3 shrink-0">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-bold text-foreground">Red de Conocimiento</h1>
              <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                Categorías jerárquicas y temas que se cruzan entre ramas, ahora como una galaxia
                viva en 4D. Filtra por faceta, cambia de ancla y abre cada cuerpo en su ficha; la
                vista anterior queda a un clic.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Vista del conocimiento"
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
          {vista === "motor" ? <Conocimiento4D /> : <Clasica />}
        </div>
      </div>
    </main>
  );
}
