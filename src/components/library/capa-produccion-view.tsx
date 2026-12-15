"use client";

import { useState, useEffect, useCallback } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  Folder,
  File,
  ChevronRight,
  ExternalLink,
  Loader2,
  Eye,
  Lock,
  Radio,
  Network,
  Globe,
  HardDrive,
  Sparkles,
  Layers,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { VisorArchivoCapa } from "./visor-archivo-capa";
import { alClicMetaGenesis } from "@/lib/metagenesis/abrir-ventana";

export type CapaProduccionItemType = "folder" | "file";

export interface UbicacionSincronia {
  medio: "Maggabox" | "Google Drive" | "Mac" | "Oracle A1" | "Servidor StarSeed";
  estado: "sincronizado" | "montado" | "indice" | "solo-pesado" | "pendiente";
  enlace?: string | null;
  detalle?: string;
}

export interface MedioEnlaceCapa {
  id: "p2p-multiantena" | "malla-mesh" | "internet";
  etiqueta: string;
  estado: "activo" | "latente";
  detalle: string;
}

export interface MetadatosCapaProduccion {
  capaId: string;
  capaNombre: string;
  visibilidad: "privada" | "publica";
  permisos: string;
  propietario: string;
  versionEtiqueta: string;
  ubicaciones: UbicacionSincronia[];
  mediosEnlace: MedioEnlaceCapa[];
}

export interface CapaProduccionItem {
  nombre: string;
  tipo: CapaProduccionItemType;
  ruta: string;
  extension?: string;
  tamaño?: number;
  modificado?: string;
  driveLink?: string;
  driveFolderId?: string;
  conteoHijos?: number;
  metadatos?: MetadatosCapaProduccion;
}

export interface CapaProduccionContenido {
  items: CapaProduccionItem[];
  ruta: string;
  capa: string;
  actualizado: string;
  driveFolderId?: string;
  driveLink?: string;
  metadatos?: MetadatosCapaProduccion;
}

export interface ArchivoCapaProduccion {
  contenido: string;
  tipo: "text" | "image" | "video" | "audio" | "markdown" | "json" | "gdoc" | "binary";
  nombre: string;
  ruta: string;
  mime?: string;
  rawUrl?: string;
  driveLink?: string;
  tamaño?: number;
  modificado?: string;
  metadatos?: MetadatosCapaProduccion;
}

interface BreadcrumbItem {
  id: string | null;
  name: string;
}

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

function getIconForItem(item: CapaProduccionItem) {
  if (item.tipo === "folder") {
    return <Folder className="w-9 h-9 text-amber-200/85" />;
  }
  const ext = item.extension?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "webp", "gif", "svg", "avif"].includes(ext)) {
    return <File className="w-9 h-9 text-emerald-300/85" />;
  }
  if (["mp4", "webm", "mov", "mkv", "avi"].includes(ext)) {
    return <File className="w-9 h-9 text-purple-300/85" />;
  }
  if (["mp3", "wav", "ogg", "flac"].includes(ext)) {
    return <File className="w-9 h-9 text-pink-300/85" />;
  }
  if (["md", "markdown", "txt", "gdoc"].includes(ext)) {
    return <File className="w-9 h-9 text-sky-300/85" />;
  }
  if (["json"].includes(ext)) {
    return <File className="w-9 h-9 text-amber-300/85" />;
  }
  return <File className="w-9 h-9 text-cyan-200/85" />;
}

function badgesUbicacion(metadatos?: MetadatosCapaProduccion) {
  if (!metadatos) return null;
  return (
    <div className="flex flex-wrap gap-1 mt-1.5">
      {metadatos.ubicaciones.slice(0, 3).map((u) => (
        <span
          key={u.medio}
          title={u.detalle}
          className={cn(
            "px-1.5 py-0.5 rounded text-[9px] border",
            u.estado === "sincronizado" || u.estado === "montado"
              ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-200"
              : u.estado === "solo-pesado"
                ? "border-cyan-400/30 bg-cyan-500/10 text-cyan-200"
                : "border-white/15 bg-white/5 text-white/60"
          )}
        >
          {u.medio} · {u.estado === "sincronizado" ? "✓" : u.estado}
        </span>
      ))}
    </div>
  );
}

