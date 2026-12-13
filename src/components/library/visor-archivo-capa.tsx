"use client";

import { useState, useEffect } from "react";
import { X, ExternalLink, Loader2, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import ReactMarkdown from "react-markdown";

export interface ArchivoCapa {
  nombre: string;
  tipo: "text" | "image" | "video" | "audio" | "markdown" | "json" | "gdoc" | "binary" | "pdf";
  ruta: string;
  mime?: string;
  rawUrl?: string;
  driveLink?: string;
  contenido?: string;
  tamaño?: number;
  modificado?: string;
}

export function vistaPreviaDrive(enlace: string): string | null {
  if (!enlace) return null;
  const fileMatch = enlace.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (fileMatch) {
    return `https://drive.google.com/file/d/${fileMatch[1]}/preview`;
  }
  const docMatch = enlace.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/);
  if (docMatch) {
    return `https://docs.google.com/document/d/${docMatch[1]}/preview`;
  }
  return null;
}

interface VisorArchivoCapaProps {
  ruta: string;
  onCerrar?: () => void;
}

export function VisorArchivoCapa({ ruta, onCerrar }: VisorArchivoCapaProps) {
  const [archivo, setArchivo] = useState<ArchivoCapa | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [usandoDrive, setUsandoDrive] = useState(false);
  const [drivePreviewUrl, setDrivePreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      setLoading(true);
      setError(null);
      setUsandoDrive(false);
      setDrivePreviewUrl(null);
      try {
        const respuesta = await fetch(`/api/library/produccion?accion=archivo&ruta=${encodeURIComponent(ruta)}`, {
          cache: "no-store",
        });
        if (!respuesta.ok) throw new Error("Error al cargar el archivo");
        const datos = (await respuesta.json()) as ArchivoCapa;
        if (!activo) return;
        setArchivo(datos);
        if (datos.driveLink) {
          const preview = vistaPreviaDrive(datos.driveLink);
          if (preview) setDrivePreviewUrl(preview);
        }
      } catch (err) {
        if (activo) setError(err instanceof Error ? err.message : "Error desconocido");
      } finally {
        if (activo) setLoading(false);
      }
    };
    cargar();
    return () => { activo = false; };
  }, [ruta]);

  const manejarErrorRawUrl = () => {
    if (drivePreviewUrl && !usandoDrive) {
      setUsandoDrive(true);
    }
  };

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
        <GlassCard className="w-full max-w-3xl max-h-[90vh] bg-[#070B16]/95 border border-white/15 rounded-2xl overflow-hidden flex flex-col">
          <div className="flex items-center justify-center p-8">
            <Loader2 className="w-8 h-8 animate-spin text-primary/70" />
          </div>
        </GlassCard>
      </div>
    );
  }

  if (error || !archivo) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onCerrar}>
        <GlassCard className="w-full max-w-md bg-[#070B16]/95 border border-rose-500/30 rounded-2xl overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
          <div className="p-6 text-center">
            <FileText className="w-12 h-12 mx-auto mb-3 text-rose-400" />
            <p className="text-rose-300 mb-2">No se pudo cargar el archivo</p>
            <p className="text-sm text-muted-foreground">{error || "Archivo no encontrado"}</p>
            <Button variant="outline" className="mt-4 cursor-pointer" onClick={onCerrar}>
              Cerrar
            </Button>
          </div>
        </GlassCard>
      </div>
    );
  }

  const { nombre, tipo, mime, rawUrl, contenido, driveLink } = archivo;
  const srcRaw = rawUrl || `/api/library/produccion?accion=raw&ruta=${encodeURIComponent(ruta)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm" onClick={onCerrar}>
      <div
        className="w-full max-w-5xl max-h-[90vh] bg-[#070B16]/95 border border-white/15 rounded-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-white/10">
          <div className="min-w-0">
            <h3 className="font-semibold text-white truncate">{nombre}</h3>
            <p className="text-xs text-muted-foreground">
              {ruta} · {archivo.tamaño ? humanFileSize(archivo.tamaño) : "—"} · {shortDate(archivo.modificado)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {driveLink && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 h-7 text-xs cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  window.open(driveLink, "_blank", "noopener,noreferrer");
                }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Abrir en Drive
              </Button>
            )}
            <Button variant="ghost" size="icon" className="cursor-pointer" onClick={onCerrar} data-testid="visor-cerrar">
              <X className="w-5 h-5" />
            </Button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-4">
          {tipo === "image" && (
            <img
              src={contenido ? `data:${mime};base64,${contenido}` : srcRaw}
              alt={nombre}
              className="max-w-full max-h-[65vh] object-contain mx-auto rounded-lg"
              onError={manejarErrorRawUrl}
            />
          )}
          {tipo === "video" && (
            <video
              src={usandoDrive && drivePreviewUrl ? drivePreviewUrl : srcRaw}
              controls
              className="max-w-full max-h-[65vh] mx-auto rounded-lg"
              onError={manejarErrorRawUrl}
              data-testid="visor-video"
            />
          )}
          {tipo === "audio" && (
            <div className="flex flex-col items-center justify-center p-8 gap-4">
              <audio
                src={usandoDrive && drivePreviewUrl ? drivePreviewUrl : srcRaw}
                controls
                className="w-full max-w-lg"
                onError={manejarErrorRawUrl}
              />
            </div>
          )}
          {tipo === "pdf" && (
            <iframe
              src={usandoDrive && drivePreviewUrl ? drivePreviewUrl : srcRaw}
              className="w-full h-[65vh] rounded-lg border border-white/10"
              title={nombre}
              data-testid={usandoDrive && drivePreviewUrl ? "visor-iframe-drive" : undefined}
            />
          )}
          {(tipo === "markdown" || tipo === "text") && (
            <div className="prose prose-invert prose-sm max-w-none overflow-auto rounded-xl border border-white/10 bg-white/[0.02] p-4 max-h-[65vh]">
              <ReactMarkdown>{contenido || ""}</ReactMarkdown>
            </div>
          )}
          {tipo === "json" && (
            <pre className="whitespace-pre-wrap text-sm text-gray-200 font-mono max-h-[65vh] overflow-auto rounded-xl border border-white/10 bg-white/[0.02] p-4">
              {contenido ? JSON.stringify(JSON.parse(contenido), null, 2) : "Sin contenido"}
            </pre>
          )}
          {tipo === "binary" && (
            <div className="flex flex-col items-center justify-center p-8 text-muted-foreground gap-3">
              <FileText className="w-12 h-12 opacity-50" />
              <p>Archivo registrado en tu capa ({nombre})</p>
              <a
                href={srcRaw}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 text-xs text-sky-100 cursor-pointer"
              >
                Descargar / abrir archivo directo
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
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

export default VisorArchivoCapa;