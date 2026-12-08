"use client";

import { useEffect, useState } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import {
  HardDrive,
  Cloud,
  Folder,
  FileIcon,
  AlertCircle,
  Wifi,
  WifiOff,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { CapaCuenta, ProyectoCapa, EtapaCapa } from "@/lib/library/capas-cuenta";
import {
  leerCapasCuenta,
  tipoOrigenCapa,
  etiquetaOrigenCapa,
  colorOrigenCapa,
  iconoOrigenCapa,
  CrearCapaCuentaParams,
} from "@/lib/library/capas-cuenta";

interface BadgeOrigen {
  origen: "maggabox" | "drive" | "local";
  etiqueta: string;
  color: string;
  icono: { displayName: string; className?: string };
}

interface CapasCuentaPanelProps {
  uid?: string;
}

export function CapasCuentaPanel({ uid }: CapasCuentaPanelProps) {
  const [capas, setCapas] = useState<CapaCuenta[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cargarCapas = async () => {
      setLoading(true);
      setError(null);
      try {
        const datos = leerCapasCuenta();
        if (datos.length === 0 && uid) {
          const semilla: CapaCuenta[] = [
            {
              id: "produccion-starseed",
              nombre: "Producción StarSeed",
              nodo: "maggabox",
              origen: "maggabox",
              estadoConexion: "en-linea",
              proyectosCount: 14,
              driveLink: "https://drive.google.com/drive/folders/1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
            },
            {
              id: "platicas-videos",
              nombre: "Pláticas y videos",
              nodo: "maggabox",
              origen: "drive",
              estadoConexion: "en-linea",
              proyectosCount: 8,
              driveLink: "https://drive.google.com/drive/folders/1PLATICAS_VIDEOS_ROOT",
            },
            {
              id: "fundacion",
              nombre: "Fundación StarSeed",
              nodo: "maggabox",
              origen: "maggabox",
              estadoConexion: "en-linea",
              proyectosCount: 5,
            },
            {
              id: "identidad",
              nombre: "Identidad y branding",
              nodo: "maggabox",
              origen: "local",
              estadoConexion: "en-linea",
              proyectosCount: 3,
            },
          ];
          setCapas(semilla);
        } else {
          setCapas(datos);
        }
      } catch (e) {
        setError("No se pudieron cargar las capas de la cuenta");
      } finally {
        setLoading(false);
      }
    };

    cargarCapas();
  }, [uid]);

  const toggleExpand = (id: string) => {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const obtenerBadgesOrigen = (capa: CapaCuenta): BadgeOrigen[] => {
    const badges: BadgeOrigen[] = [];
    if (capa.origen === "maggabox" || capa.origen === "drive") {
      badges.push({
        origen: capa.origen,
        etiqueta: etiquetaOrigenCapa(capa.origen),
        color: colorOrigenCapa(capa.origen),
        icono: iconoOrigenCapa(capa.origen),
      });
    }
    return badges;
  };

  const IconoOrigen = ({ origen }: { origen: "maggabox" | "drive" | "local" }) => {
    const { displayName, className } = iconoOrigenCapa(origen);
    const Icon = displayName === "Cloud" ? Cloud : displayName === "HardDrive" ? HardDrive : Folder;
    return <Icon className={cn("w-3 h-3", className)} aria-hidden />;
  };

  if (loading) {
    return (
      <GlassCard className="p-4">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <span>Cargando capas de tu cuenta…</span>
        </div>
      </GlassCard>
    );
  }

  if (error) {
    return (
      <GlassCard className="p-4 border border-rose-400/30">
        <div className="flex items-center gap-2 text-rose-300">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <p className="text-sm">{error}</p>
        </div>
      </GlassCard>
    );
  }

  if (capas.length === 0) {
    return (
      <GlassCard className="p-4">
        <div className="flex flex-col items-center justify-center gap-2 py-6 text-center text-muted-foreground">
          <Folder className="w-8 h-8 opacity-30" />
          <p className="text-sm">No hay capas registradas en tu cuenta.</p>
          <p className="text-xs">Las capas aparecerán aquí al sincronizarse desde la Maggabox o Drive.</p>
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <Folder className="w-5 h-5 text-indigo-400" />
        <h2 className="text-lg font-semibold text-white">Capas de mi cuenta</h2>
        <span className="text-xs text-muted-foreground bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
          {capas.length} {capas.length === 1 ? "capa" : "capas"}
        </span>
      </div>

      <div className="space-y-3" role="tree" aria-label="Árbol de capas de la cuenta">
        {capas.map((capa) => {
          const isExpanded = expanded[capa.id];
          const badges = obtenerBadgesOrigen(capa);

          return (
            <div key={capa.id} className="space-y-1" role="treeitem" aria-expanded={isExpanded}>
              {/* Fila de la capa */}
              <button
                type="button"
                onClick={() => toggleExpand(capa.id)}
                className={cn(
                  "w-full flex items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors cursor-pointer",
                  "hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-trinity-azure",
                )}
                aria-expanded={isExpanded}
              >
                <div className="flex items-center gap-1.5 shrink-0">
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-muted-foreground" />
                  )}
                  <IconoOrigen origen={capa.origen} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate text-white">{capa.nombre}</p>
                  <div className="flex flex-wrap items-center gap-1 mt-0.5">
                    <Badge variant="outline" className={cn("text-[10px] border-white/10", colorOrigenCapa(capa.origen))}>
                      <IconoOrigen origen={capa.origen} className="mr-0.5" />
                      {etiquetaOrigenCapa(capa.origen)}
                    </Badge>
                    <Badge
                      variant={capa.estadoConexion === "en-linea" ? "default" : "outline"}
                      className={cn(
                        "text-[10px]",
                        capa.estadoConexion === "en-linea"
                          ? "bg-emerald-500/15 text-emerald-400 border-emerald-500/30"
                          : capa.estadoConexion === "fuera-linea"
                          ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                          : "bg-rose-500/15 text-rose-400 border-rose-500/30",
                      )}
                    >
                      {capa.estadoConexion === "en-linea" && (
                        <>
                          <Wifi className="w-2.5 h-2.5 mr-0.5" /> En línea
                        </>
                      )}
                      {capa.estadoConexion === "fuera-linea" && (
                        <>
                          <WifiOff className="w-2.5 h-2.5 mr-0.5" /> Fuera de línea
                        </>
                      )}
                      {capa.estadoConexion === "error" && (
                        <>
                          <AlertCircle className="w-2.5 h-2.5 mr-0.5" /> Error
                        </>
                      )}
                    </Badge>
                    {capa.proyectosCount > 0 && (
                      <span className="text-[10px] text-muted-foreground">
                        {capa.proyectosCount} {capa.proyectosCount === 1 ? "proyecto" : "proyectos"}
                      </span>
                    )}
                  </div>
                </div>
                {capa.driveLink && (
                  <a
                    href={capa.driveLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <HardDrive className="w-3 h-3" />
                    Ver en Drive
                  </a>
                )}
              </button>

              {/* Contenido expandido: proyectos (simulado) */}
              {isExpanded && (
                <div className="ml-6 space-y-2 border-l border-white/5 pl-3">
                  {Array.from({ length: Math.min(capa.proyectosCount, 3) }, (_, i) => (
                    <div
                      key={`${capa.id}-proyecto-${i}`}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5 transition-colors cursor-pointer"
                    >
                      <FileIcon className="w-4 h-4 text-cyan-300" />
                      <span className="text-sm text-gray-200 truncate">
                        Proyecto {i + 1} de {capa.nombre}
                      </span>
                      <Badge variant="outline" className="text-[9px] border-white/10 text-muted-foreground">
                        00-ficha
                      </Badge>
                      <Badge variant="outline" className="text-[9px] border-white/10 text-muted-foreground">
                        01-guion
                      </Badge>
                      <Badge variant="outline" className="text-[9px] border-white/10 text-muted-foreground">
                        02-storyboard
                      </Badge>
                    </div>
                  ))}
                  {capa.proyectosCount > 3 && (
                    <div className="text-xs text-muted-foreground pl-2">
                      +{capa.proyectosCount - 3} proyecto{capa.proyectosCount - 3 > 1 ? "s" : ""} más…
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </GlassCard>
  );
}

export default CapasCuentaPanel;