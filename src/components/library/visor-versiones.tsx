"use client";

import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";

import { obtenerVersiones, filtrarVersiones, type VersionRama, type EtiquetaRama } from "@/lib/library/ramas-version";

const ETIQUETAS: EtiquetaRama[] = ["Oficial · beta", "Prueba pública", "Réplica pública", "Rama"];

interface VisorVersionesProps {
  tipo?: EtiquetaRama;
}

export function VisorVersiones({ tipo }: VisorVersionesProps = {}) {
  const [versiones, setVersiones] = useState<VersionRama[]>([]);
  const [filtro, setFiltro] = useState<EtiquetaRama | undefined>(tipo);

  useEffect(() => {
    setVersiones(obtenerVersiones());
  }, []);

  const versionesMostrar = filtrarVersiones(versiones, filtro || "Todas" as EtiquetaRama);

  return (
    <section
      className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 shadow-sm"
    >
      <header className="flex flex-col sm:flex-row items-center gap-3 sm:items-start">
        <h2 className="font-headline text-lg font-semibold text-foreground">
          Visor de versiones
        </h2>
        <div className="flex gap-2">
          {ETIQUETAS.map((etiqueta) => (
            <button
              key={etiqueta}
              type="button"
              onClick={() => setFiltro(etiqueta)}
              className={
                "inline-flex rounded-md border border-white/15 bg-white/[0.03] px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trinity-amber"
              }
            >
              {etiqueta}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setFiltro(undefined)}
            className="inline-flex rounded-md border border-white/15 bg-white/[0.03] px-3 py-1.5 text-sm font-medium text-muted-foreground hover:bg-white/[0.07] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trinity-amber"
          >
            Todas
          </button>
        </div>
      </header>

      {versionesMostrar.length === 0
        ? <p className="text-sm text-muted-foreground mt-2">No hay versiones con este filtro.</p>
        : (
            <ol className="divide-y divide-white/[0.06] mt-3">
              {versionesMostrar.map((v) => (
                <li
                  key={v.id}
                  className="grid gap-2 px-3 py-3 sm:grid-cols-[8.5rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-code text-sm font-semibold text-foreground">{v.etiqueta}</span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{v.fecha}</p>
                    <p className="line-clamp-2 text-sm leading-relaxed text-foreground/85">{v.autor}</p>
                  </div>
                  {v.instalable && (
                    <a
                      href={v.url || "https://github.com/StarSeedSystem/starseed-system/releases"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded text-xs font-medium text-emerald-300 underline-offset-2 hover:text-emerald-200 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trinity-emerald"
                    >
                      Instalar esta
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  )}
                </li>
              ))}
            </ol>
          )}
    </section>
  );
}