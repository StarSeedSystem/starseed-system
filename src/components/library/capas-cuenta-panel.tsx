"use client";

import * as React from "react";
import { Folder, Lock, Network } from "lucide-react";

interface ResumenCapa {
  capa: string;
  items?: Array<{ nombre: string; tipo: string }>;
  metadatos?: {
    permisos: string;
    mediosEnlace: Array<{ id: string; etiqueta: string }>;
  };
}

/** Panel de visualización de capas de cuenta con datos reales de Producción StarSeed. */
export function CapasCuentaPanel() {
  const [resumen, setResumen] = React.useState<ResumenCapa | null>(null);

  React.useEffect(() => {
    void fetch("/api/library/produccion?accion=carpeta&ruta=", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: ResumenCapa | null) => {
        if (d) setResumen(d);
      })
      .catch(() => undefined);
  }, []);

  const carpetas = resumen?.items?.filter((i) => i.tipo === "folder") ?? [];

  return (
    <div className="p-4 rounded-xl bg-background/80 border border-border flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-medium text-foreground flex items-center gap-2">
          <Folder className="w-4 h-4 text-amber-300" />
          Capas de mi cuenta · Producción StarSeed
        </h2>
        <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
          <Lock className="w-3 h-3" />
          {resumen?.metadatos?.permisos ?? "Privada · @maggasukha"}
        </span>
      </div>
      <p className="text-xs text-muted-foreground flex items-center gap-1.5">
        <Network className="w-3.5 h-3.5 text-sky-300" />
        {(resumen?.metadatos?.mediosEnlace ?? []).map((m) => m.etiqueta).join(" · ") ||
          "P2P Multiantena · Malla Mesh · Internet · Servidor StarSeed"}
      </p>
      {carpetas.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {carpetas.map((c) => (
            <span key={c.nombre} className="px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-xs">
              {c.nombre}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
