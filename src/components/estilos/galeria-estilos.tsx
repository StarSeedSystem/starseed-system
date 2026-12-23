"use client";

/** Ventana «Estilos» (EST1222B): iconos, menús, transparencia y tonos del OS. Lo que se toca se aplica al momento. */

import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { PestanaEstilos } from "./abrir-estilos";
import { PestanaIconos } from "./pestana-iconos";
import { PestanaTonos, PestanaTransparencia } from "./pestana-material";
import { PestanaMenus } from "./pestana-menus";

const PESTANAS: [PestanaEstilos, string][] = [["iconos", "Iconos"], ["menus", "Menús"], ["transparencia", "Transparencia"], ["tonos", "Tonos"]];

export function ContenidoEstilos({ inicial }: { inicial: PestanaEstilos }) {
  const [pestana, setPestana] = useState(inicial);
  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Qué cambias" className="grid grid-cols-2 gap-1 rounded-3xl bg-muted/40 p-1 sm:grid-cols-4">
        {PESTANAS.map(([id, texto]) => (
          <button key={id} type="button" role="tab" id={`estilos-tab-${id}`} aria-selected={pestana === id} aria-controls="estilos-panel" onClick={() => setPestana(id)}
            className={cn("min-h-11 cursor-pointer rounded-full px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              pestana === id ? "bg-primary/20 text-foreground" : "text-muted-foreground hover:text-foreground")}>{texto}</button>
        ))}
      </div>
      <div role="tabpanel" id="estilos-panel" aria-labelledby={`estilos-tab-${pestana}`}>
        {pestana === "iconos" && <PestanaIconos />}
        {pestana === "menus" && <PestanaMenus />}
        {pestana === "transparencia" && <PestanaTransparencia />}
        {pestana === "tonos" && <PestanaTonos />}
      </div>
    </div>
  );
}

export function GaleriaEstilos({ inicial, abierto, alCerrar }: { inicial: PestanaEstilos; abierto: boolean; alCerrar: () => void }) {
  return (
    <Dialog open={abierto} onOpenChange={(a) => { if (!a) alCerrar(); }}>
      <DialogContent className="max-h-[92dvh] max-w-5xl p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="pr-12">Estilos</DialogTitle>
          <DialogDescription>Toca un estilo y se aplica al momento en tu cuenta. «StarSeed» vuelve al diseño de siempre.</DialogDescription>
        </DialogHeader>
        <ContenidoEstilos inicial={inicial} />
      </DialogContent>
    </Dialog>
  );
}
