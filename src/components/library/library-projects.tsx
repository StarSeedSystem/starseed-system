"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import {
  ArrowLeft,
  ChevronRight,
  ExternalLink,
  Eye,
  File,
  Folder,
  Loader2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import type { ProduccionStarSeed } from "@/lib/library/store";
import {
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
  /** Capa personal a abrir (p. ej. "produccion-starseed"). */
  capa?: string;
  /** Ruta dentro de la capa a navegar. */
  ruta?: string;
  /** Archivo de la capa a previsualizar. */
  archivo?: string;
}

interface CapaItem {
  nombre: string;
  tipo: "folder" | "file";
  ruta: string;
  extension?: string;
  tamaño?: number;
  driveLink?: string;
  driveFolderId?: string;
}

interface CapaContenido {
  items: CapaItem[];
  ruta: string;
  capa: string;
  actualizado: string;
  driveFolderId?: string;
}

interface ArchivoCapa {
  contenido: string;
  tipo: "text" | "image" | "video" | "markdown" | "json" | "binary";
  nombre: string;
  ruta: string;
  mime?: string;
  driveLink?: string;
}

const CAPA_NOMBRE = "produccion-starseed";

function shortDate(iso?: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

function humanFileSize(bytes?: number): string {
  if (!bytes) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

function getIconForItem(item: CapaItem) {
  if (item.tipo === "folder") return <Folder className="w-10 h-10 text-amber-200/80" />;
  const ext = item.extension?.toLowerCase();
  if (["png", "jpg", "jpeg", "webp", "gif", "svg", "avif"].includes(ext || ""))
    return <File className="w-10 h-10 text-green-300/80" />;
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext || ""))
    return <File className="w-10 h-10 text-purple-300/80" />;
  if (["md", "markdown", "txt"].includes(ext || ""))
    return <File className="w-10 h-10 text-blue-300/80" />;
  if (["json"].includes(ext || "")) return <File className="w-10 h-10 text-orange-300/80" />;
  return <File className="w-10 h-10 text-cyan-200/80" />;
}

