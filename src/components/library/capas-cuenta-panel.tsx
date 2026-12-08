"use client";

// Capas de mi cuenta — panel de la Biblioteca (BIB1201B).
// Presenta el árbol categorías → proyectos → etapas → archivos de una capa,
// con insignias por archivo. Todo lo que recibe son datos (props); la carga
// del manifiesto y el registro de capas viven en capas-cuenta.ts.

import { cn } from "@/lib/utils";
import {
  type ArchivoCapa,
  type ArbolCapa,
  type CapaCuenta,
  type CategoriaCapa,
  type EtapaCapa,
  type ProyectoCapa,
  colorInsignia,
  insigniaDe,
  labelInsignia,
} from "@/lib/library/capas-cuenta";
import { Badge } from "@/components/ui/badge";
import { GlassCard } from "@/components/ui/glass-card";
import { useCallback } from "react";
import { ChevronRight, Download, ExternalLink, Folder, FileText } from "lucide-react";

export interface CapasCuentaPanelProps {
  /** Capas registradas de la cuenta. */
  capas: CapaCuenta[];
  /** Árbol de la capa activa (opcional). */
  arbol: ArbolCapa | null;
  /** Se abrió un archivo para leer/descargar. */
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
  /** Capa cuyo árbol se muestra. Por defecto la primera. */
  capaId?: string;
}

function Insignia({ archivo }: { archivo: ArchivoCapa }) {
  const i = insigniaDe(archivo);
  return (
    <Badge
      variant="outline"
      className={cn(
        "text-[10px] px-2 py-0.5 rounded-full border cursor-pointer",
        colorInsignia(i),
      )}
      title={labelInsignia(i)}
    >
      {labelInsignia(i)}
    </Badge>
  );
}

function ArchivoItem({
  archivo,
  onAbrir,
}: {
  archivo: ArchivoCapa;
  onAbrir: (a: ArchivoCapa) => void;
}) {
  const handleClick = () => {
    if (archivo.enlaceDrive) {
      window.open(archivo.enlaceDrive, "_blank", "noopener,noreferrer");
    } else if (archivo.rutaDescarga) {
      onAbrir(archivo);
    }
  };
  return (
    <div
      onClick={handleClick}
      className={cn(
        "flex items-center gap-2 px-3 py-2 text-sm rounded-lg transition-colors cursor-pointer",
        "hover:bg-white/5 border border-transparent hover:border-white/10",
      )}
    >
      <FileText className="w-4 h-4 shrink-0 text-muted-foreground" />
      <div className="flex-1 min-w-0 truncate" title={archivo.nombre}>
        {archivo.nombre}
      </div>
      <span className="text-[10px] text-muted-foreground shrink-0">
        {archivo.tipo}
      </span>
      <Insignia archivo={archivo} />
      <Download className="w-3.5 h-3.5 shrink-0 opacity-60 hover:opacity-100 cursor-pointer" aria-hidden />
    </div>
  );
}

function EtapaItem({ etapa, onAbrir }: { etapa: EtapaCapa; onAbrir: (a: ArchivoCapa) => void }) {
  return (
    <GlassCard className="p-3 mb-2 border border-white/5">
      <div className="flex items-center gap-2 mb-2">
        <Folder className="w-4 h-4 text-amber-300/80 shrink-0" />
        <span className="font-semibold text-sm text-white">{etapa.nombre}</span>
      </div>
      <div className="flex flex-col gap-1">
        {etapa.archivos.map((a) => (
          <ArchivoItem key={a.id} archivo={a} onAbrir={onAbrir} />
        ))}
      </div>
    </GlassCard>
  );
}

function ProyectoItem({ proyecto, onAbrir }: { proyecto: ProyectoCapa; onAbrir: (a: ArchivoCapa) => void }) {
  return (
    <GlassCard className="p-3 mb-2 border border-white/10">
      <div className="mb-2">
        <span className="font-medium text-sm text-emerald-300">{proyecto.nombre}</span>
      </div>
      <div className="flex flex-col gap-1">
        {proyecto.etapas.map((e) => (
          <EtapaItem key={e.id} etapa={e} onAbrir={onAbrir} />
        ))}
      </div>
    </GlassCard>
  );
}

function CategoriaItem({ categoria, onAbrir }: { categoria: CategoriaCapa; onAbrir: (a: ArchivoCapa) => void }) {
  return (
    <GlassCard className="p-3 mb-3 border border-white/10">
      <div className="flex items-center justify-between mb-3">
        <span className="font-semibold text-sm text-indigo-300">{categoria.nombre}</span>
        <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
      </div>
      <div className="flex flex-col gap-2">
        {categoria.proyectos.map((p) => (
          <ProyectoItem key={p.id} proyecto={p} onAbrir={onAbrir} />
        ))}
      </div>
    </GlassCard>
  );
}

export function CapasCuentaPanel({
  capas,
  arbol,
  onAbrirArchivo,
  capaId,
}: CapasCuentaPanelProps) {
  const capa = useCallback(() => {
    if (capaId) return capas.find((c) => c.id === capaId);
    return capas[0];
  }, [capas, capaId])();

  const handleAbrir = useCallback(
    (a: ArchivoCapa) => {
      onAbrirArchivo?.(a);
    },
    [onAbrirArchivo],
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3 px-2">
        <Folder className="w-5 h-5 text-cyan-300 shrink-0" />
        <div>
          <h2 className="font-bold text-white text-sm">Capas de mi cuenta</h2>
          <p className="text-xs text-muted-foreground">
            Árbol de categorías → proyectos → etapas → archivos de la capa
          </p>
        </div>
      </div>

      {capas.length === 0 ? (
        <GlassCard className="p-6 text-center border-dashed border-white/10">
          <p className="text-sm text-muted-foreground">
            Esta cuenta todavía no tiene capas registradas.
          </p>
        </GlassCard>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
            {capas.map((c) => (
              <button
                key={c.id}
                onClick={() => {}}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors shrink-0 cursor-pointer",
                  capa?.id === c.id
                    ? "border-cyan-400/60 bg-cyan-500/10 text-cyan-300"
                    : "border-white/10 bg-white/[0.02] text-muted-foreground hover:bg-white/5 hover:text-white",
                )}
              >
                {c.nombre}
              </button>
            ))}
          </div>

          {capa ? (
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-sm text-white">{capa.nombre}</h3>
                  <p className="text-xs text-muted-foreground truncate max-w-[40rem]">
                    {capa.nodo} · {capa.canal}
                  </p>
                </div>
              </div>

              {!arbol || arbol.categorias.length === 0 ? (
                <GlassCard className="p-6 text-center border-dashed border-white/10">
                  <p className="text-sm text-muted-foreground">
                    No se pudo leer el árbol de la capa.
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Nodo fuera de línea o manifiesto no disponible aún.
                  </p>
                </GlassCard>
              ) : (
                <div className="grid gap-3">
                  {arbol.categorias.map((c) => (
                    <CategoriaItem key={c.id} categoria={c} onAbrir={handleAbrir} />
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
