"use client";

import * as React from "react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";

/** Panel de visualización de capas de cuenta. */
export function CapasCuentaPanel() {
  const [capas, setCapas] = useState<Array<{ id: string; nombre: string }>>([
    {
      id: "prod-starseed-001",
      nombre: "Producción StarSeed",
    },
  ]);

  return (
    <div className="p-4 rounded-lg bg-background border border-border">
      <h2 className="text-lg font-medium text-foreground">Capas de mi cuenta</h2>
      <p className="text-sm text-muted-foreground">
        Árbol vivo de producción StarSeed.
      </p>
      {capas.length > 0 ? (
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
          {capas.map((capa, idx) => (
            <GlassCard
              key={idx}
              variant="hover"
              className="p-3 rounded border border-border cursor-pointer hover:scale-[1.01] transition-transform"
            >
              <div className="flex items-start gap-2">
                <div className="p-2 rounded bg-primary/10">{capa.id.slice(0, 6)}...</div>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-foreground">{capa.nombre}</h3>
                  <p className="text-xs text-muted-foreground truncate">
                    Capa registrada en la cuenta.
                  </p>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">No hay capas registradas.</p>
      )}
    </div>
  );
}
