"use client";

import { ExternalLink, MessageSquare } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import type { VinculoChat } from "@/lib/chats-genesis/tipos";

interface PanelVinculoProps {
    vinculo: VinculoChat;
}

export function PanelVinculo({ vinculo: v }: PanelVinculoProps) {
    const titulo = v.titulo && v.titulo.trim() !== "" ? v.titulo : v.fuente.tipo === "telegram-sincronizado" ? "Chat de Telegram" : "Chat de Astraura";
    const nivel = v.nivel === "metagenesis" ? "MetaGenesis" : v.nivel === "poligenesis" ? "PoliGenesis" : "Genesis (tu cuenta)";
    const href = v.fuente.tipo === "astraura" ? `/agent/chat?id=${encodeURIComponent(v.fuente.convId)}` : "/agent?tab=conexiones-chat&foco=telegram";

    return (
        <section aria-label={titulo} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 sm:p-2">
            <header className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                    <MessageSquare className="size-4 text-emerald-200" aria-hidden />
                </span>
                <h2 className="min-w-0 break-words text-sm font-semibold text-white">{titulo}</h2>
            </header>
            <p className="max-w-prose text-[13px] leading-relaxed text-white/70">
                Vinculado a {nivel}. {v.en.includes("chats") ? "También está en Chats: es el mismo chat, no una copia." : "Solo está en Genesis; en Chats no aparece."}
            </p>
            <p className="text-[12px] text-white/45">Su conversación se lee y se escribe en el chat de origen.</p>
            <Link href={href} className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">
                <ExternalLink className="size-3.5" aria-hidden /> {v.fuente.tipo === "astraura" ? "Abrir el chat" : "Ver la opción Telegram"}
            </Link>
        </section>
    );
}

export default PanelVinculo;
