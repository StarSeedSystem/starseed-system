"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ZoomIn, Play } from "lucide-react";

import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

const CATEGORIAS: Record<string, string> = {
    imagen: "Imagen",
    vector: "Vector",
    video: "Video",
    audio: "Audio",
    documento: "Documento",
    otro: "Otro",
};

export function VisorArchivoMensaje({ adjunto, onResponderArchivo }: {
    adjunto: AdjuntoRicoCanal;
    onResponderArchivo?: (adjunto: AdjuntoRicoCanal) => void;
}) {
    const categoria = clasificarCategoriaMedia(adjunto.nombre, adjunto.formato);

    function obtenerUrlPreview(): string | undefined {
        if (adjunto.url_preview) return adjunto.url_preview;
        if (adjunto.url_visor) return adjunto.url_visor;
        if (adjunto.url_biblioteca) return `/library${adjunto.url_biblioteca}`;
        return undefined;
    }

    function obtenerNombreDisplay(): string {
        if (adjunto.extracto) return adjunto.extracto;
        return adjunto.nombre;
    }

    return (
        <div className="space-y-3">
            {/* (DIR1206B) Con su propio proveedor: /genesis no tiene uno global y, sin él, el primer mensaje con
                archivo tumbaba el canal entero («Tooltip must be used within TooltipProvider», CTL1126D). */}
            <TooltipProvider delayDuration={200}>
            <Tooltip>
                <TooltipTrigger asChild>
                    <div
                        className="relative inline-flex items-center gap-2"
                        style={{ cursor: "pointer" }}
                    >
                        <Badge variant="outline" className="text-sm">
                            {CATEGORIAS[categoria] || CATEGORIAS.otro}
                        </Badge>
                        <span className="text-xs text-white/60 truncate">{obtenerNombreDisplay()}</span>
                    </div>
                </TooltipTrigger>
                <TooltipContent className="w-80 max-w-full">
                    <p className="text-xs text-white/60">{adjunto.nombre || "—"}</p>
                    {adjunto.formato && <p className="text-xs text-white/50">Formato: {adjunto.formato}</p>}
                    {adjunto.tamano && <p className="text-xs text-white/50">Tamaño: {adjunto.tamano} bytes</p>}
                    {adjunto.herramientas_abiertas && <p className="text-xs text-white/50">Herramientas abiertas</p>}
                </TooltipContent>
            </Tooltip>
            </TooltipProvider>

            {(categoria === "imagen" || categoria === "vector") && (
                <div className="rounded-lg border border-white/10 bg-black/30 p-3 cursor-pointer hover:bg-black/50 transition-colors" onClick={() => window.open(obtenerUrlPreview() || "/library", "_blank")}>
                    {adjunto.url_preview && (
                        <img
                            src={adjunto.url_preview}
                            alt={adjunto.nombre || "Imagen"}
                            className="max-w-full h-auto rounded-md border border-white/20"
                            style={{ cursor: "zoom-in" }}
                        />
                    )}
                    {!adjunto.url_preview && adjunto.url_visor && (
                        <img
                            src={adjunto.url_visor}
                            alt={adjunto.nombre || "Imagen"}
                            className="max-w-full h-auto rounded-md border border-white/20"
                            style={{ cursor: "zoom-in" }}
                        />
                    )}
                    {!adjunto.url_preview && !adjunto.url_visor && adjunto.url_biblioteca && (
                        <img
                            src={`/library${adjunto.url_biblioteca}?width=400&height=300`}
                            alt={adjunto.nombre || "Imagen"}
                            className="max-w-full h-auto rounded-md border border-white/20"
                            style={{ cursor: "zoom-in" }}
                        />
                    )}
                    {(!adjunto.url_preview && !adjunto.url_visor && !adjunto.url_biblioteca) && (
                        <div className="h-48 flex items-center justify-center text-white/40">
                            <ZoomIn className="h-5 w-5 text-white/30 aria-hidden" /> <span className="text-white/40">Vista previa no disponible</span>
                        </div>
                    )}
                </div>
            )}

            {categoria === "video" && (
                <div className="rounded-lg border border-white/10 bg-black/30 p-3 cursor-pointer hover:bg-black/50 transition-colors" onClick={() => window.open(obtenerUrlPreview() || "/library", "_blank")}>
                    {adjunto.url_visor || adjunto.url_biblioteca ? (
                        <video controls className="w-full rounded-md border border-white/20">
                            <source src={obtenerUrlPreview() || "/library"} type="video/mp4" />
                            Tu navegador no soporta el elemento de video.
                        </video>
                    ) : (
                        <div className="h-48 flex items-center justify-center text-white/40">
                            <Play className="h-5 w-5 text-white/30 aria-hidden" /> <span className="text-white/40">Video no disponible</span>
                        </div>
                    )}
                </div>
            )}

            {categoria === "audio" && (
                <div className="rounded-lg border border-white/10 bg-black/30 p-3 cursor-pointer hover:bg-black/50 transition-colors" onClick={() => window.open(obtenerUrlPreview() || "/library", "_blank")}>
                    {adjunto.url_visor || adjunto.url_biblioteca ? (
                        <audio controls className="w-full">
                            <source src={obtenerUrlPreview() || "/library"} type="audio/mpeg" />
                            Tu navegador no soporta el elemento de audio.
                        </audio>
                    ) : (
                        <div className="h-48 flex items-center justify-center text-white/40">
                            <Play className="h-5 w-5 text-white/30 aria-hidden" /> <span className="text-white/40">Audio no disponible</span>
                        </div>
                    )}
                </div>
            )}

            {categoria === "documento" && (
                <div className="rounded-lg border border-white/10 bg-black/30 p-3 cursor-pointer hover:bg-black/50 transition-colors" onClick={() => window.open(obtenerUrlPreview() || "/library", "_blank")}>
                    <div className="flex items-start gap-2">
                        <div className="flex-shrink-0 rounded-md border border-white/20 bg-white/5 p-2 text-xs">
                            <span className="text-white/60">📄</span>
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="font-medium text-white truncate line-clamp-2">{obtenerNombreDisplay()}</p>
                            {adjunto.extracto && (
                                <p className="text-xs text-white/50 line-clamp-1">{adjunto.extracto}</p>
                            )}
                        </div>
                    </div>
                    {(!adjunto.url_preview && !adjunto.url_visor && !adjunto.url_biblioteca) && (
                        <div className="mt-2 text-xs text-white/40">Sin vista previa</div>
                    )}
                </div>
            )}

            {categoria === "otro" && (
                <div className="rounded-lg border border-white/10 bg-black/30 p-3 cursor-pointer hover:bg-black/50 transition-colors" onClick={() => window.open(obtenerUrlPreview() || "/library", "_blank")}>
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-xs">{CATEGORIAS.otro}</Badge>
                        <span className="text-xs text-white/60 truncate">{obtenerNombreDisplay()}</span>
                    </div>
                    {(!adjunto.url_preview && !adjunto.url_visor && !adjunto.url_biblioteca) && (
                        <div className="mt-2 text-xs text-white/40">Sin vista previa</div>
                    )}
                </div>
            )}

            {/* Selector de versiones */}
            {adjunto.versiones && adjunto.versiones.length > 0 && (
                <div className="mt-3 text-xs text-white/50">
                    <span>Versiones:</span>
                    <div className="inline-flex gap-1">
                        {adjunto.versiones.map((v, i) => (
                            <button key={v} className="px-2 py-0.5 rounded-md border border-white/20 bg-white/5 text-white/50 hover:bg-white/10 transition-colors">
                                {v}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {/* Chips de herramientas abiertas */}
            {adjunto.herramientas_abiertas && (
                <div className="mt-2 text-xs text-white/50">
                    <span>Herramientas:</span>
                    <span className="ml-1 rounded-full border border-white/20 bg-white/5 px-1.5 py-0.5 text-white/50">Blender</span>
                    <span className="ml-1 rounded-full border border-white/20 bg-white/5 px-1.5 py-0.5 text-white/50">Inkscape</span>
                    <span className="ml-1 rounded-full border border-white/20 bg-white/5 px-1.5 py-0.5 text-white/50">Kdenlive</span>
                    <span className="ml-1 rounded-full border border-white/20 bg-white/5 px-1.5 py-0.5 text-white/50">HyperFrames</span>
                </div>
            )}

            {/* Botón Responder con cambios */}
            {onResponderArchivo && (
                <Button
                    variant="outline"
                    size="sm"
                    className="mt-2 w-full mc-alzar text-xs"
                    onClick={() => onResponderArchivo(adjunto)}
                >
                    Responder con cambios
                </Button>
            )}

            {/* Enlace principal a Biblioteca (Maggabox) y enlace discreto a Drive */}
            <div className="mt-2 flex gap-2 text-xs text-white/60">
                <a
                    href="/library"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                >
                    Biblioteca (Maggabox)
                </a>
                <a
                    href={adjunto.url_drive}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden underline"
                >
                    Drive
                </a>
            </div>
        </div>
    );
}

function clasificarCategoriaMedia(nombre: string, formato: string): string {
    const lowerNombre = nombre.toLowerCase();
    const lowerFormato = formato.toLowerCase();

    if (
        lowerFormato === "image" ||
        lowerFormato === "jpg" ||
        lowerFormato === "png" ||
        lowerFormato === "gif" ||
        lowerFormato === "svg" ||
        lowerNombre.includes("foto") ||
        lowerNombre.includes("imagen") ||
        lowerNombre.includes("photo")
    ) {
        return "imagen";
    }

    if (
        lowerFormato === "video" ||
        lowerFormato === "mp4" ||
        lowerFormato === "avi" ||
        lowerFormato === "mov" ||
        lowerNombre.includes("video") ||
        lowerNombre.includes("clip")
    ) {
        return "video";
    }

    if (
        lowerFormato === "audio" ||
        lowerFormato === "mp3" ||
        lowerFormato === "wav" ||
        lowerFormato === "ogg" ||
        lowerNombre.includes("audio") ||
        lowerNombre.includes("musica") ||
        lowerNombre.includes("musica")
    ) {
        return "audio";
    }

    if (
        lowerFormato === "pdf" ||
        lowerFormato === "doc" ||
        lowerFormato === "docx" ||
        lowerNombre.includes("documento") ||
        lowerNombre.includes("pdf")
    ) {
        return "documento";
    }

    return "otro";
}