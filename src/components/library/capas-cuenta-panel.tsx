// src/components/library/capas-cuenta-panel.tsx
"use client";

import * as React from "react";
import { fetchCapasCuenta, type CapaCuenta } from "@/lib/library/capas-cuenta";

interface CapasCuentaPanelProps {
  userId?: string;
}

/** Panel de visualización de capas de cuenta en Mi biblioteca. */
export function CapasCuentaPanel({ userId }: CapasCuentaPanelProps) {
  const [capas, setCapas] = React.useState<CapaCuenta[]>([]);
  const [cargando, setCargando] = React.useState<boolean>(true);

  React.useEffect(() => {
    if (!userId) {
      setCargando(false);
      return;
    }
    fetchCapasCuenta(userId)
      .then((res) => {
        setCapas(res);
        setCargando(false);
      })
      .catch(() => {
        setCargando(false);
      });
  }, [userId]);

  return (
    <div className="p-4 rounded-xl border border-border/40 bg-background/60 backdrop-blur-md">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-semibold text-foreground">Capas de mi cuenta</h2>
        <span className="text-xs text-muted-foreground px-2 py-0.5 rounded bg-muted">Producción StarSeed</span>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Árbol vivo sincronizado con Maggabox y Drive.
      </p>

      {cargando ? (
        <p className="text-xs text-muted-foreground">Cargando capas…</p>
      ) : capas.length === 0 ? (
        <div className="p-3 rounded-lg bg-muted/30 border border-border/20">
          <p className="text-xs text-muted-foreground">No hay capas activas en esta neurona. Semilla Producción StarSeed disponible.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {capas.map((capa) => (
            <div key={capa.id} className="p-3 rounded-lg border border-border/20 flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-foreground">{capa.nombre}</p>
                <p className="text-xs text-muted-foreground">Última sincronización: {capa.ultimaSinc || "Nunca"}</p>
              </div>
              <span className="text-xs px-2 py-1 rounded bg-primary/10 text-primary font-medium">
                {capa.tipo}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
