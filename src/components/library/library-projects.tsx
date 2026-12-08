"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ExternalLink, Folder, File, ChevronRight, Eye, ArrowLeft } from "lucide-react";
import { useEffect, useState, useCallback } from "react";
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

interface ArchivoCapa {
  nombre: string;
  ruta: string;
  tipo: "archivo" | "carpeta";
  extension?: string;
  tamaño?: number;
  modificado?: string;
  driveLink?: string | null;
}

interface ArbolCapa {
  ruta: string;
  items: ArchivoCapa[];
}

interface LibraryProjectsProps {
  categoria?: string;
  estado?: string;
  onProjectClick?: (proyecto: ProduccionStarSeed) => void;
  capa?: string;
  ruta?: string;
  archivo?: string;
}

function formatearTamaño(bytes?: number): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatearFecha(iso?: string): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("es-ES", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "—";
  }
}

function obtenerIconoArchivo(extension?: string): React.ReactNode {
  const ext = extension?.toLowerCase();
  if (!ext) return <File className="w-5 h-5 text-cyan-300" />;
  if (["png", "jpg", "jpeg", "webp", "svg", "gif"].includes(ext)) return <File className="w-5 h-5 text-green-300" />;
  if (["mp4", "webm", "mov"].includes(ext)) return <File className="w-5 h-5 text-purple-300" />;
  if (["md", "txt"].includes(ext)) return <File className="w-5 h-5 text-amber-300" />;
  if (["json", "js", "ts", "html", "css"].includes(ext)) return <File className="w-5 h-5 text-blue-300" />;
  if (["pdf"].includes(ext)) return <File className="w-5 h-5 text-red-300" />;
  return <File className="w-5 h-5 text-cyan-300" />;
}

function esPrevisualizable(extension?: string): boolean {
  const ext = extension?.toLowerCase();
  if (!ext) return false;
  return [
    "md", "txt", "json", "js", "ts", "html", "css",
    "png", "jpg", "jpeg", "webp", "svg", "gif",
    "mp4", "webm", "mov",
    "pdf",
  ].includes(ext);
}

