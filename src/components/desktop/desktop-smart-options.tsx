'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Opciones inteligentes (Astraura IA)
// ----------------------------------------------------------------
// Sugerencias de Astraura según lo que se está haciendo: apps abiertas,
// contexto de trabajo, hora del día, etc. Tarjetas deslizantes,
// persistente pero no intrusiva.
// ════════════════════════════════════════════════════════════════

import React, { useState, useEffect } from "react";
import { cn } from "@/lib/utils";
import {
    Brain, Zap, Star, Sparkles, MessageCircle, LayoutGrid, Check,
    type LucideIcon,
} from "lucide-react";

type SmartOption = {
    id: string;
    title: string;
    description: string;
    action?: () => void;
};

const SMART_OPTIONS: SmartOption[] = [
    { id: "continuar", title: "Continuar donde lo dejaste", description: "Astraura sugiere la siguiente acción basada en tu actividad actual." },
    { id: "foco", title: "Modo concentración", description: "Bloquea distracciones y sugiere las apps pertinentes." },
    { id: "organizar", title: "Ordenar escritorio", description: "Agrupa iconos y sugiere una disposición limpia." },
    { id: "descanso", title: "Sugerir descanso", description: "Detecta actividad prolongada y sugiere un break." },
];

export function DesktopSmartOptions(): React.ReactElement | null {
    const [options, setOptions] = useState<SmartOption[]>(SMART_OPTIONS);
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setVisible(true), 1500);
        return () => clearTimeout(timer);
    }, []);

    if (!visible) return null;

    return (
        <div className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2">
            {options.map((opt) => (
                <div
                    key={opt.id}
                    className={cn(
                        "rounded-2xl border border-white/10 bg-black/40 p-3 backdrop-blur-xl shadow-sm animate-in fade-in-0 slide-in-from-bottom-0 duration-200",
                    )}
                >
                    <div className="flex items-start gap-2">
                        <span className="size-3.5 flex-shrink-0">{opt.id === "continuar" ? <Star className="size-3.5" /> : opt.id === "foco" ? <Zap className="size-3.5" /> : opt.id === "organizar" ? <LayoutGrid className="size-3.5" /> : <Sparkles className="size-3.5" />}</span>
                        <div className="flex-1 min-w-0">
                            <h4 className="text-[10px] font-black uppercase tracking-[0.16em] text-foreground">{opt.title}</h4>
                            <p className="text-[9px] text-muted-foreground/60 line-clamp-1">{opt.description}</p>
                        </div>
                        {opt.action ? (
                            <button
                                type="button"
                                onClick={opt.action}
                                className="size-3 opacity-0 transition-opacity hover:opacity-100"
                            >
                                <Check className="size-2.5" />
                            </button>
                        ) : null}
                    </div>
                </div>
            ))}
        </div>
    );
}