export function CapaProduccionView({
  initialRuta = "",
  initialArchivo = "",
}: {
  initialRuta?: string;
  initialArchivo?: string;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [currentRuta, setCurrentRuta] = useState<string>(initialRuta);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ id: null, name: "Producción StarSeed" }]);
  const [contenido, setContenido] = useState<CapaProduccionContenido | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const rutaParam = searchParams.get("ruta") || "";
  const archivoParam = searchParams.get("archivo") || "";

  useEffect(() => {
    if (rutaParam && rutaParam !== currentRuta) {
      setCurrentRuta(rutaParam);
      const partes = rutaParam.split("/").filter(Boolean);
      const newBreadcrumbs: BreadcrumbItem[] = [{ id: null, name: "Producción StarSeed" }];
      let rutaAcumulada = "";
      for (const parte of partes) {
        rutaAcumulada = rutaAcumulada ? `${rutaAcumulada}/${parte}` : parte;
        newBreadcrumbs.push({ id: rutaAcumulada, name: parte });
      }
      setBreadcrumbs(newBreadcrumbs);
    }
  }, [rutaParam, currentRuta]);

  const cargarCarpeta = useCallback(async (ruta: string) => {
    setLoading(true);
    setError(null);
    try {
      const respuesta = await fetch(`/api/library/produccion?accion=carpeta&ruta=${encodeURIComponent(ruta)}`, {
        cache: "no-store",
      });
      if (!respuesta.ok) throw new Error("Error al cargar la carpeta");
      const datos = (await respuesta.json()) as CapaProduccionContenido;
      setContenido(datos);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error desconocido");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void cargarCarpeta(currentRuta);
  }, [currentRuta, cargarCarpeta]);

  const getDriveUrl = useCallback((item: CapaProduccionItem, folderDriveId?: string) => {
    if (item.driveLink) return item.driveLink;
    if (item.driveFolderId) return `https://drive.google.com/drive/folders/${item.driveFolderId}`;
    if (folderDriveId) return `https://drive.google.com/drive/folders/${folderDriveId}`;
    return null;
  }, []);

  const handleFolderClick = (item: CapaProduccionItem) => {
    if (item.tipo === "folder") {
      const nuevaRuta = item.ruta;
      setCurrentRuta(nuevaRuta);
      setBreadcrumbs([...breadcrumbs, { id: nuevaRuta, name: item.nombre }]);
    }
  };

  const handleFileClick = (item: CapaProduccionItem) => {
    if (item.tipo === "file") {
      const params = new URLSearchParams(searchParams.toString());
      params.set("archivo", item.ruta);
      router.push(`?${params.toString()}`, { scroll: false });
    }
  };

  const handleBreadcrumbClick = (index: number) => {
    const target = breadcrumbs[index];
    setCurrentRuta(target.id || "");
    setBreadcrumbs(breadcrumbs.slice(0, index + 1));
  };

  const metaActiva = contenido?.metadatos;

  const renderHerramientasStarSeed = (rutaItem: string, driveLink?: string | null) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <Link
        href={`/design-canvas?capa=produccion-starseed&ruta=${encodeURIComponent(rutaItem)}`}
        className="px-2.5 py-1 rounded-lg border border-sky-400/30 bg-sky-500/10 text-xs text-sky-100 hover:bg-sky-500/20 cursor-pointer"
      >
        Lienzo Universal
      </Link>
      <Link
        href={`/pizarras?capa=produccion-starseed&ruta=${encodeURIComponent(rutaItem)}`}
        className="px-2.5 py-1 rounded-lg border border-emerald-400/30 bg-emerald-500/10 text-xs text-emerald-100 hover:bg-emerald-500/20 cursor-pointer"
      >
        Pizarras
      </Link>
      <Link
        href={`/protomolecula?capa=produccion-starseed&ruta=${encodeURIComponent(rutaItem)}`}
        className="px-2.5 py-1 rounded-lg border border-violet-400/30 bg-violet-500/10 text-xs text-violet-100 hover:bg-violet-500/20 cursor-pointer"
      >
        Protomolécula
      </Link>
      <Link
        href={`/poligenesis?capa=produccion-starseed&ruta=${encodeURIComponent(rutaItem)}`}
        className="px-2.5 py-1 rounded-lg border border-amber-400/30 bg-amber-500/10 text-xs text-amber-100 hover:bg-amber-500/20 cursor-pointer"
      >
        Poligenesis
      </Link>
      <Link
        href={`/genesis?canal=audiovisual&ruta=${encodeURIComponent(rutaItem)}`}
        onClick={(e) => alClicMetaGenesis(e, `/genesis?canal=audiovisual&ruta=${encodeURIComponent(rutaItem)}`)}
        className="px-2.5 py-1 rounded-lg border border-cyan-400/30 bg-cyan-500/10 text-xs text-cyan-100 hover:bg-cyan-500/20 cursor-pointer"
      >
        Canal de Diseño
      </Link>
      {driveLink && (
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 h-7 text-xs cursor-pointer"
          onClick={() => window.open(driveLink, "_blank", "noopener,noreferrer")}
        >
          <ExternalLink className="w-3.5 h-3.5" />
          Google Drive
        </Button>
      )}
    </div>
  );

  if (loading && !contenido) {
    return (
      <div className="flex flex-col items-center justify-center p-16 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
        <Loader2 className="w-8 h-8 mb-3 animate-spin text-primary/70" />
        <p className="text-sm">Cargando folders y sincronización de Producción StarSeed…</p>
      </div>
    );
  }

  if (error) {
    return (
      <GlassCard className="border-rose-500/30">
        <div className="p-6 text-center">
          <p className="text-rose-300 mb-2">Error al cargar la capa</p>
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" className="mt-4 cursor-pointer" onClick={() => void cargarCarpeta("")}>
            Reintentar
          </Button>
        </div>
      </GlassCard>
    );
  }

  return (
    <>
      <GlassCard className="p-4 border-white/10 bg-[#0A0F1D]/70">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Layers className="w-5 h-5 text-amber-300" />
              <span className="text-lg font-semibold text-white">Biblioteca · Producción StarSeed</span>
              <Badge variant="outline" className="border-emerald-400/35 bg-emerald-500/10 text-emerald-200 gap-1">
                <Lock className="w-3 h-3" />
                {metaActiva?.permisos ?? "Privada · @maggasukha"}
              </Badge>
            </div>
            {(contenido?.driveLink || contenido?.driveFolderId) && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 cursor-pointer"
                onClick={() =>
                  window.open(
                    contenido.driveLink ?? `https://drive.google.com/drive/folders/${contenido.driveFolderId}`,
                    "_blank",
                    "noopener,noreferrer"
                  )
                }
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir carpeta en Google Drive
              </Button>
            )}
          </div>

          {metaActiva && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-2">
                <span className="inline-flex items-center gap-1 text-slate-300 font-medium mr-1">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-300" /> Almacenamiento:
                </span>
                {metaActiva.ubicaciones.map((u) => (
                  <span
                    key={u.medio}
                    title={u.detalle}
                    className={cn(
                      "px-2 py-0.5 rounded-full border",
                      u.estado === "sincronizado" || u.estado === "montado"
                        ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-100"
                        : "border-white/15 bg-white/5 text-slate-300"
                    )}
                  >
                    {u.medio} ({u.estado})
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 p-2">
                <span className="inline-flex items-center gap-1 text-slate-300 font-medium mr-1">
                  <Sparkles className="w-3.5 h-3.5 text-sky-300" /> Capas y enlace:
                </span>
                {metaActiva.mediosEnlace.map((m) => (
                  <span
                    key={m.id}
                    title={m.detalle}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-sky-400/30 bg-sky-500/10 text-sky-100"
                  >
                    {m.id === "p2p-multiantena" ? (
                      <Radio className="w-3 h-3" />
                    ) : m.id === "malla-mesh" ? (
                      <Network className="w-3 h-3" />
                    ) : (
                      <Globe className="w-3 h-3" />
                    )}
                    {m.etiqueta}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm text-muted-foreground overflow-x-auto scrollbar-hide">
              {breadcrumbs.map((crumb, index) => (
                <div key={crumb.id || "root"} className="flex items-center gap-1 whitespace-nowrap">
                  {index > 0 && <ChevronRight className="w-3 h-3 opacity-50" />}
                  <button
                    onClick={() => handleBreadcrumbClick(index)}
                    className={cn(
                      "hover:text-white cursor-pointer transition-colors",
                      index === breadcrumbs.length - 1 && "text-white font-bold pointer-events-none"
                    )}
                  >
                    {crumb.name}
                  </button>
                </div>
              ))}
            </div>
            {renderHerramientasStarSeed(currentRuta || "", contenido?.driveLink)}
          </div>

          <div className="h-px bg-white/10 w-full" />

          {contenido?.items.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-16 text-muted-foreground border border-dashed border-white/10 rounded-2xl bg-white/5">
              <Folder className="w-12 h-12 mb-3 opacity-30" />
              <p>Esta carpeta está vacía.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 w-full">
              {contenido?.items.map((item) => (
                <GlassCard
                  key={item.ruta}
                  variant="hover"
                  onClick={() => (item.tipo === "folder" ? handleFolderClick(item) : handleFileClick(item))}
                  className={cn(
                    "group cursor-pointer p-0 flex flex-col justify-between border-white/10 bg-gradient-to-br from-white/5 to-transparent hover:border-primary/50 transition-all duration-200",
                    item.tipo === "folder" ? "hover:scale-[1.01]" : ""
                  )}
                >
                  <div className="p-4 flex items-center justify-between relative">
                    <div className="p-3 rounded-2xl bg-white/5 group-hover:bg-white/10 transition-colors">
                      {getIconForItem(item)}
                    </div>
                    <div className="flex items-center gap-1">
                      <Badge variant="outline" className="text-[9px] border-emerald-400/30 text-emerald-200">
                        Privada
                      </Badge>
                      {getDriveUrl(item, contenido?.driveFolderId) && (
                        <Button
                          size="icon"
                          variant="ghost"
                          title="Abrir en Google Drive"
                          className="h-7 w-7 rounded-full bg-black/40 hover:bg-white hover:text-black cursor-pointer"
                          onClick={(e) => {
                            e.stopPropagation();
                            const driveUrl = getDriveUrl(item, contenido?.driveFolderId);
                            if (driveUrl) window.open(driveUrl, "_blank", "noopener,noreferrer");
                          }}
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                  <div className="p-3 bg-black/25 border-t border-white/5 backdrop-blur-sm">
                    <p
                      title={item.nombre}
                      className="text-sm font-semibold line-clamp-2 text-gray-100 group-hover:text-primary transition-colors"
                    >
                      {item.nombre}
                    </p>
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {item.tipo === "folder"
                        ? `Carpeta${typeof item.conteoHijos === "number" ? ` · ${item.conteoHijos} elem.` : ""}`
                        : [item.extension?.toUpperCase() ?? item.tipo, humanFileSize(item.tamaño), shortDate(item.modificado)]
                            .filter((x) => x && x !== "—")
                            .join(" · ")}
                    </p>
                    {badgesUbicacion(item.metadatos)}
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </div>
      </GlassCard>
      {archivoParam && (
        <VisorArchivoCapa
          ruta={archivoParam}
          onCerrar={() => {
            const params = new URLSearchParams(searchParams.toString());
            params.delete("archivo");
            router.push(`?${params.toString()}`, { scroll: false });
          }}
        />
      )}
    </>
  );
}

export default CapaProduccionView;
