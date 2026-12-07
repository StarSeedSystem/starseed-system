"use client";

/**
 * Chats de Genesis · pantalla completa del hilo (GEN1201V)
 * ─────────────────────────────────────────────────────────────────────────────
 * El mismo hilo, con la misma zona de mensajes, a pantalla completa. No duplica estado: el
 * marco mueve sus hijos a un portal `fixed inset-0` con una transición fluida y los devuelve
 * al cerrar. Escape y la X cierran; el scroll del cuerpo se bloquea mientras está abierto.
 */

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Minimize2, X } from "lucide-react";

import { cn } from "@/lib/utils";

const CSS = `
@keyframes gch-entra{from{opacity:0;transform:translateY(10px) scale(.995)}to{opacity:1;transform:none}}
.gch-entra{animation:gch-entra .22s cubic-bezier(.16,1,.3,1) both}
@media (prefers-reduced-motion: reduce){.gch-entra{animation:none}}
`;

export function BotonPantallaCompleta({ abierta, onClick, className }: { abierta: boolean; onClick: () => void; className?: string }) {
    const Icono = abierta ? Minimize2 : Maximize2;
    return (
        <button
            type="button"
            onClick={onClick}
            aria-pressed={abierta}
            aria-label={abierta ? "Salir de pantalla completa" : "Abrir el hilo en pantalla completa"}
            data-testid="boton-pantalla-completa"
            className={cn(
                "flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 text-[11px] text-white/80 transition-colors hover:bg-white/[0.09] hover:text-white",
                abierta ? "border-cyan-400/50 text-cyan-100" : "",
                className,
            )}
        >
            <Icono className="size-3.5" aria-hidden />
            {abierta ? "Salir" : "Pantalla completa"}
        </button>
    );
}

export interface MarcoPantallaCompletaProps {
    abierta: boolean;
    onCerrar: () => void;
    titulo: string;
    children: ReactNode;
}

export function MarcoPantallaCompleta({ abierta, onCerrar, titulo, children }: MarcoPantallaCompletaProps) {
    useEffect(() => {
        if (!abierta || typeof window === "undefined") return;
        const alTeclado = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.preventDefault();
                onCerrar();
            }
        };
        window.addEventListener("keydown", alTeclado);
        const anterior = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", alTeclado);
            document.body.style.overflow = anterior;
        };
    }, [abierta, onCerrar]);

    if (!abierta || typeof document === "undefined") return <>{children}</>;

    return createPortal(
        <div
            data-testid="pantalla-completa-hilo"
            data-abierta="si"
            role="dialog"
            aria-modal="true"
            aria-label={`${titulo} · pantalla completa`}
            className="gch-entra fixed inset-0 z-[95] flex flex-col bg-[#060910]/[0.985] p-2 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)] sm:p-3"
        >
            <style>{CSS}</style>
            <div className="flex shrink-0 items-center gap-2 pb-2">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{titulo} · pantalla completa</p>
                <button
                    type="button"
                    onClick={onCerrar}
                    aria-label="Cerrar pantalla completa"
                    title="Cerrar (Esc)"
                    className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-white/15 text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                    <X className="size-4" aria-hidden />
                </button>
            </div>
            <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </div>,
        document.body,
    );
}

export default MarcoPantallaCompleta;
