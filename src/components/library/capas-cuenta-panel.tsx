"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import { HardDrive, Folder, Loader2, Shield, Database, ExternalLink } from "lucide-react";

interface ManifestFile {
  id: string;
  nombre: string;
  extension: string;
  tamanio: number;
  mtime: string;
  origen: "maggabox" | "drive" | "ambos";
  estado: "en-linea" | "fuera-de-linea" | "sesion-caducada";
}

interface ManifestProyecto {
  id: string;
  nombre: string;
  categoria: string;
  etapas: string[];
  archivos: ManifestFile[];
}

interface CapasDeMiCuentaPanelProps {
  categoria?: string;
  proyectos?: ManifestProyecto[];
  loading?: boolean;
  error?: string | null;
}

export function CapasDeMiCuentaPanel({
  categoria,
  proyectos: initialProyectos,
  loading,
  error,
}: CapasDeMiCuentaPanelProps) {
  const [proyectos, setProyectos] = useState<ManifestProyecto[]>(initialProyectos || []);
  const [loadingState, setLoadingState] = useState(loading !== undefined ? loading : (initialProyectos === undefined));
  const [sinConexion, setSinConexion] = useState(false);
  const [modo, setModo] = useState<"neurona" | "drive">("neurona");
  const [errorState, setErrorState] = useState<string | null>(error || null);

  useEffect(() => {
    if (initialProyectos !== undefined) {
      setProyectos(initialProyectos);
      setLoadingState(false);
      return;
    }

    const cargarCapas = async () => {
      setLoadingState(true);
      setSinConexion(false);
      setErrorState(null);

      try {
        const respuesta = await fetch("/api/library/capas", {
          method: "GET",
          headers: {
            "Accept": "application/json",
          },
        });

        if (!respuesta.ok) {
          throw new Error("Error al cargar capas");
        }

        const datos = await respuesta.json();
        setProyectos(datos.proyectos || []);
        setModo("neurona");
      } catch (error) {
        try {
          const driveResponse = await fetch("/api/library/capas/drive", {
            method: "GET",
            headers: {
              "Accept": "application/json",
            },
          });

          if (!driveResponse.ok) {
            throw new Error("Error al cargar capas de Drive");
          }

          const driveData = await driveResponse.json();
          setProyectos(driveData.proyectos || []);
          setModo("drive");
        } catch (driveError) {
          setSinConexion(true);
        } finally {
          setLoadingState(false);
        }
      }
    };

    cargarCapas();
  }, [initialProyectos]);

  const proyectosFiltrados = proyectos.filter((p) => {
    if (categoria && p.categoria !== categoria) return false;
    return true;
  });

  if (loadingState) {
    return (
      <GlassCard className="p-6 text-center">
        <Loader2 className="w-8 h-8 animate-spin mx-auto mb-4" />
        <p className="text-muted-foreground">Cargando capas de mi cuenta...</p>
      </GlassCard>
    );
  }

  if (sinConexion || errorState) {
    return (
      <GlassCard className="p-6 text-center">
        <Shield className="w-12 h-12 mx-auto mb-4 text-muted-foreground" />
        <p className="text-muted-foreground">
          {errorState || "No hay conexión a la neurona."}
        </p>
        <p className="text-sm text-muted-foreground mt-2">
          Las capas de Drive están disponibles{" "}
          <a
            href="https://drive.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline cursor-pointer"
          >
            desde Drive
          </a>
        </p>
      </GlassCard>
    );
  }

  if (proyectosFiltrados.length === 0) {
    return (
      <GlassCard className="p-8 text-center">
        <Database className="w-12 h-12 mb-4 opacity-50" />
        {modo === "neurona"
          ? "No hay capas registradas en la neurona. Se sincronizarán desde la Maggabox cuando esté disponible."
          : "No hay capas de Drive disponibles. Verifica tu sesión de Drive."}
        <button
          onClick={() => window.location.reload()}
          className="mt-4 px-4 py-2 rounded-full border border-primary/50 text-primary hover:bg-primary/10 cursor-pointer text-sm font-medium"
        >
          Reintentar
        </button>
      </GlassCard>
    );
  }

  return (
    <Card className="p-4">
      <CardHeader>
        <CardTitle>
          <HardDrive className="w-4 h-4 mr-2" /> Capas de mi cuenta
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4">
          {proyectosFiltrados.map((proyecto) => (
            <div
              key={proyecto.id}
              className="border rounded-lg p-4 cursor-pointer hover:shadow-md transition-shadow"
            >
              <div className="flex items-start gap-3">
                <div className="text-2xl">{proyecto.categoria === "produccion-starseed" ? "🌟" : "📁"}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="font-medium text-base">{proyecto.nombre}</h3>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {proyecto.etapas.length > 0
                      ? `${proyecto.etapas.length} etapa${proyecto.etapas.length > 1 ? "s" : ""} definidas`
                      : "Sin etapas definidas"}
                  </p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {proyecto.archivos?.length > 0 ? (
                      proyecto.archivos.map((archivo) => (
                        <Badge key={archivo.id} variant="outline" className="text-xs">
                          {archivo.origen}: {archivo.estado}
                        </Badge>
                      ))
                    ) : (
                      <span className="text-xs text-muted-foreground">Sin archivos</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}