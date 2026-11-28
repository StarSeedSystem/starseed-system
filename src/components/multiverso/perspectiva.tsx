"use client";

import { useCallback, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Users, User, Brain, Globe } from "lucide-react";

export type PerspectivaRelativa = "yo" | "grupo" | "comunidad" | "neurona";

export interface OpcionPerspectiva {
  id: PerspectivaRelativa;
  titulo: string;
  descripcion: string;
  icono: React.ReactNode;
  alcanceIncluido: readonly string[];
}

export const PERSPECTIVAS_DISPONIBLES: readonly OpcionPerspectiva[] = [
  {
    id: "yo",
    titulo: "Yo",
    descripcion: "Mi universo privado: cerebros, proyectos, aprendizajes y recuerdos solo míos",
    icono: <User className="h-4 w-4" aria-hidden="true" />,
    alcanceIncluido: ["privado"],
  },
  {
    id: "grupo",
    titulo: "Mi grupo",
    descripcion: "Lo que comparto con mi círculo cercano: contactos, grupos y espacios de confianza",
    icono: <Users className="h-4 w-4" aria-hidden="true" />,
    alcanceIncluido: ["privado", "contactos", "grupo"],
  },
  {
    id: "comunidad",
    titulo: "Mi comunidad",
    descripcion: "La red ampliada: comunidades, páginas públicas y señales de mi entorno",
    icono: <Globe className="h-4 w-4" aria-hidden="true" />,
    alcanceIncluido: ["privado", "contactos", "grupo", "comunidad", "publico"],
  },
  {
    id: "neurona",
    titulo: "Una neurona",
    descripcion: "Vista desde una neurona concreta: su galaxia, constelaciones y señales entrantes",
    icono: <Brain className="h-4 w-4" aria-hidden="true" />,
    alcanceIncluido: ["privado", "contactos", "grupo", "comunidad", "publico"],
  },
];

export interface PerspectivaProps {
  valor: PerspectivaRelativa;
  alCambiar: (nueva: PerspectivaRelativa) => void;
  neuronaId?: string;
  className?: string;
}

export function SelectorPerspectiva({
  valor,
  alCambiar,
  neuronaId,
  className,
}: PerspectivaProps) {
  const opciones = useMemo(() => PERSPECTIVAS_DISPONIBLES, []);

  const manejarCambio = useCallback(
    (nueva: PerspectivaRelativa) => {
      alCambiar(nueva);
    },
    [alCambiar],
  );

  return (
    <div
      role="group"
      aria-label="Selector de perspectiva del multiverso"
      className={cn("flex flex-wrap items-center gap-2 p-2 bg-background/50 backdrop-blur-sm rounded-xl border", className)}
    >
      {opciones.map((opcion) => (
        <button
          key={opcion.id}
          type="button"
          role="radio"
          aria-checked={valor === opcion.id}
          aria-label={opcion.titulo}
          title={opcion.descripcion}
          onClick={() => manejarCambio(opcion.id)}
          className={cn(
            "relative flex items-center gap-2 px-3 py-2 text-sm font-medium transition-all duration-200 rounded-lg",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            valor === opcion.id
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
          )}
        >
          <span aria-hidden="true">{opcion.icono}</span>
          <span>{opcion.titulo}</span>
          {valor === opcion.id && <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-current" />}
        </button>
      ))}
      {neuronaId && valor === "neurona" && (
        <span className="ml-2 px-2 py-1 text-xs text-muted-foreground bg-accent rounded-full">
          Neurona: {neuronaId.slice(0, 12)}…
        </span>
      )}
    </div>
  );
}

export function ChipPerspectiva({ perspectiva }: { perspectiva: PerspectivaRelativa }) {
  const opcion = PERSPECTIVAS_DISPONIBLES.find((p) => p.id === perspectiva);
  if (!opcion) return null;

  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium bg-primary/10 text-primary rounded-full"
      title={opcion.descripcion}
    >
      <span aria-hidden="true">{opcion.icono}</span>
      {opcion.titulo}
    </span>
  );
}

export function usePerspectiva(valorInicial: PerspectivaRelativa = "yo") {
  const [valor, setValor] = useState<PerspectivaRelativa>(valorInicial);
  const [neuronaId, setNeuronaId] = useState<string | undefined>();

  const cambiar = useCallback((nueva: PerspectivaRelativa, idNeurona?: string) => {
    setValor(nueva);
    if (nueva === "neurona" && idNeurona) {
      setNeuronaId(idNeurona);
    } else if (nueva !== "neurona") {
      setNeuronaId(undefined);
    }
  }, []);

  const alcancePermitido = useMemo(() => {
    const opcion = PERSPECTIVAS_DISPONIBLES.find((p) => p.id === valor);
    return opcion?.alcanceIncluido ?? ["privado"];
  }, [valor]);

  return { valor, neuronaId, cambiar, alcancePermitido };
}