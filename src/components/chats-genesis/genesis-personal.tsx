"use client";

import { useState } from "react";
import { Bot, MessageSquare, Plus, ExternalLink, Settings, HelpCircle } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Hoja } from "./hoja";

interface EnlaceProps {
    href: string;
    children: React.ReactNode;
}

function Enlace({ href, children }: EnlaceProps) {
    return <Link href={href} className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">{children}</Link>;
}

interface GenesisPersonalProps {
    conexion?: { activo: boolean; memoria: boolean };
    leida: boolean;
    onAbrirGenesis?: () => void;
    onActivarAgente?: () => void;
}

export function GenesisPersonal({ conexion, leida, onAbrirGenesis, onActivarAgente }: GenesisPersonalProps) {
    const [info, setInfo] = useState(false);

    if (!leida) {
        return (
            <section aria-label="Agente de Mi Genesis" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-white/10 bg-background/50 p-6 text-center">
                <Bot className="size-12 text-emerald-300/50" aria-hidden />
                <p className="max-w-sm text-[13px] leading-relaxed text-white/50">Leyendo tu conexión en Conexiones de chat…</p>
            </section>
        );
    }

    const activo = conexion?.activo ?? false;
    const memoria = conexion?.memoria ?? false;

    return (
        <section aria-label="Agente de Mi Genesis" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2 sm:p-4">
            <header className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                    <Bot className="size-5 text-emerald-300" aria-hidden />
                </span>
                <div>
                    <h2 className="text-base font-semibold text-white">Agente de Mi Genesis</h2>
                    <p className="text-[12px] text-white/50">Tu IA personal para gestionar la cuenta</p>
                </div>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-4">
                <div className="max-w-prose space-y-3 text-[13px] leading-relaxed text-white/70">
                    <p>Propone cambios de tu cuenta como operaciones tipadas: siempre con vista previa, se aplican con dos toques y se pueden deshacer. Nunca ejecuta órdenes ni toca código.</p>
                    <p className="text-white/50">Hoy se usa desde Mi Genesis. Los bots con personalidad llegan en la fase 2.</p>
                </div>

                <div data-testid="estado-agente-genesis" className={cn(
                    "rounded-lg border px-3 py-3 text-[12px] leading-relaxed",
                    activo ? "border-emerald-400/25 bg-emerald-500/[0.07] text-emerald-100" : "border-white/10 bg-white/[0.03] text-white/70"
                )}>
                    {activo
                        ? `Conectado${memoria ? " · con memoria" : ""}. El agente puede proponer cambios en tu nombre, configuración y preferencias.`
                        : "Desconectado. Actívalo en Conexiones de chat para que el agente pueda ayudarte."}
                </div>

                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        onClick={onAbrirGenesis}
                        className={cn(
                            "cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                            activo ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-500/20" : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white"
                        )}
                    >
                        <MessageSquare className="size-3.5 mr-1.5" aria-hidden /> Abrir Mi Genesis
                    </button>
                    <button
                        type="button"
                        onClick={onActivarAgente}
                        className={cn(
                            "cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                            activo ? "border-white/10 text-white/70 hover:bg-white/5 hover:text-white" : "border-violet-400/30 bg-violet-500/10 text-violet-100 hover:bg-violet-500/20"
                        )}
                    >
                        {activo ? <Settings className="size-3.5 mr-1.5" /> : <Bot className="size-3.5 mr-1.5" />}
                        {activo ? "Configurar en Conexiones de chat" : "Activar el agente"}
                    </button>
                </div>

                <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
                    <Enlace href="/genesis?nivel=mi">Ver en Genesis</Enlace>
                    <Enlace href="/agent?tab=conexiones-chat&foco=genesis">Conexiones de chat</Enlace>
                </div>
            </div>

            <Hoja titulo="Información" abierta={info} onCerrar={() => setInfo(false)}>
                <div className="space-y-3 text-[13px] text-white/80">
                    <h3 className="font-semibold text-white">¿Qué es el Agente de Mi Genesis?</h3>
                    <p>Es tu asistente personal dentro de StarSeed OS. Entiende tu cuenta, tus preferencias y el estado del sistema. Propone cambios (perfil, ajustes, notificaciones) como operaciones que tú revisas y apruebas.</p>
                    <h3 className="font-semibold text-white">¿Cómo se activa?</h3>
                    <p>En <strong>Conexiones de chat</strong> (Ajustes), activa la conexión «Genesis». El agente usará tu perfil de personalidad si tienes uno sembrado.</p>
                    <h3 className="font-semibold text-white">¿Qué puede hacer?</h3>
                    <ul className="list-disc pl-4 space-y-1 text-white/70">
                        <li>Cambiar tu nombre visible, biografía, avatar</li>
                        <li>Ajustar notificaciones, tema, idioma</li>
                        <li>Gestionar tus aparatos emparejados</li>
                        <li>Crear y editar tus entidades (grupos, páginas)</li>
                        <li>Proponer flujos de trabajo y automatizaciones</li>
                    </ul>
                    <p className="text-white/50">Nunca ejecuta nada sin tu confirmación explícita.</p>
                </div>
            </Hoja>
        </section>
    );
}

export default GenesisPersonal;