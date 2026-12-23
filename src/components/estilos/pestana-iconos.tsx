"use client";

/** «Estilos» → Iconos (EST1222B): la galería de plantillas que ya tenía el dock, más las apps y las propuestas de Astraura. */

import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { ponerIconosEnApps, usePerfilIconos } from "@/lib/dock/iconos/almacen";
import type { PlantillaIconos } from "@/lib/dock/iconos/modelo";
import { ContenidoGaleria } from "@/components/layout/dock/iconos/galeria-plantillas";
import { CrearConAstraura } from "./crear-con-astraura";

export function PestanaIconos() {
  const perfil = usePerfilIconos();
  const [propuestas, setPropuestas] = useState<PlantillaIconos[]>([]);
  return (
    <div className="space-y-4">
      <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl border border-border bg-muted/25 px-3 py-2">
        <span className="min-w-0"><span className="block text-sm font-semibold">Usarlos también en las apps</span><span className="block text-xs text-muted-foreground">El lanzador y los escritorios siguen el estilo del dock.</span></span>
        <Switch checked={!perfil.soloDock} onCheckedChange={ponerIconosEnApps} aria-label="Usar los iconos también en las apps" />
      </label>
      <ContenidoGaleria
        propuestas={propuestas}
        crear={<CrearConAstraura area="iconos" alProponer={(l) => setPropuestas(l.flatMap((p) => (p.area === "iconos" ? [p.plantilla] : [])))} />}
      />
    </div>
  );
}
