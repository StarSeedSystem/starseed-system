"use client";

import { Badge } from "@/components/ui/badge";

import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

export interface MetadatosSincroniaMensajeProps {
    adjunto: AdjuntoRicoCanal;
    proyecto: string;
    paso: string;
    parte: string;
}

export function MetadatosSincroniaMensaje({
    adjunto, proyecto, paso, parte,
}: MetadatosSincroniaMensajeProps) {
    const nodos = [
        { id: "Mac", label: "Mac", estado: "sync" },
        { id: "Maggabox", label: "Maggabox", estado: "sync" },
        { id: "Oracle A1", label: "Oracle A1", estado: "sync" },
        { id: "Google Drive", label: "Google Drive", estado: "sync" },
        { id: "Neuronas", label: "Neuronas", estado: "sync" },
    ];

    return (
        <div className="space-y-4">
            <div className="rounded-lg border border-white/10 bg-black/30 p-3">
                <p className="font-medium text-white">Contexto de entrega</p>
                <div className="grid grid-cols-3 gap-1 text-xs text-white/60 mt-1">
                    <span className="font-medium text-white/80">Proyecto: </span>{proyecto}
                    <span className="font-medium text-white/80">Paso: </span>{paso}
                    <span className="font-medium text-white/80">Parte: </span>{parte}
                </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
                {nodos.map((n) => (
                    <div
                        key={n.id}
                        className="rounded-lg border border-white/10 bg-black/30 p-2 cursor-pointer hover:bg-black/50 transition-colors"
                    >
                        <span className="font-medium text-white">{n.label}</span>
                        <span className="text-xs text-white/50 mt-1">{n.estado}</span>
                        <Badge variant="outline" className="text-xs ml-2">
                            produccion-starseed
                        </Badge>
                    </div>
                ))}
            </div>
        </div>
    );
}