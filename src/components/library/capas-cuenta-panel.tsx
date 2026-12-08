"use client";

// Panel «Capas de mi cuenta» (BIB1201B): árbol categorías → proyectos → etapas → archivos.
// Presentacional: recibe el manifiesto ya fusionado y los avisos de fuente. Estética cristal
// Trinity (GlassCard), insignias Maggabox · Drive · en ambos · difiere · fuera de línea.

import * as React from "react";
import { FileText, Folder, FolderOpen, RefreshCw } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import {
  ETIQUETA_ESTADO,
  type ArchivoCapa,
  type EstadoArchivo,
  type ManifiestoCapa,
} from "@/lib/library/capas-cuenta";

export interface CapasCuentaPanelProps {
  manifiesto?: ManifiestoCapa | null;
  capas?: string[];
  avisos?: string[];
  cargando?: boolean;
  onRefrescar?: () => void;
}

const COLOR_ESTADO: Record<EstadoArchivo, string> = {
  maggabox: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  drive: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  ambos: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  difiere: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  "fuera-de-linea": "border-zinc-400/40 bg-zinc-400/10 text-zinc-300",
};

function InsigniaArchivo({ estado }: { estado?: EstadoArchivo }) {
  const clave: EstadoArchivo = estado ?? "fuera-de-linea";
  return (
    <Badge variant="outline" className={`${COLOR_ESTADO[clave]} cursor-default`}>
      {ETIQUETA_ESTADO[clave]}
    </Badge>
  );
}

function FilaArchivo({ archivo }: { archivo: ArchivoCapa }) {
  return (
    <li className="flex items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-white/5">
      <span className="flex min-w-0 items-center gap-2">
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="truncate text-sm text-foreground">{archivo.nombre}</span>
      </span>
      <InsigniaArchivo estado={archivo.estado} />
    </li>
  );
}

/** Panel «Capas de mi cuenta»: árbol vivo con insignias y avisos honestos de fuente. */
export function CapasCuentaPanel({
  manifiesto,
  capas = [],
  avisos = [],
  cargando = false,
  onRefrescar,
}: CapasCuentaPanelProps) {
  return (
    <GlassCard intensity="medium" className="p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Capas de mi cuenta</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {manifiesto?.capa
              ? `Árbol vivo de ${manifiesto.capa}`
              : "Árbol vivo de Producción StarSeed y de las áreas de StarSeed."}
          </p>
        </div>
        {onRefrescar ? (
          <button
            type="button"
            onClick={onRefrescar}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-background/40 px-3 py-1.5 text-sm text-foreground transition-colors hover:bg-background/60"
          >
            <RefreshCw className="h-4 w-4" aria-hidden />
            Refrescar
          </button>
        ) : null}
      </header>

      {avisos.length > 0 ? (
        <div className="mt-3 space-y-1" role="status">
          {avisos.map((aviso) => (
            <p
              key={aviso}
              className="rounded-md border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-200"
            >
              {aviso}
            </p>
          ))}
        </div>
      ) : null}

      {cargando ? (
        <p className="mt-4 text-sm text-muted-foreground">Leyendo las capas de tu cuenta…</p>
      ) : !manifiesto ? (
        <p className="mt-4 text-sm text-muted-foreground">
          Todavía no se ha podido leer ninguna capa.{" "}
          {avisos.length === 0
            ? "Revisa la conexión con la Maggabox o vuelve a conectar Drive."
            : "En cuanto una fuente vuelva, aquí aparecerá el árbol completo."}
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {capas.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {capas.map((capa) => (
                <Badge key={capa} variant="secondary">
                  {capa}
                </Badge>
              ))}
            </div>
          ) : null}

          {manifiesto.categorias.map((categoria) => (
            <section key={categoria.nombre}>
              <h3 className="text-sm font-medium uppercase tracking-wide text-muted-foreground">
                {categoria.nombre}
              </h3>
              <ul className="mt-2 space-y-1">
                {categoria.proyectos.map((proyecto) => (
                  <li key={proyecto.nombre}>
                    <details className="rounded-lg border border-white/10 bg-background/30 p-2">
                      <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                        <FolderOpen className="h-4 w-4 text-muted-foreground" aria-hidden />
                        {proyecto.nombre}
                      </summary>
                      <div className="mt-2 space-y-2 pl-4">
                        {proyecto.etapas.map((etapa) => (
                          <details key={etapa.nombre} className="rounded-md border border-white/5 p-2">
                            <summary className="flex cursor-pointer items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
                              <Folder className="h-3.5 w-3.5" aria-hidden />
                              {etapa.nombre}
                            </summary>
                            {etapa.archivos.length > 0 ? (
                              <ul className="mt-1 space-y-0.5">
                                {etapa.archivos.map((archivo) => (
                                  <FilaArchivo key={archivo.ruta} archivo={archivo} />
                                ))}
                              </ul>
                            ) : (
                              <p className="mt-1 px-2 text-xs text-muted-foreground">Etapa sin archivos todavía.</p>
                            )}
                          </details>
                        ))}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </GlassCard>
  );
}
