"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X, Maximize2, Minimize2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReservaFlotantes } from "./reserva-flotantes";

export interface FullscreenChatWrapperProps {
    open: boolean;
    onClose: () => void;
    children: ReactNode;
    titulo?: string;
    className?: string;
}

export function FullscreenChatWrapper({ open, onClose, children, titulo, className }: FullscreenChatWrapperProps) {
    const [mounted, setMounted] = useState(false);
    const [animating, setAnimating] = useState(false);
    const panelRef = useRef<HTMLDivElement | null>(null);
    const reserva = useReservaFlotantes(panelRef);

    useEffect(() => {
        if (open) {
            setAnimating(true);
            setMounted(true);
            const timer = setTimeout(() => setAnimating(false), 300);
            return () => clearTimeout(timer);
        } else if (mounted) {
            setAnimating(true);
            const timer = setTimeout(() => {
                setAnimating(false);
                setMounted(false);
            }, 300);
            return () => clearTimeout(timer);
        }
    }, [open, mounted]);

    useEffect(() => {
        if (!open) return;
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [open, onClose]);

    if (!mounted) return null;

    const libre = reserva > 0 ? { paddingRight: reserva } : undefined;

    return createPortal(
        <div
            className={cn(
                "fixed inset-0 z-[100] flex items-center justify-center",
                animating ? "transition-opacity duration-300" : "",
            )}
            role="dialog"
            aria-modal="true"
            aria-label={titulo}
        >
            <div
                className={cn(
                    "absolute inset-0 bg-black/80 backdrop-blur-sm transition-opacity duration-300",
                    open ? "opacity-100" : "opacity-0 pointer-events-none",
                )}
                onClick={onClose}
                aria-hidden="true"
            />
            <div
                ref={panelRef}
                data-testid="fullscreen-chat-wrapper"
                className={cn(
                    "relative z-10 w-full h-full max-w-[95vw] max-h-[95vh] rounded-2xl border border-white/12 bg-[#0a0e1a] shadow-2xl overflow-hidden flex flex-col",
                    "transition-all duration-300 ease-out",
                    animating ? "scale-[0.98] opacity-0" : "scale-100 opacity-100",
                    className,
                )}
                style={libre}
            >
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3 bg-black/30 backdrop-blur-sm">
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="min-w-0 truncate text-sm font-semibold text-white">{titulo ?? "Chat"}</span>
                        {animating && <span className="text-[10px] text-white/40 animate-pulse">Cargando…</span>}
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label="Cerrar pantalla completa"
                        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-white/10 text-white/60 transition-colors duration-200 hover:bg-white/10 hover:text-white"
                    >
                        <X className="size-4" />
                    </button>
                </div>
                <div data-testid="fullscreen-chat-body" className="min-h-0 flex-1 overflow-hidden" style={libre}>
                    {children}
                </div>
            </div>
        </div>,
        document.body,
    );
}

export function FullscreenToggle({ open, onToggle, disabled = false, className }: { open: boolean; onToggle: () => void; disabled?: boolean; className?: string }) {
    return (
        <button
            type="button"
            onClick={onToggle}
            disabled={disabled}
            aria-label={open ? "Salir de pantalla completa" : "Abrir en pantalla completa"}
            className={cn(
                "grid size-9 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/60 transition-colors duration-200 hover:bg-white/10 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed",
                className,
            )}
        >
            {open ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
        </button>
    );
}

export default FullscreenChatWrapper;