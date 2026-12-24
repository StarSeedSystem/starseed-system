"use client";

// Menú «Abrir en…» del lanzador (contrato architecture/apps-en-la-malla.md §12,
// Ola 1017A · tarea O): dónde se abrirá una app, por qué y el resto
// de opciones de la red. Muestra la lista de `opciones-abrir.ts` y llama a
// `onElegir(opcion)`; los textos largos van en una línea con «…» y completos
// al pasar el cursor (title).

import { useState } from "react";
import { Check, ChevronDown, PowerOff, Sparkles } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { ResultadoPlanificacion } from "@/lib/recursos/bolsa";
import type { OfertaNeurona } from "@/lib/recursos/oferta";
import {
  opcionesAbrir,
  type AppAbrir,
  type OpcionAbrir,
} from "@/lib/recursos/opciones-abrir";

import { filaServidorStarseed } from "@/lib/servidores-starseed/abrir";
import { useCuentaStarseed } from "@/lib/servidores-starseed/cuenta";

interface PropiedadesAbrirEn {
  app: AppAbrir;
  ofertas: OfertaNeurona[];
  propia: OfertaNeurona;
  plan?: ResultadoPlanificacion;
  nombreDe?: (nodoId: string) => string;
  onElegir: (opcion: OpcionAbrir) => void;
  clasesBoton?: string;
}

export function AbrirEnMenu({ app, ofertas, propia, plan, nombreDe, onElegir, clasesBoton }: PropiedadesAbrirEn) {
  const [abierto, setAbierto] = useState(false);
  const cuenta = useCuentaStarseed(false);
  // La fila de StarSeed va siempre al final: hoy apagada, con su motivo (SEM1223).
  const opciones = [...opcionesAbrir(app, ofertas, propia, { plan, nombreDe }), filaServidorStarseed(cuenta.estado === "lista")];
  const elegir = (opcion: OpcionAbrir): void => {
    setAbierto(false);
    onElegir(opcion);
  };
  return (
    <DropdownMenu open={abierto} onOpenChange={setAbierto}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={abierto}
          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-3 py-1 text-xs font-medium text-foreground/90 transition-colors duration-150 hover:bg-accent/60 ${clasesBoton ?? ""}`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Abrir en…
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 max-w-[calc(100vw-2rem)]">
        {opciones.map((opcion, indice) => (
          <DropdownMenuItem
            key={`${opcion.destino}-${indice}`}
            disabled={!opcion.disponible}
            onSelect={() => elegir(opcion)}
            className="cursor-pointer gap-2 focus:bg-accent data-[disabled]:opacity-70"
            title={`${opcion.etiqueta} · ${opcion.motivo}`}
          >
            {opcion.recomendada ? <Check className="h-4 w-4 shrink-0" aria-label="Recomendada" /> : <span className="h-4 w-4 shrink-0" aria-hidden="true" />}
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{opcion.etiqueta}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {opcion.disponible ? opcion.motivo : `No disponible ahora: ${opcion.motivo}`}
              </span>
            </span>
            {!opcion.disponible && (
              <PowerOff className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            )}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
