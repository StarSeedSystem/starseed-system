"use client";

/**
 * ParteAvanceCard — tarjeta de parte de avance con opciones elegibles (PAV1205 · 2026-12-05).
 * Se usa en el chat del canal de diseño para mostrar cada parte completada:
 * estado, qué es, para qué se usa, datos técnicos plegables, enlaces a carpetas
 * (Biblioteca y Drive), y si hay opciones, botones para elegir una y un campo de nota.
 * Al elegir se envía al canal el mensaje «<proyecto> <paso>: elijo X · <nota>».
 */

import { useState, type ReactNode } from "react";
import { ChevronDown, FolderOpen, MessageSquare, CheckCircle, AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { textoParte, type Parte, type Opcion, esOpcionValida, filtrarOpciones } from "@/lib/metagenesis/partes-avance";

interface Props {
    parte: Parte;
    onEnviarMensaje: (mensaje: string) => void;
    enviando?: boolean;
}

const ESTADOS_ICONO: Record<string, ReactNode> = {
    aprobado: <CheckCircle className="h-4 w-4 text-emerald-400" aria-hidden />,
    revision: <AlertTriangle className="h-4 w-4 text-amber-400" aria-hidden />,
    proceso: <Loader2 className="h-4 w-4 text-cyan-400 animate-spin" aria-hidden />,
    elegir: <MessageSquare className="h-4 w-4 text-violet-400" aria-hidden />,
};

const ESTADOS_TEXTO: Record<string, string> = {
    aprobado: "Aprobado y entregado",
    revision: "En revisión",
    proceso: "En proceso",
    elegir: "Opciones para elegir",
};

function Chip({ children, tono = "neutro" }: { children: ReactNode; tono?: "neutro" | "verde" | "ambar" | "rosa" | "cian" }) {
    const clases = {
        neutro: "border-white/10 bg-white/5 text-white/70",
        verde: "border-emerald-400/30 bg-emerald-500/10 text-emerald-100",
        ambar: "border-amber-400/30 bg-amber-500/10 text-amber-100",
        rosa: "border-rose-400/30 bg-rose-500/10 text-rose-100",
        cian: "border-cyan-400/30 bg-cyan-500/10 text-cyan-100",
    }[tono];
    return (
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${clases}`}>
            {children}
        </span>
    );
}

export function ParteAvanceCard({ parte, onEnviarMensaje, enviando = false }: Props) {
    const [nota, setNota] = useState("");
    const [mostrarTecnicos, setMostrarTecnicos] = useState(false);
    const [mostrarNotas, setMostrarNotas] = useState(false);

    const opcionesValidas = parte.opciones ? filtrarOpciones(parte.opciones) : [];

    const manejarEleccion = (opcion: Opcion) => {
        if (!esOpcionValida(opcion)) return;
        const mensaje = `${parte.proyecto} ${parte.paso}: elijo ${opcion.id} · ${nota}`.trim();
        onEnviarMensaje(mensaje);
        setNota("");
    };

    const texto = textoParte(parte);
    const lineas = texto.split("\n");

    const iconoEstado = ESTADOS_ICONO[parte.estado || "proceso"];
    const textoEstado = ESTADOS_TEXTO[parte.estado || "proceso"] || (parte.estado || "En proceso");

    return (
        <Card className="border-white/10 bg-black/30 backdrop-blur">
            <CardContent className="p-4">
                <div className="flex items-start gap-3">
                    <div className="flex-shrink-0 mt-0.5">{iconoEstado}</div>
                    <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-white/90">{parte.proyecto}</h3>
                            {parte.paso && (
                                <Chip tono="cian">{parte.paso}</Chip>
                            )}
                            {parte.parte && <Chip>{parte.parte}</Chip>}
                            <Chip tono={parte.estado === "aprobado" ? "verde" : parte.estado === "revision" ? "ambar" : "neutro"}>
                                {textoEstado}
                            </Chip>
                        </div>

                        <div className="mt-2 space-y-1.5 text-sm text-white/80">
                            {parte.que_es && <p><strong>Qué es:</strong> {parte.que_es}</p>}
                            {parte.contexto && <p><strong>Contexto:</strong> {parte.contexto}</p>}
                            {parte.proposito && <p><strong>Para qué se usa:</strong> {parte.proposito}</p>}
                        </div>

                        {parte.datos_tecnicos && parte.datos_tecnicos.length > 0 && (
                            <Collapsible open={mostrarTecnicos} onOpenChange={setMostrarTecnicos}>
                                <CollapsibleTrigger className="mt-2 flex items-center gap-1.5 text-xs text-white/60 hover:text-white cursor-pointer">
                                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${mostrarTecnicos ? "rotate-180" : ""}`} aria-hidden />
                                    <span>Datos técnicos ({parte.datos_tecnicos.length})</span>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="mt-2 space-y-1 text-xs text-white/65">
                                    {parte.datos_tecnicos.map((d, i) => (
                                        <p key={i} className="flex gap-1.5">
                                            <span className="text-white/45">•</span>
                                            <span>{d}</span>
                                        </p>
                                    ))}
                                </CollapsibleContent>
                            </Collapsible>
                        )}

                        {parte.ubicaciones && parte.ubicaciones.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                                {parte.ubicaciones.map((u, i) => (
                                    <Button
                                        key={i}
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 cursor-pointer gap-1.5 text-xs text-white/70 hover:text-white"
                                        onClick={() => window.open(u.enlace, "_blank")}
                                    >
                                        <FolderOpen className="h-3.5 w-3.5" aria-hidden />
                                        {u.que || u.medio}
                                    </Button>
                                ))}
                            </div>
                        )}

                        {opcionesValidas.length > 0 && (
                            <div className="mt-3 space-y-2">
                                <p className="text-xs font-medium text-white/60">Opciones:</p>
                                <div className="flex flex-wrap gap-2">
                                    {opcionesValidas.map((op: Opcion) => (
                                        <Button
                                            key={op.id}
                                            variant="outline"
                                            size="sm"
                                            className="cursor-pointer gap-1.5 whitespace-normal text-left text-xs"
                                            disabled={enviando}
                                            onClick={() => manejarEleccion(op)}
                                        >
                                            <span className="font-medium">{op.id})</span>
                                            <span>{op.nombre}</span>
                                        </Button>
                                    ))}
                                </div>
                                <div className="flex gap-2">
                                    <Textarea
                                        placeholder="Nota opcional…"
                                        value={nota}
                                        onChange={(e) => setNota(e.target.value)}
                                        className="flex-1 min-h-[60px] bg-black/20 border-white/10 text-white/90 placeholder-white/40 focus:border-cyan-400"
                                        disabled={enviando}
                                        rows={2}
                                    />
                                    <Button
                                        variant="default"
                                        size="sm"
                                        className="h-10 cursor-pointer"
                                        disabled={enviando || opcionesValidas.length === 0}
                                        onClick={() => opcionesValidas[0] && manejarEleccion(opcionesValidas[0])}
                                    >
                                        {enviando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : "Elegir"}
                                    </Button>
                                </div>
                            </div>
                        )}

                        {parte.notas && parte.notas.length > 0 && (
                            <Collapsible open={mostrarNotas} onOpenChange={setMostrarNotas}>
                                <CollapsibleTrigger className="mt-2 flex items-center gap-1.5 text-xs text-white/60 hover:text-white cursor-pointer">
                                    <ChevronDown className={`h-3.5 w-3.5 transition-transform ${mostrarNotas ? "rotate-180" : ""}`} aria-hidden />
                                    <span>Notas de dirección ({parte.notas.length})</span>
                                </CollapsibleTrigger>
                                <CollapsibleContent className="mt-2 space-y-1 text-xs text-white/60">
                                    {parte.notas.map((n, i) => (
                                        <p key={i} className="flex gap-1.5">
                                            <span className="text-white/45">•</span>
                                            <span>{n}</span>
                                        </p>
                                    ))}
                                </CollapsibleContent>
                            </Collapsible>
                        )}

                        <p className="mt-2 text-[11px] text-white/40">
                            Para elegir, corregir o anotar, responde aquí: «{parte.proyecto.split(" ")[0]} {(parte.paso || "").split(" ")[0]} …».
                        </p>
                    </div>
                </div>
            </CardContent>
        </Card>
    );
}