"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import {
  type ProduccionStarSeed,
  CATEGORIAS_PRODUCCION,
  obtenerEstadoDisplay,
} from "@/lib/library/store";

const CATEGORIAS_MAP: Record<string, { label: string; emoji: string }> = {
  peliculas: { label: "Películas y ensayos", emoji: "🎬" },
  explicativos: { label: "Explicativos del OS", emoji: "📖" },
  redes: { label: "Redes y piezas cortas", emoji: "🔗" },
  identidad: { label: "Identidad y personajes", emoji: "👤" },
  alcance: { label: "Alcance y comunidad", emoji: "🌍" },
  "banco-ideas": { label: "Banco de ideas", emoji: "💡" },
};

interface LibraryProjectsProps {
  categoria?: string;
  estado?: string;
  onProjectClick?: (proyecto: ProduccionStarSeed) => void;
}

export function LibraryProjects({ categoria, estado, onProjectClick }: LibraryProjectsProps) {
  const [proyectos, setProyectos] = useState<ProduccionStarSeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);

  useEffect(() => {
    const cargarProyectos = async () => {
      setLoading(true);
      try {
        const respuesta = await fetch("/api/library/produccion");
        if (!respuesta.ok) {
          throw new Error("Error al cargar proyectos");
        }
        const datos = await respuesta.json();
        setProyectos(datos.casos || []);
      } catch {
        setSinConexion(true);
      } finally {
        setLoading(false);
      }
    };

    cargarProyectos();
  }, []);

  const proyectosFiltrados = proyectos.filter((p) => {
    if (categoria && p.categoria !== categoria) return false;
    if (estado && p.estado !== estado) return false;
    return true;
  });

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Producción StarSeed</CardTitle>
          <CardDescription>Cargando proyectos de la capa personal...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (sinConexion || proyectos.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Producción StarSeed</CardTitle>
          <CardDescription>
            {sinConexion
              ? "No hay conexión a la neurona para cargar proyectos en tiempo real."
              : "No hay proyectos en la capa personal"}
          </CardDescription>
        </CardHeader>
        {sinConexion && (
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Los enlaces de Drive están disponibles en:{" "}
              <a
                href="https://drive.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline cursor-pointer"
              >
                StarSeed Almacen
              </a>
            </p>
          </CardContent>
        )}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Producción StarSeed</CardTitle>
        <CardDescription>Proyectos ordenados y fichas vivas</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4">
          {proyectosFiltrados.map((proyecto) => {
            const categoriaInfo = CATEGORIAS_MAP[proyecto.categoria] || CATEGORIAS_MAP["banco-ideas"];
            const estadoActual = proyecto.etapas.length > 0 ? "en-trabajo" : proyecto.estado;

            return (
              <div
                key={proyecto.id}
                className="border rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                onClick={() => onProjectClick?.(proyecto)}
              >
                <div className="flex items-start gap-3">
                  <div className="text-2xl">{categoriaInfo.emoji}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-medium text-base">{proyecto.nombre}</h3>
                      {proyecto.hay && (
                        <Badge variant="secondary" className="text-xs">
                          Instalado
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {obtenerEstadoDisplay(estadoActual)}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {proyecto.falta.join(", ") || "Falta definir etapas"}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {proyecto.tags?.slice(0, 3).map((tag: string) => (
                        <Badge key={tag} variant="outline" className="text-xs">
                          #{tag}
                        </Badge>
                      ))}
                    </div>
                    {proyecto.driveLink && (
                      <a
                        href={proyecto.driveLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer mt-2"
                      >
                        <ExternalLink className="h-3 w-3" /> Ver en Drive
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export default LibraryProjects;