export function LibraryProjects({
  categoria,
  estado,
  onProjectClick,
  capa,
  ruta: rutaInicial = "",
  archivo: archivoInicial,
}: LibraryProjectsProps) {
  const [proyectos, setProyectos] = useState<ProduccionStarSeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);

  const [arbol, setArbol] = useState<ArbolCapa | null>(null);
  const [loadingArbol, setLoadingArbol] = useState(false);
  const [historialRutas, setHistorialRutas] = useState<string[]>([]);
  const [previsualizacion, setPrevisualizacion] = useState<{
    contenido: string;
    mimeType: string;
    nombre: string;
  } | null>(null);

  const capaEsProduccion = capa === "produccion-starseed";

  const cargarProyectos = useCallback(async () => {
    setLoading(true);
    try {
      const respuesta = await fetch("/api/library/produccion");
      if (!respuesta.ok) throw new Error("Error al cargar proyectos");
      const datos = await respuesta.json();
      setProyectos(datos.casos || []);
    } catch {
      setSinConexion(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const cargarArbol = useCallback(async (ruta: string) => {
    if (!capaEsProduccion) return;
    setLoadingArbol(true);
    try {
      const respuesta = await fetch(`/api/library/produccion?capa=${capa}&ruta=${encodeURIComponent(ruta)}`);
      if (!respuesta.ok) throw new Error("Error al cargar carpeta");
      const datos = await respuesta.json();
      setArbol(datos);
      setHistorialRutas((prev) => [...prev, ruta]);
    } catch {
      setArbol(null);
    } finally {
      setLoadingArbol(false);
    }
  }, [capaEsProduccion]);

  const abrirArchivo = useCallback(async (item: ArchivoCapa) => {
    if (!capaEsProduccion || item.tipo !== "archivo") return;
    const rutaArchivo = item.ruta;
    try {
      const respuesta = await fetch(`/api/library/produccion?capa=${capa}&archivo=${encodeURIComponent(rutaArchivo)}`);
      if (!respuesta.ok) throw new Error("Error al leer archivo");
      const datos = await respuesta.json();
      setPrevisualizacion({
        contenido: datos.contenido,
        mimeType: datos.mimeType,
        nombre: item.nombre,
      });
    } catch {
      // Silenciar error, el usuario verá que no se abre
    }
  }, [capaEsProduccion]);

  const irAtras = useCallback(() => {
    setHistorialRutas((prev) => {
      if (prev.length <= 1) return prev;
      const nuevo = [...prev];
      nuevo.pop();
      const anterior = nuevo[nuevo.length - 1];
      cargarArbol(anterior);
      return nuevo;
    });
  }, [cargarArbol]);

  const irA = useCallback((ruta: string) => {
    cargarArbol(ruta);
  }, [cargarArbol]);

  useEffect(() => {
    cargarProyectos();
  }, [cargarProyectos]);

  useEffect(() => {
    if (capaEsProduccion) {
      cargarArbol(rutaInicial);
    }
  }, [capaEsProduccion, rutaInicial, cargarArbol]);

  useEffect(() => {
    if (capaEsProduccion && archivoInicial) {
      const item: ArchivoCapa = {
        nombre: archivoInicial.split("/").pop() || archivoInicial,
        ruta: archivoInicial,
        tipo: "archivo",
        extension: archivoInicial.split(".").pop(),
      };
      abrirArchivo(item);
    }
  }, [capaEsProduccion, archivoInicial, abrirArchivo]);

  if (capaEsProduccion) {
    if (loadingArbol && !arbol) {
      return (
        <Card>
          <CardHeader>
            <CardTitle>Producción StarSeed</CardTitle>
            <CardDescription>Cargando carpeta de la capa personal...</CardDescription>
          </CardHeader>
        </Card>
      );
    }

    if (!arbol) {
      return (
        <Card>
          <CardHeader>
            <CardTitle>Producción StarSeed</CardTitle>
            <CardDescription>No se pudo cargar la capa personal</CardDescription>
          </CardHeader>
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
        </Card>
      );
    }

    const rutaActual = arbol.ruta;
    const partesRuta = rutaActual ? rutaActual.split("/") : [];
    const breadcrumbs = partesRuta.map((_, i) => ({
      nombre: partesRuta[i],
      ruta: partesRuta.slice(0, i + 1).join("/"),
    }));

    return (
      <Card>
        <CardHeader className="flex flex-col gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <CardTitle className="text-base">Producción StarSeed</CardTitle>
            <Badge variant="outline" className="text-xs">
              {capa}
            </Badge>
          </div>
          <CardDescription>Capa personal desde la Maggabox</CardDescription>

          <nav className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap" aria-label="Navegación">
            <button
              onClick={() => irA("")}
              className="hover:text-white cursor-pointer transition-colors"
            >
              Inicio
            </button>
            {breadcrumbs.map((parte, i) => (
              <span key={parte.ruta} className="flex items-center gap-1">
                <ChevronRight className="w-3 h-3" />
                <button
                  onClick={() => irA(parte.ruta)}
                  className={i === breadcrumbs.length - 1 ? "text-white font-medium pointer-events-none" : "hover:text-white cursor-pointer transition-colors"}
                >
                  {parte.nombre}
                </button>
              </span>
            ))}
          </nav>
        </CardHeader>

        <CardContent>
          {previsualizacion && (
            <div className="mb-4 p-4 bg-black/30 border border-white/10 rounded-lg max-h-96 overflow-auto">
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-medium">{previsualizacion.nombre}</h4>
                <Button variant="ghost" size="icon" onClick={() => setPrevisualizacion(null)} className="cursor-pointer">
                  <ExternalLink className="w-4 h-4" />
                </Button>
              </div>
              <pre className="whitespace-pre-wrap text-sm text-gray-200 font-mono max-h-80 overflow-auto">
                {previsualizacion.contenido}
              </pre>
            </div>
          )}

          <div className="grid gap-2">
            {arbol.items.map((item) => (
              <div
                key={item.ruta}
                className="flex items-center gap-3 p-3 border rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
                onClick={() => item.tipo === "carpeta" ? irA(item.ruta) : abrirArchivo(item)}
              >
                <div className="flex-shrink-0">
                  {item.tipo === "carpeta" ? (
                    <Folder className="w-6 h-6 text-amber-300" />
                  ) : (
                    obtenerIconoArchivo(item.extension)
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-sm truncate">{item.nombre}</p>
                  <p className="text-xs text-muted-foreground flex gap-2">
                    <span>{item.tipo === "carpeta" ? "Carpeta" : "Archivo"}</span>
                    <span>•</span>
                    <span>{formatearTamaño(item.tamaño)}</span>
                    <span>•</span>
                    <span>{formatearFecha(item.modificado)}</span>
                  </p>
                </div>
                {item.tipo === "archivo" && esPrevisualizable(item.extension) && (
                  <Button variant="ghost" size="icon" className="cursor-pointer" onClick={(e) => { e.stopPropagation(); abrirArchivo(item); }}>
                    <Eye className="w-4 h-4" />
                  </Button>
                )}
                {item.driveLink && (
                  <a
                    href={item.driveLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer"
                  >
                    <ExternalLink className="h-3 w-3" /> Drive
                  </a>
                )}
              </div>
            ))}

            {arbol.items.length === 0 && (
              <div className="text-center text-muted-foreground py-8">
                <Folder className="w-10 h-10 mx-auto mb-2 opacity-30" />
                <p>Esta carpeta está vacía</p>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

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

  const proyectosFiltrados = proyectos.filter((p) => {
    if (categoria && p.categoria !== categoria) return false;
    if (estado && p.estado !== estado) return false;
    return true;
  });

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