'use client';

// ESC1205A — Pestañas «Ventanas», «Ajustes» e «Ideas» del panel «+ Añadir».

import React, { useEffect, useState } from "react";
import { Check, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { Desktop, NewIconInput } from "./desktop-store";
import { FORMATOS, iconoDeVentana, type DesktopFormato } from "./desktop-tipos";

export type TabViva = "ventanas" | "ajustes" | "sugerencias";

interface Props {
    tab: TabViva;
    desktop: Desktop;
    added: Set<string>;
    onAdd: (key: string, input: NewIconInput) => void;
}

function Fila({ nombre, detalle, hecho, onClick }: {
    nombre: string; detalle: string; hecho: boolean; onClick: () => void;
}): React.ReactElement {
    return (
        <button
            type="button"
            onClick={onClick}
            aria-label={`Añadir ${nombre}`}
            className={cn(
                "flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-2xl border p-2 text-left transition-colors duration-200",
                hecho ? "border-emerald-400/50 bg-emerald-400/10" : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]",
            )}
        >
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-bold leading-tight">{nombre}</span>
                <span className="block truncate text-[10px] text-muted-foreground">{detalle}</span>
            </span>
            {hecho ? <Check className="size-3.5 shrink-0" /> : <Plus className="size-3.5 shrink-0" />}
        </button>
    );
}

function useOtrasNeuronas(activo: boolean): Array<{ id: string; name: string }> | null {
    const [lista, setLista] = useState<Array<{ id: string; name: string }> | null>(null);
    useEffect(() => {
        if (!activo) return;
        let vivo = true;
        import("@/lib/neurons/neurons")
            .then((m) => m.listNeurons())
            .then((n) => { if (vivo) setLista(n.filter((x) => !x.isThisDevice)); })
            .catch(() => { if (vivo) setLista([]); });
        return () => { vivo = false; };
    }, [activo]);
    return lista;
}

export function VivosTab({ tab, desktop, added, onAdd }: Props): React.ReactElement {
    const [formato, setFormato] = useState<DesktopFormato>("tarjeta");
    const neuronas = useOtrasNeuronas(tab === "ventanas");
    // Ajustes e ideas tienen su propia pestaña: no se ofrecen como «ventana».
    const abiertas = desktop.windows.filter(
        (w) => w.contentRef.type !== "ajustes" && w.contentRef.type !== "sugerencias",
    );

    return (
        <div className="space-y-2">
            <div role="group" aria-label="Formato" className="grid grid-cols-4 gap-1">
                {FORMATOS.map((f) => (
                    <button
                        key={f.id}
                        type="button"
                        aria-pressed={formato === f.id}
                        onClick={() => setFormato(f.id)}
                        className={cn(
                            "cursor-pointer rounded-lg border py-1.5 text-[11px] font-bold transition-colors duration-200",
                            formato === f.id ? "border-cyan-300/50 bg-cyan-400/10 text-cyan-200" : "border-white/10 text-muted-foreground hover:bg-white/10",
                        )}
                    >
                        {f.etiqueta}
                    </button>
                ))}
            </div>

            {tab === "ajustes" && (
                <Fila
                    nombre="Ajustes rápidos"
                    detalle="Los del Centro de Control"
                    hecho={added.has("ajustes")}
                    onClick={() => onAdd("ajustes", { kind: "ajustes", name: "Ajustes rápidos", formato, accent: "#FFBF00" })}
                />
            )}
            {tab === "sugerencias" && (
                <Fila
                    nombre="Opciones inteligentes"
                    detalle="Astraura propone según lo que tienes abierto"
                    hecho={added.has("sugerencias")}
                    onClick={() => onAdd("sugerencias", { kind: "sugerencias", name: "Opciones inteligentes", formato, accent: "#D946EF" })}
                />
            )}
            {tab === "ventanas" && (
                <>
                    <p className="px-1 text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Abierto en este escritorio</p>
                    {abiertas.length === 0 && <p className="px-1 text-[11px] text-muted-foreground">Abre una app y aparecerá aquí.</p>}
                    {abiertas.map((w) => {
                        const nombre = w.contentRef.name ?? w.contentRef.ref;
                        const { type, ref, meta } = w.contentRef;
                        return (
                            <Fila
                                key={w.id}
                                nombre={nombre}
                                detalle="Fijar esta ventana"
                                hecho={added.has(w.id)}
                                onClick={() => onAdd(w.id, iconoDeVentana({ tipo: type, ref, ...(meta ? { meta } : {}) }, nombre, formato))}
                            />
                        );
                    })}
                    <p className="px-1 pt-1 text-[10px] font-black uppercase tracking-[0.16em] text-muted-foreground">Control remoto</p>
                    {neuronas === null && <p className="px-1 text-[11px] text-muted-foreground">Buscando tus neuronas…</p>}
                    {neuronas?.length === 0 && <p className="px-1 text-[11px] text-muted-foreground">No hay otras neuronas en tu cuenta.</p>}
                    {neuronas?.map((n) => (
                        <Fila
                            key={n.id}
                            nombre={n.name}
                            detalle="Ventana de control remoto"
                            hecho={added.has(`control:${n.id}`)}
                            onClick={() => onAdd(`control:${n.id}`, iconoDeVentana({ tipo: "control", ref: n.id }, n.name, formato))}
                        />
                    ))}
                </>
            )}
        </div>
    );
}
