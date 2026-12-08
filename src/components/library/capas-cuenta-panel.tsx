"use client";

import { useMemo } from "react";
import { BookOpen, Folder, HardDrive, User, Loader2, AlertCircle } from "lucide-react";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useMyLibraryDestinations, libraryRef, type LibraryDestination } from "@/lib/library/entity-library";
import { useCapasCuenta, type Capa, CapaIdentidad } from "@/lib/library/capas-cuenta";
import { useActiveProfile } from "@/lib/profiles/profiles";
import { cn } from "@/lib/utils";

export interface CapaCuentaConBloques extends Capa {
  manifiesto?: {
    proyectos: Array<{
      id: string;
      nombre: string;
      etapas: Array<{
        id: string;
        nombre: string;
        archivos: Array<{
          id: string;
          nombre: string;
          ruta: string;
          tipo: string;
        }>;
      }>;
    }>;
  };
}

const INSIGNIAS: Record<string, { icon: React.ElementType; label: string; color: string }> = {
  maggabox: {
    icon: HardDrive,
    label: "Maggabox",
    color: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
  },
  drive: {
    icon: Cloud,
    label: "Drive",
    color: "bg-blue-500/20 text-blue-300 border-blue-500/30",
  },
  "diff:online": {
    icon: User,
    label: "En línea",
    color: "bg-green-500/20 text-green-300 border-green-500/30",
  },
  "diff:offline": {
    icon: AlertCircle,
    label: "Fuera de línea",
    color: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  },
};

function Cloud() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 16.589A3.31 3.31 0 0 1 18.364 15c-1.43 0-2.625-.843-3.176-2c-.428-.874-.65-1.858-.65-2.82 0-2.279 1.866-4.146 4.146-4.146 1.162 0 2.228.436 3.017 1.164A3.314 3.314 0 0 1 22 9.41c0 1.852-1.152 3.428-2.734 4.11Z" />
      <path d="M14.5 15v-4.175A3.31 3.31 0 0 0 12.836 7c-1.43 0-2.625.843-3.176 2-.428.874-.65 1.858-.65 2.82 0 2.279 1.866 4.146 4.146 4.146h.014" />
    </svg>
  );
}

function Insignia({
  origen,
  online,
}:
  | { origen: "maggabox" | "drive"; online: boolean }
  | { origen: "diff:online" | "diff:offline" }
) {
  const info = INSIGNIAS[origen];
  const Icon = info.icon;
  return (
    <Badge variant="outline" className={cn(info.color, "text-xs")}>
      <Icon className="w-3 h-3 mr-1" />
      {info.label}
    </Badge>
  );
}

