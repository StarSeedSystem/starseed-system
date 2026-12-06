"use client";

/**
 * NotasProyectoPanel — panel lateral "Notas del proyecto" (PAV1205 · 2026-12-05).
 * Muestra las notas del libro de notas filtradas por proyecto y paso.
 * Se actualiza cada 30 segundos. El libro de notas está en
 * STARSEED_NOTAS_DISENO (JSONL) o en starseed_memory_root/produccion/notas-canal-diseno.jsonl.
 */

import { useEffect, useState } from "react";
import { FolderOpen, MessageSquare, Edit3, X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { notas, type NotaRegistro, type OpcionNota, detectarEleccion } from "@/lib/metagenesis/partes-avance";

interface Props {
    proyecto: string;
    paso?: string;
    onCerrar?: () => void;
    onEnviarMensaje?: (mensaje: string) => void;
}

const TIPOS_ICONO: Record<string, React.ReactNode> = {
    decision: <MessageSquare className="h-3.5 w-3.5 text-violet-400" aria-hidden />,
    eleccion: <MessageSquare className="h-3.5 w-3.5 text-emerald-400" aria-hidden />,
    opciones: <FolderOpen className="h-3.5 w-3.5 text-cyan-400" aria-hidden />,
    observacion: <MessageSquare className="h-3.5 w-3.5 text-amber-400" aria-hidden />,
    detalle: <Edit3 className="h-3.5 w-3.5 text-rose-400" aria-hidden />,
    pendiente: <MessageSquare className="h-3.5 w-3.5 text-slate-400" aria-hidden />,
    parte: <FolderOpen className="h-3.5 w-3.5 text-blue-400" aria-hidden />,
};

const TIPOS_COLOR: Record<string, string> = {
    decision: "bg-violet-500/20 text-violet-200 border-violet-500/30",
    eleccion: "bg-emerald-500/20 text-emerald-200 border-emerald-500/30",
    opciones: "bg-cyan-500/20 text-cyan-200 border-cyan-500/30",
    observacion: "bg-amber-500/20 text-amber-200 border-amber-500/30",
    detalle: "bg-rose-500/20 text-rose-200 border-rose-500/30",
    pendiente: "bg-slate-500/20 text-slate-200 border-slate-500/30",
    parte: "bg-blue-500/20 text-blue-200 border-blue-500/30",
};

const TIPOS_TEXTO: Record<string, string> = {
    decision: "Decisión",
    eleccion: "Elección",
    opciones: "Opciones",
    observacion: "Observación",
    detalle: "Detalle",
    pendiente: "Pendiente",
    parte: "Parte",
}

export function NotasProyectoPanel({ proyecto, paso, onCerrar, onEnviarMensaje }: Props) {
    const [notasProyecto, setNotasProyecto] = useState<NotaRegistro[]>([]);
    const [cargando, setCargando] = useState(true);

    useEffect(() => {
        const cargarNotas = async () => {
            try {
                const lista = notas(proyecto, paso);
                setNotasProyecto(lista);
                setCargando(false);
            } catch (error) {
                console.error("Error cargando notas:", error);
                setCargando(false);
            }
        };

        cargarNotas();

        // Actualizar cada 30 segundos
        const intervalo = setInterval(cargarNotas, 30_000);
        return () => clearInterval(intervalo);
    }, [proyecto, paso]);

    const formatearFecha = (fechaStr: string) => {
        try {
            const fecha = new Date(fechaStr);
            return fecha.toLocaleString("es-ES", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
            });
        } catch {
            return fechaStr;
        }
    };

    const tipoNota = (n: NotaRegistro) => n.tipo || "nota";

    if (cargando) {
        return (
            <Card className="w-80 border-white/10 bg-black/30 backdrop-blur flex flex-col">
                <CardHeader className="p-3 border-b border-white/10">
                    <CardTitle className="text-sm font-medium">Notas del proyecto</CardTitle>
                </CardHeader>
                <CardContent className="flex-1 flex items-center justify-center p-4">
                    <div className="text-white/50 text-sm">Cargando notas…</div>
                </CardContent>
            </Card>
        );
    }

    return (
        <Card className="w-80 border-white/10 bg-black/30 backdrop-blur flex flex-col h-full">
            <CardHeader className="p-3 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <FolderOpen className="h-4 w-4 text-white/70" aria-hidden />
                    <CardTitle className="text-sm font-medium">Notas: {proyecto}</CardTitle>
                    {paso && <Badge variant="outline" className="text-xs h-5 px-1.5">{paso}</Badge>}
                </div>
                {onCerrar && (
                    <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-white/50 hover:text-white"
                        onClick={onCerrar}
                        aria-label="Cerrar panel"
                    >
                        <X className="h-4 w-4" aria-hidden />
                    </Button>
                )}
            </CardHeader>

            <CardContent className="flex-1 p-0">
                <ScrollArea className="h-full">
                    <div className="p-3 space-y-3">
                        {notasProyecto.length === 0 ? (
                            <div className="text-center py-8 text-white/40 text-sm">
                                <MessageSquare className="h-8 w-8 mx-auto mb-2 text-white/20" aria-hidden />
                                <p>Sin notas para este proyecto</p>
                                {paso && <p className="text-xs">Paso: {paso}</p>}
                            </div>
                        ) : (
                            notasProyecto
                                .slice()
                                .sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime())
                                .map((nota, idx) => (
                                    <div
                                        key={`${nota.t}-${idx}`}
                                        className="rounded-lg border border-white/5 bg-white/[0.02] p-3"
                                    >
                                        <div className="flex items-start gap-2">
                                            <div className="flex-shrink-0 mt-0.5">
                                                {TIPOS_ICONO[tipoNota(nota)]}
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <Badge
                                                        variant="outline"
                                                        className={`text-[10px] h-4 px-1.5 ${TIPOS_COLOR[tipoNota(nota)]}`}
                                                    >
                                                        {TIPOS_TEXTO[tipoNota(nota)]}
                                                    </Badge>
                                                    <span className="text-[11px] text-white/40 font-mono">
                                                        {formatearFecha(nota.t)}
                                                    </span>
                                                </div>
                                                <p className="mt-1 text-sm text-white/80 break-words">{nota.texto}</p>
                                                {(nota.eleccion || (nota.opciones && nota.opciones.length > 0)) && (
                                                    <div className="mt-1.5 text-xs text-white/55">
                                                        {nota.eleccion && (
                                                            <p>Elegido: <span className="text-white/70">{nota.eleccion}</span></p>
                                                        )}
                                                        {nota.opciones && nota.opciones.length > 0 && (
                                                            <p>Opciones: {nota.opciones.map((o: OpcionNota) => `${o.id}) ${o.nombre}`).join(", ")}</p>
                                                        )}
                                                    </div>
                                                )}
                                                {nota.autor && nota.autor !== "direccion" && (
                                                    <p className="mt-1 text-[10px] text-white/40">
                                                        Autor: {nota.autor}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                ))
                        )}
                    </div>
                </ScrollArea>
            </CardContent>

            {onEnviarMensaje && (
                <CardContent className="p-3 border-t border-white/10">
                    <Button
                        variant="outline"
                        size="sm"
                        className="w-full cursor-pointer gap-2"
                        onClick={() => {
                            const mensaje = `${proyecto} ${paso || ""}: nota: `;
                            onEnviarMensaje(mensaje);
                        }}
                    >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden />
                        <span>Añadir nota</span>
                    </Button>
                </CardContent>
            )}
        </Card>
    );
}