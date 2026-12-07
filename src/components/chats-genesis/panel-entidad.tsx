"use client";

import { ExternalLink, MessageSquare, Users } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { VinculoChat } from "@/lib/chats-genesis/tipos";
import type { EntidadLista } from "./lista-chats-genesis";
import { idDeEntradaVinculo } from "./lista-chats-genesis";

interface PanelEntidadProps {
    entidad: EntidadLista;
    vinculos: VinculoChat[];
    onElegir: (id: string) => void;
}

export function PanelEntidad({ entidad: e, vinculos, onElegir }: PanelEntidadProps) {
    return (
        <section aria-label={e.nombre} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 sm:p-2">
            <header className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                    <Users className="size-4 text-fuchsia-300" aria-hidden />
                </span>
                <h2 className="min-w-0 break-words text-sm font-semibold text-white">{e.nombre}</h2>
            </header>
            {vinculos.length === 0 ? (
                <p className="max-w-prose text-[13px] leading-relaxed text-white/60">
                    {e.tipo === "grupo" ? "Este grupo" : "Esta página"} aún no tiene chats de Genesis. Desde Chats: menú del chat › Llevar a Genesis, eligiendo PoliGenesis.
                </p>
            ) : (
                <ul className="flex flex-col gap-1">
                    {vinculos.map((v) => (
                        <li key={v.id}>
                            <button type="button" onClick={() => onElegir(idDeEntradaVinculo(v))} className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] text-white/80 hover:bg-white/[0.05]">
                                <MessageSquare className="size-4 shrink-0 text-fuchsia-200" aria-hidden />
                                <span className="min-w-0 flex-1 break-words">{v.titulo || "Chat de Astraura"}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <Link href={`/poligenesis?entidad=${encodeURIComponent(e.id)}`} className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">
                <ExternalLink className="size-3.5" aria-hidden /> Abrir en PoliGenesis
            </Link>
        </section>
    );
}

export default PanelEntidad;
