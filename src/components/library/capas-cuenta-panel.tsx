"use client";

import { useMemo, useState } from "react";
import {
  Folder,
  FolderSync,
  HardDrive,
  Cloud,
  Globe,
  AlertCircle,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  Clock,
  CheckCircle,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import type {
  PunteroCapa,
  EntradaManifiesto,
  ArbolCapa,
  InsigniaCapa,
  RegistroCapasCuenta,
  EstadoCapa,
} from "@/lib/library/capas-cuenta";

const INSIGNIA_CONFIG: Record<InsigniaCapa, { icon: React.ElementType; label: string; color: string }> = {
  maggabox: {
    icon: HardDrive,
    label: "Maggabox",
    color: "text-emerald-400 bg-emerald-500/20 border-emerald-500/30",
  },
  drive: {
    icon: Cloud,
    label: "Drive",
    color: "text-blue-400 bg-blue-500/20 border-blue-500/30",
  },
  ambos: {
    icon: FolderSync,
    label: "Sincronizado",
    color: "text-purple-400 bg-purple-500/20 border-purple-500/30",
  },
  difiere: {
    icon: AlertCircle,
    label: "Difiere",
    color: "text-amber-400 bg-amber-500/20 border-amber-500/30",
  },
  "fuera-de-linea": {
    icon: XCircle,
    label: "Fuera de línea",
    color: "text-rose-400 bg-rose-500/20 border-rose-500/30",
  },
};

function InsigniaBadge({ insignia }: { insignia: InsigniaCapa }) {
  const config = INSIGNIA_CONFIG[insignia];
  const Icon = config.icon;
  return (
    <TooltipProvider key={insignia}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge
            variant="outline"
            className={cn(
              "text-xs px-2 py-0.5 gap-1",
              config.color,
              "cursor-pointer hover:opacity-80 transition-opacity"
            )}
          >
            <Icon className="w-3 h-3" />
            {config.label}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>
          <p>{config.label}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

function EntradaItem({
  entrada,
  nivel = 0,
  expandedIds,
  onToggle,
  mostrarInsignias = true,
}: {
  entrada: EntradaManifiesto;
  nivel?: number;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  mostrarInsignias?: boolean;
}) {
  const tieneHijos = entrada.tipo !== "archivo";
  const esExpandible = tieneHijos || entrada.tipo === "archivo";
  const isExpanded = expandedIds.has(entrada.id);
  const indent = nivel * 16;

  return (
    <div className="space-y-px">
      <div
        className={cn(
          "flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-200",
          "hover:bg-white/5 cursor-pointer",
          nivel > 0 && "border-l border-white/10",
          entrada.tipo === "archivo" && "pl-8",
          entrada.tipo === "etapa" && "pl-12",
          entrada.tipo === "proyecto" && "pl-16"
        )}
        style={{ borderLeftWidth: nivel > 0 ? "1px" : "0" }}
      >
        {esExpandible && (
          <button
            onClick={() => onToggle(entrada.id)}
            className={cn(
              "flex items-center justify-center w-5 h-5 rounded-full transition-all duration-200",
              isExpanded ? "bg-primary/20 text-primary" : "text-muted-foreground hover:text-white"
            )}
          >
            {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
          </button>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-gray-200 truncate">
              {entrada.nombre}
            </span>
            {mostrarInsignias && entrada.insignias && entrada.insignias.length > 0 && (
              <div className="flex gap-1 flex-wrap">
                {entrada.insignias.map((i) => (
                  <InsigniaBadge key={i} insignia={i} />
                ))}
              </div>
            )}
          </div>
          {entrada.tipo !== "archivo" && (
            <p className="text-xs text-muted-foreground mt-0.5">
              {entrada.tipo === "categoria" && "Categoría principal"}
              {entrada.tipo === "proyecto" && "Proyecto dentro de una categoría"}
              {entrada.tipo === "etapa" && "Fase de desarrollo"}
              {entrada.tipo === "archivo" && "Archivo individual"}
              {entrada.sha256 && ` • ${entrada.sha256.slice(0, 8)}`}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function ArbolExplorador({
  entradas,
  expandedIds,
  onToggle,
}: {
  entradas: EntradaManifiesto[];
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
}) {
  const raices = entradas.filter((e) => !e.padreId);
  const hijosPorPadre = useMemo(() => {
    const mapa = new Map<string, EntradaManifiesto[]>();
    for (const e of entradas) {
      if (e.padreId) {
        const hijos = mapa.get(e.padreId) || [];
        hijos.push(e);
        mapa.set(e.padreId, hijos);
      }
    }
    return mapa;
  }, [entradas]);

  function renderizarNodo(entrada: EntradaManifiesto, nivel = 0) {
    if (!entrada.padreId && nivel > 0) return null;
    const hijos = hijosPorPadre.get(entrada.id) || [];
    const mostrarHijos = nivel > 0 || expandedIds.has(entrada.padreId || entrada.id);

    return (
      <div key={entrada.id}>
        <EntradaItem
          entrada={entrada}
          nivel={nivel}
          expandedIds={expandedIds}
          onToggle={onToggle}
        />
        {mostrarHijos && hijos.length > 0 && (
          <div className="ml-4 mt-1 space-y-px">
            {hijos.map((hijo) => renderizarNodo(hijo, nivel + 1))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-px">
      {raices.map((raiz) => {
        const hijos = hijosPorPadre.get(raiz.id) || [];
        const mostrarHijos = expandedIds.has(raiz.id);
        return (
          <div key={raiz.id}>
            <EntradaItem
              entrada={raiz}
              nivel={0}
              expandedIds={expandedIds}
              onToggle={onToggle}
            />
            {mostrarHijos && hijos.length > 0 && (
              <div className="ml-4 mt-1 space-y-px">
                {hijos.map((hijo) => renderizarNodo(hijo, 1))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export interface CapasCuentaPanelProps {
  registro?: RegistroCapasCuenta;
  arbol?: ArbolCapa;
  loading?: boolean;
  error?: string;
  onRefresh?: () => void;
  showEmpty?: boolean;
}

export function CapasCuentaPanel({
  registro,
  arbol,
  loading,
  error,
  onRefresh,
  showEmpty = true,
}: CapasCuentaPanelProps) {
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const capasListas = registro?.capas || [];
  const todasEntradas = useMemo(() => {
    const entradas: EntradaManifiesto[] = [];
    if (arbol) {
      entradas.push(...arbol.categorias, ...arbol.proyectos, ...arbol.etapas, ...arbol.archivos);
    }
    return entradas;
  }, [arbol]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center p-8 text-muted-foreground">
        <RefreshCw className="w-8 h-8 animate-spin mb-3 text-primary" />
        <p className="text-sm">Cargando capas de tu cuenta...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center p-8 rounded-xl border border-amber-500/20 bg-amber-500/5">
        <AlertCircle className="w-8 h-8 mb-3 text-amber-400" />
        <p className="text-sm text-amber-200 mb-2">{error}</p>
        <p className="text-xs text-muted-foreground">
          No se pudieron cargar los datos de las capas desde las fuentes remotas.
        </p>
        {onRefresh && (
          <Button
            onClick={onRefresh}
            variant="outline"
            size="sm"
            className="mt-3 gap-2 border-amber-500/30 text-amber-200 hover:bg-amber-500/10 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Reintentar
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-gray-200 flex items-center gap-2">
            <Folder className="w-5 h-5 text-primary" />
            Capas de mi cuenta
          </h3>
          <p className="text-xs text-muted-foreground mt-1">
            Tus capas personales sincronizadas desde Maggabox y Drive.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onRefresh && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onRefresh}
              className="gap-1.5 text-muted-foreground hover:text-white hover:bg-white/5 cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Actualizar
            </Button>
          )}
        </div>
      </div>

      {capasListas.length === 0 ? (
        showEmpty ? (
          <div className="flex flex-col items-center justify-center p-8 rounded-xl border border-dashed border-white/10 bg-white/5">
            <Folder className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm text-muted-foreground mb-2">No tienes capas registradas</p>
            <p className="text-xs">Las capas se crean automáticamente al sincronizar desde Drive o Maggabox.</p>
          </div>
        ) : null
      ) : (
        <div className="space-y-3">
          {capasListas.map((capa) => (
            <Collapsible key={capa.id} className="border border-white/10 rounded-xl overflow-hidden">
              <CollapsibleTrigger asChild>
                <div className="flex items-center gap-3 px-4 py-3 bg-black/20 hover:bg-black/30 transition-colors cursor-pointer">
                  <div className="flex items-center gap-2">
                    <Folder className="w-4 h-4 text-primary" />
                    <ChevronDown
                      className={cn(
                        "w-4 h-4 transition-transform duration-200",
                        expandedIds.has(capa.id) ? "rotate-180" : ""
                      )}
                    />
                  </div>
                  <span className="text-sm font-medium text-gray-200">{capa.nombre}</span>
                  <Badge variant="outline" className="ml-auto text-xs">
                    {capa.nodo}
                  </Badge>
                </div>
              </CollapsibleTrigger>
              <CollapsibleContent className="px-4 pb-3">
                <div className="bg-black/10 rounded-lg border border-white/5 overflow-hidden">
                  <ArbolExplorador
                    entradas={todasEntradas}
                    expandedIds={expandedIds}
                    onToggle={toggleExpand}
                  />
                </div>
              </CollapsibleContent>
            </Collapsible>
          ))}
        </div>
      )}

      {showingStatus && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t border-white/5">
          <CheckCircle className="w-3 h-3 text-emerald-400" />
          <span>Datos actualizados en tiempo real</span>
        </div>
      )}
    </div>
  );
}

const showingStatus = false;