'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Ajustes rápidos (Centro de Control)
// ----------------------------------------------------------------
// Accesos directos a ajustes comunes: brillo, volumen, wifi, modo enfoque,
// y toggles rápidos. Modo grid compacto, persistente en el store.
// ════════════════════════════════════════════════════════════════

import React, { useState } from "react";
import { cn } from "@/lib/utils";
import {
    Sun, Moon, Settings, Wifi, Bluetooth, Focus, Volume2, X,
    type LucideIcon,
} from "lucide-react";
import { useReducedMotion } from "framer-motion";

type QuickSetting = {
    id: string;
    label: string;
    onToggle?: () => void;
};

const QUICK_SETTINGS: QuickSetting[] = [
    { id: "brillo", label: "Brillo", onToggle: undefined },
    { id: "volumen", label: "Volumen", onToggle: undefined },
    { id: "wifi", label: "WiFi", onToggle: undefined },
    { id: "bluetooth", label: "Bluetooth", onToggle: undefined },
    { id: "foco", label: "Modo foco", onToggle: undefined },
];

export function DesktopQuickSettings(): React.ReactElement {
    const reduced = useReducedMotion();
    const [open, setOpen] = useState(false);

    return (
        <div className="relative group inline-block">
            <button
                type="button"
                onClick={() => setOpen((o) => !o)}
                className={cn(
                    "flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-[10px] font-bold transition-colors hover:bg-white/10 hover:text-foreground cursor-pointer",
                    open ? "border-cyan-300/50 bg-cyan-400/15 text-cyan-100" : "border-white/10 text-muted-foreground hover:bg-white/[0.07] hover:text-foreground",
                )}
            >
                <Settings className="size-3.5" /> Rápido
            </button>

            {open && (
                <div
                    role="dialog"
                    aria-label="Ajustes rápidos"
                    className={cn(
                        "absolute right-0 mt-2 w-64 max-w-full rounded-2xl border border-white/12 bg-card/90 backdrop-blur-2xl shadow-lg z-[50] overflow-hidden animate-in fade-in-0 slide-in-from-right-0 duration-200",
                    )}
                >
                    <div className="p-4 space-y-1">
                        {QUICK_SETTINGS.map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                className={cn(
                                    "flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10px] font-bold transition-colors cursor-pointer",
                                    open && "hover:bg-white/[0.07] hover:text-foreground",
                                )}
                            >
                                {s.onToggle ? (
                                    <span className="flex-1 truncate">{s.label}</span>
                                ) : (
                                    <span className="flex-1 truncate text-muted-foreground/60">{s.label}</span>
                                )}
                                <X className="size-3 opacity-0 transition-opacity hover:opacity-100" />
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
