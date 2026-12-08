"use client";

// Panel «Capas de mi cuenta» (BIB1201B): árbol categorías → proyectos → etapas → archivos.
// Puede recibir el manifiesto ya fusionado (modo presentacional) o la lista de capas que devuelve
// `cargarCapasDeCuenta` (modo conectado). Estética cristal Trinity (GlassCard) e insignias
// Maggabox · Drive · en ambos · difiere · fuera de línea.

import * as React from "react";
import { FileText, Folder, FolderOpen, RefreshCw } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import {
  ETIQUETA_ESTADO,
  type ArchivoCapa,
  type CapaCuenta,
  type EstadoArchivo,
  type ManifiestoCapa,
} from "@/lib/library/capas-cuenta";

export interface CapasCuentaPanelProps {
  /** Capas ya cargadas (registro + manifiestos). */
  capas?: CapaCuenta[];
  /** Manifiesto único, para usos presentacionales. */
  manifiesto?: ManifiestoCapa | null;
  /** Nombres de capa para las insignias de cabecera (modo presentacional). */
  nombresCapas?: string[];
  avisos?: string[];
  cargando?: boolean;
  onRefrescar?: () => void;
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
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

function FilaArchivo({
  archivo,
  onAbrirArchivo,
}: {
  archivo: ArchivoCapa;
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
}) {
  const abrible = !!onAbrirArchivo || !!archivo.enlace;
  const contenido = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        <span className="truncate text-sm text-foreground">{archivo.nombre}</span>
      </span>
      <InsigniaArchivo estado={archivo.estado} />
    </>
  );
  return (
    <li>
      {onAbrirArchivo ? (
        <button
          type="button"
          onClick={() => onAbrirArchivo(archivo)}
          className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 text-left hover:bg-white/5"
        >
          {contenido}
        </button>
      ) : archivo.enlace ? (
        <a
          href={archivo.enlace}
          target="_blank"
          rel="noreferrer"
          className="flex cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1 hover:bg-white/5"
        >
          {contenido}
        </a>
      ) : (
        <div className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${abrible ? "cursor-pointer" : ""}`}>
          {contenido}
        </div>
      )}
    </li>
  );
}

function Avisos({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null;
  return (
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
  );
}

function ArbolManifiesto({
  manifiesto,
  onAbrirArchivo,
}: {
  manifiesto: ManifiestoCapa;
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
}) {
  return (
    <div className="mt-4 space-y-4">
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
                              <FilaArchivo key={archivo.ruta} archivo={archivo} onAbrirArchivo={onAbrirArchivo} />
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
  );
}

function CapaLeida({
  capa,
  onAbrirArchivo,
}: {
  capa: CapaCuenta;
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
}) {
  return (
    <section className="mt-4 space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-foreground">{capa.puntero.nombre}</h3>
        {capa.puntero.canal ? (
          <Badge variant="secondary" className="cursor-default">
            {capa.puntero.canal}
          </Badge>
        ) : null}
      </div>
      <Avisos avisos={capa.avisos} />
      {capa.manifiesto ? (
        <ArbolManifiesto manifiesto={capa.manifiesto} onAbrirArchivo={onAbrirArchivo} />
      ) : (
        <p className="mt-2 rounded-md border border-white/10 bg-background/30 px-3 py-2 text-sm text-muted-foreground">
          {capa.avisos.length > 0
            ? "En cuanto una fuente vuelva, aquí aparecerá el árbol completo de la capa."
            : "La capa todavía no tiene un manifiesto.json con archivos. Se verá en cuanto la sincronía lo escriba."}
        </p>
      )}
    </section>
  );
}

/** Panel «Capas de mi cuenta»: árbol vivo con insignias y avisos honestos de fuente. */
export function CapasCuentaPanel({
  capas = [],
  manifiesto,
  nombresCapas = [],
  avisos = [],
  cargando = false,
  onRefrescar,
  onAbrirArchivo,
}: CapasCuentaPanelProps) {
  const hayCapas = capas.length > 0;
  const tituloCapa = capas[0]?.puntero.nombre ?? manifiesto?.capa ?? "";
  return (
    <GlassCard intensity="medium" className="p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">Capas de mi cuenta</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {tituloCapa
              ? `Árbol vivo de ${tituloCapa}`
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

      <Avisos avisos={avisos} />

      {cargando ? (
        <p className="mt-4 text-sm text-muted-foreground">Leyendo las capas de tu cuenta…</p>
      ) : hayCapas ? (
        <div className="mt-2 divide-y divide-white/5">
          {capas.map((capa) => (
            <CapaLeida key={capa.puntero.id} capa={capa} onAbrirArchivo={onAbrirArchivo} />
          ))}
        </div>
      ) : manifiesto ? (
        <ArbolManifiesto manifiesto={manifiesto} onAbrirArchivo={onAbrirArchivo} />
      ) : (
        <div className="mt-4 space-y-2">
          {nombresCapas.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {nombresCapas.map((nombre) => (
                <Badge key={nombre} variant="secondary">
                  {nombre}
                </Badge>
              ))}
            </div>
          ) : null}
          <p className="text-sm text-muted-foreground">
            No hay capas registradas todavía. La semilla de Producción StarSeed se crea al sincronizar desde la
            Maggabox o Drive.
          </p>
        </div>
      )}
    </GlassCard>
  );
}