export function LibraryProjects({
  categoria,
  estado,
  onProjectClick,
  capa,
  ruta: rutaProp,
  archivo: archivoProp,
}: LibraryProjectsProps) {
  // ── Rama: capa «Producción StarSeed» (navegar carpeta + vista previa) ──
  if (capa === CAPA_NOMBRE) {
    const [currentRuta, setCurrentRuta] = useState<string>(rutaProp || "");
    const [breadcrumbs, setBreadcrumbs] = useState<{ id: string | null; name: string }[]>([
      { id: null, name: "Producción StarSeed" },
    ]);
    const [contenido, setContenido] = useState<CapaContenido | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [previewArchivo, setPreviewArchivo] = useState<ArchivoCapa | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);

    useEffect(() => {
      const partes = (rutaProp || "").split("/").filter(Boolean);
      const nb: { id: string | null; name: string }[] = [{ id: null, name: "Producción StarSeed" }];
      let acumulada = "";
      for (const parte of partes) {
        acumulada = acumulada ? `${acumulada}/${parte}` : parte;
        nb.push({ id: acumulada, name: parte });
      }
      setBreadcrumbs(nb);
      if (rutaProp && rutaProp !== currentRuta) setCurrentRuta(rutaProp);
    }, [rutaProp, currentRuta]);

    useEffect(() => {
      if (archivoProp && !previewOpen) cargarArchivo(archivoProp);
    }, [archivoProp, previewOpen]);

    const cargarCarpeta = useCallback(async (ruta: string) => {
      setLoading(true);
      setError(null);
      try {
        const respuesta = await fetch(
          `/api/library/produccion?accion=carpeta&ruta=${encodeURIComponent(ruta)}`,
        );
        if (!respuesta.ok) throw new Error("Error al cargar la carpeta");
        setContenido(await respuesta.json());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error desconocido");
      } finally {
        setLoading(false);
      }
    }, []);

    const cargarArchivo = useCallback(async (rutaArchivo: string) => {
      try {
        const respuesta = await fetch(
          `/api/library/produccion?accion=archivo&ruta=${encodeURIComponent(rutaArchivo)}`,
        );
        if (!respuesta.ok) throw new Error("Error al cargar el archivo");
        const datos = await respuesta.json();
        setPreviewArchivo(datos);
        setPreviewOpen(true);
      } catch (err) {
        console.error("Error cargando archivo:", err);
      }
    }, []);

    useEffect(() => {
      cargarCarpeta(currentRuta);
    }, [currentRuta, cargarCarpeta]);

    const getDriveUrl = useCallback((item: CapaItem, folderDriveId?: string) => {
      if (item.driveLink) return item.driveLink;
      if (item.driveFolderId) return `https://drive.google.com/drive/folders/${item.driveFolderId}`;
      if (folderDriveId) return `https://drive.google.com/drive/folders/${folderDriveId}`;
      return null;
    }, []);

    const handleFolderClick = (item: CapaItem) => {
      if (item.tipo === "folder") {
        setCurrentRuta(item.ruta);
        setBreadcrumbs([...breadcrumbs, { id: item.ruta, name: item.nombre }]);
      }
    };

    const handleFileClick = (item: CapaItem) => {
      if (item.tipo === "file") cargarArchivo(item.ruta);
    };

    const handleBreadcrumbClick = (index: number) => {
      const target = breadcrumbs[index];
      setCurrentRuta(target.id || "");
      setBreadcrumbs(breadcrumbs.slice(0, index + 1));
    };

    const handlePreviewClose = () => {
      setPreviewOpen(false);
      setPreviewArchivo(null);
    };

    const renderPreview = () => {
      if (!previewArchivo || !previewOpen) return null;
      const { contenido, tipo, nombre, mime, driveLink } = previewArchivo;
      return (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          onClick={handlePreviewClose}
        >
          <div
            className="w-full max-w-4xl max-h-[90vh] bg-black/95 border border-white/10 rounded-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-white/10">
              <h3 className="font-semibold text-white truncate pr-4">{nombre}</h3>
              <div className="flex items-center gap-2">
                {driveLink && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5 cursor-pointer"
                    onClick={() => {
                      window.open(driveLink!, "_blank", "noopener,noreferrer");
                    }}
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Abrir en Google Drive
                  </Button>
                )}
                <Button variant="ghost" size="icon" className="cursor-pointer" onClick={handlePreviewClose}>
                  <Eye className="w-5 h-5" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4">
              {tipo === "image" && (
                <img
                  src={`data:${mime};base64,${contenido}`}
                  alt={nombre}
                  className="max-w-full max-h-[70vh] object-contain mx-auto"
                />
              )}
              {tipo === "video" && (
                <video
                  src={`data:${mime};base64,${contenido}`}
                  controls
                  className="max-w-full max-h-[70vh] mx-auto"
                />
              )}
              {(tipo === "markdown" || tipo === "text" || tipo === "json") && (
                <pre className="whitespace-pre-wrap text-sm text-gray-200 font-mono max-h-[70vh] overflow-auto">
                  {contenido}
                </pre>
              )}
              {tipo === "binary" && (
                <div className="flex flex-col items-center justify-center p-8 text-muted-foreground">
                  <File className="w-12 h-12 mb-3 opacity-50" />
                  <p>Vista previa no disponible para este tipo de archivo</p>
                  <p className="text-xs mt-1">{nombre} ({mime})</p>
                </div>
              )}
            </div>
          </div>
        </div>
      );
    };

    if (loading && !contenido) {
      return (
        <div className="flex flex-col items-center justify-center p-20 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
          <Loader2 className="w-8 h-8 mb-3 animate-spin text-primary/70" />
          <p className="text-sm">Cargando capa Producción StarSeed…</p>
        </div>
      );
    }

    if (error) {
      return (
        <GlassCard className="border-rose-500/30">
          <div className="p-6 text-center">
            <p className="text-rose-300 mb-2">Error al cargar la capa</p>
            <p className="text-sm text-muted-foreground">{error}</p>
            <Button variant="outline" className="mt-4 cursor-pointer" onClick={() => cargarCarpeta("")}>
              Reintentar
            </Button>
          </div>
        </GlassCard>
      );
    }

    return (
      <>
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Folder className="w-5 h-5 text-amber-300" />
            <span className="text-lg font-semibold text-white">Producción StarSeed</span>
            <span className="text-xs text-muted-foreground bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">
              Capa personal
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground overflow-x-auto scrollbar-hide">
            {breadcrumbs.map((crumb, index) => (
              <div key={crumb.id || "root"} className="flex items-center gap-1 whitespace-nowrap">
                {index > 0 && <ChevronRight className="w-3 h-3 opacity-50" />}
                <button
                  onClick={() => handleBreadcrumbClick(index)}
                  className={cn(
                    "hover:text-white cursor-pointer transition-colors",
                    index === breadcrumbs.length - 1 && "text-white font-bold pointer-events-none",
                  )}
                >
                  {crumb.name}
                </button>
              </div>
            ))}
          </div>
          <div className="h-px bg-white/5 w-full" />
          {contenido?.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-20 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
              <Folder className="w-12 h-12 mb-4 opacity-30" />
              <p>Esta carpeta está vacía.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-[clamp(1rem,2vw,2rem)] w-full">
              {contenido?.items.map((item) => (
                <GlassCard
                  key={item.ruta}
                  variant="hover"
                  onClick={() => (item.tipo === "folder" ? handleFolderClick(item) : handleFileClick(item))}
                  className={cn(
                    "group cursor-pointer p-0 aspect-[1/1] flex flex-col border-white/5 bg-gradient-to-br from-white/5 to-transparent hover:border-primary/50 transition-all duration-300",
                    item.tipo === "folder" ? "hover:scale-[1.02]" : "",
                  )}
                >
                  <div className="flex-1 flex items-center justify-center relative overflow-hidden">
                    <div className="group-hover:scale-110 transition-transform duration-500 p-6 rounded-full bg-white/5 group-hover:bg-white/10">
                      {getIconForItem(item)}
                    </div>
                    {getDriveUrl(item, contenido?.driveFolderId) && (
                      <div className="absolute top-2 right-2 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-10 w-10 sm:h-6 sm:w-6 rounded-full bg-black/50 hover:bg-white hover:text-black cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            const driveUrl = getDriveUrl(item, contenido?.driveFolderId);
                            if (driveUrl) window.open(driveUrl, "_blank", "noopener,noreferrer");
                          }}
                        >
                          <ExternalLink className="w-3 h-3" />
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="p-3 bg-black/20 border-t border-white/5 backdrop-blur-sm">
                    <div className="flex items-center justify-between">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate text-gray-200 group-hover:text-primary transition-colors">
                          {item.nombre}
                        </p>
                        <p className="text-[10px] text-muted-foreground flex gap-2">
                          {item.tipo === "folder" ? (
                            <span>Carpeta</span>
                          ) : (
                            <span>
                              {[item.extension?.toUpperCase() ?? item.tipo, humanFileSize(item.tamaño)]
                                .filter(Boolean)
                                .join(" • ")}
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
          {renderPreview()}
        </div>
      </>
    );
  }

  // ── Rama por defecto: listado de proyectos de Producción StarSeed ──
  const [proyectos, setProyectos] = useState<ProduccionStarSeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);

  useEffect(() => {
    const cargarProyectos = async () => {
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