export function CapasCuentaPanel() {
  const { destinations, loading: destinosLoading } = useMyLibraryDestinations();
  const { profile: perfilActivo } = useActiveProfile();
  const { capas, loading, error, nodeOnline } = useCapasCuenta();

  const usuarioRef = useMemo(() => {
    if (!perfilActivo && destinations.length > 0) {
      return destinations.find((d) => d.ref.kind === "user")?.ref ?? null;
    }
    if (perfilActivo) return { kind: "profile" as const, id: perfilActivo.id } as const;
    return null;
  }, [perfilActivo, destinations]);

  const esPersonal = usuarioRef?.kind === "user" || usuarioRef?.kind === "profile";

  const capasVisibles = useMemo(() => {
    if (loading) return [];
    if (!esPersonal) return [];
    if (destinosLoading) return [];
    return capas;
  }, [loading, esPersonal, capas, destinosLoading]);

  const mostrarEstadoVacio = useMemo(() => {
    if (loading) return "cargando";
    if (error) return "error";
    if (!nodeOnline && !esPersonal) return "sin-sesion";
    if (esPersonal && capas.length === 0) return "sin-capas";
    if (!esPersonal && !usuarioRef) return "perfil-requerido";
    return null;
  }, [loading, error, nodeOnline, esPersonal, capas.length, usuarioRef]);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <BookOpen className="w-4 h-4 text-primary" />
        <h2 className="text-lg font-bold text-white">Capas de mi cuenta</h2>
        <Badge variant="outline" className="text-xs">{destinosLoading ? "Cargando…" : (esPersonal ? "Personal" : "Seleccione")}</Badge>
      </div>

      {mostrarEstadoVacio === "cargando" && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          Cargando capas de la cuenta…
        </div>
      )}

      {mostrarEstadoVacio === "error" && (
        <GlassCard className="p-4 border-amber-500/20 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-300 mt-0.5" />
            <div>
              <p className="text-sm text-amber-200">Error al cargar las capas</p>
              <p className="text-xs text-amber-300/80 mt-0.5">{error}</p>
            </div>
          </div>
        </GlassCard>
      )}

      {mostrarEstadoVacio === "sin-capas" && (
        <GlassCard className="p-6 text-center border-white/10 bg-white/5">
          <Folder className="w-8 h-8 mx-auto mb-3 opacity-30" />
          <p className="text-sm text-muted-foreground">Tu cuenta aún no tiene capas sincronizadas.</p>
          <p className="text-xs mt-2">Las capas se crean desde la Maggabox o se sincronizan desde Drive.</p>
        </GlassCard>
      )}

      {mostrarEstadoVacio === "perfil-requerido" && (
        <GlassCard className="p-4 border-amber-500/20 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <User className="w-5 h-5 text-amber-300 mt-0.5" />
            <div>
              <p className="text-sm text-amber-200">Seleccione su perfil activo</p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                Los cerebros de contexto se configuran por perfil. Cambie a «Mi biblioteca» en el selector para ajustar las capas.
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {mostrarEstadoVacio === "sin-sesion" && (
        <GlassCard className="p-6 text-center border-white/10 bg-white/5">
          <p className="text-sm text-muted-foreground">Inicie sesión para ver y sincronizar sus capas.</p>
        </GlassCard>
      )}

      {!loading && !error && !destinosLoading && !esPersonal && (
        <GlassCard className="p-4 border-amber-500/20 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <User className="w-5 h-5 text-amber-300 mt-0.5" />
            <div>
              <p className="text-sm text-amber-200">Los cerebros de contexto se configuran por perfil</p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                Los cerebros de contexto se configuran por perfil. Cambie a «Mi biblioteca» en el selector para ajustar las capas.
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {!loading && !error && !destinosLoading && esPersonal && !nodeOnline && (
        <GlassCard className="p-4 border-amber-500/20 bg-amber-500/5">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-300 mt-0.5" />
            <div>
              <p className="text-sm text-amber-200">Sin nodo en línea</p>
              <p className="text-xs text-amber-300/80 mt-0.5">
                No se pudieron conectar a los nodos de almacenamiento. Algunas capas podrían no estar disponibles.
              </p>
            </div>
          </div>
        </GlassCard>
      )}

      {!loading && !error && capasVisibles.length > 0 && (
        <div className="grid gap-4">
          {capasVisibles.map((capa) => (
            <GlassCard key={capa.id} className="p-4 border-white/10 bg-gradient-to-br from-white/5 to-transparent">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-2">
                    <h3 className="text-sm font-semibold text-gray-200">{capa.nombre}</h3>
                    <Insignia origen={capa.origen} online={capa.nodoOnline} />
                    {capa.nodoOnline && capa.origen === "maggabox" && capa.origen !== "drive" && (
                      <Insignia origen="diff:online" online={true} />
                    )}
                    {!capa.nodoOnline && (
                      <Insignia origen="diff:offline" online={false} />
                    )}
                  </div>
                  {capa.canales.length > 0 && (
                    <p className="text-xs text-muted-foreground mb-2">{capa.canales.join(" · ")}</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    Ruta: <span className="font-mono text-gray-300">{capa.ruta}</span>
                  </p>
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </section>
  );
}