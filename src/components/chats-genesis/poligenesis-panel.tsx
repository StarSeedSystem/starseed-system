"use client";

import { useState } from "react";
import { Users, Building2, MessageSquare, Plus, ExternalLink, Lock, HelpCircle } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Hoja } from "./hoja";
import type { EntidadLista } from "./lista-chats-genesis";
import type { VinculoChat } from "@/lib/chats-genesis/tipos";
import { idDeEntradaVinculo } from "./lista-chats-genesis";
import { alClicMetaGenesis } from "@/lib/metagenesis/abrir-ventana";

export function Enlace({ href, children }: { href: string; children: React.ReactNode }) {
    return <Link href={href} onClick={(e) => alClicMetaGenesis(e, href)} className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">{children}</Link>;
}

function EntidadVinculo({ vinculo, onElegir }: { vinculo: VinculoChat; onElegir: (id: string) => void }) {
    const titulo = vinculo.titulo && vinculo.titulo.trim() !== "" ? vinculo.titulo : "Chat de Astraura";
    return (
        <button
            type="button"
            onClick={() => onElegir(idDeEntradaVinculo(vinculo))}
            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-white/[0.05] transition-colors"
        >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                <MessageSquare className="size-4 text-fuchsia-200" aria-hidden />
            </span>
            <span className="min-w-0 flex-1 break-words text-[13px] font-medium text-white">{titulo}</span>
            <ExternalLink className="size-3.5 shrink-0 text-white/40" aria-hidden />
        </button>
    );
}

interface PoliGenesisPanelProps {
    entidad: EntidadLista;
    vinculos: VinculoChat[];
    onElegir: (id: string) => void;
    onCrearChat?: () => void;
}

export function PoliGenesisPanel({ entidad, vinculos, onElegir, onCrearChat }: PoliGenesisPanelProps) {
    const [info, setInfo] = useState(false);
    const esGrupo = entidad.tipo === "grupo";

    if (vinculos.length === 0) {
        return (
            <section aria-label={entidad.nombre} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2 sm:p-4">
                <header className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]" aria-hidden="true">
                        {esGrupo ? <Users className="size-5 text-fuchsia-300" /> : <Building2 className="size-5 text-fuchsia-300" />}
                    </span>
                </header>

                <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 text-center px-4">
                    <div className="grid size-16 place-items-center rounded-xl border border-white/10 bg-white/[0.03]" aria-hidden="true">
                        {esGrupo ? <Users className="size-8 text-white/30" /> : <Building2 className="size-8 text-white/30" />}
                    </div>
                    <div className="max-w-sm space-y-2">
                        <h3 className="text-lg font-semibold text-white">{esGrupo ? "Este grupo" : "Esta página"} aún no tiene chats de Genesis</h3>
                        <p className="text-[13px] leading-relaxed text-white/60">
                            Desde <strong>Chats</strong>: menú del chat › <strong>Llevar a Genesis</strong>, eligiendo <strong>PoliGenesis</strong>.
                            El chat aparecerá aquí para todos los miembros con rango ≥ 2.
                        </p>
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                        <button
                            type="button"
                            onClick={onCrearChat}
                            className="cursor-pointer rounded-lg border border-fuchsia-400/30 bg-fuchsia-500/10 px-4 py-2 text-sm font-medium text-fuchsia-100 hover:bg-fuchsia-500/20 transition-colors"
                        >
                            <Plus className="size-3.5 mr-1.5" aria-hidden /> Crear primer chat
                        </button>
                        <Enlace href={`/poligenesis?entidad=${encodeURIComponent(entidad.id)}`}>
                            <ExternalLink className="size-3.5 mr-1.5" aria-hidden /> Abrir en PoliGenesis
                        </Enlace>
                    </div>
                </div>

                <Hoja titulo="Información" abierta={info} onCerrar={() => setInfo(false)}>
                    <div className="space-y-3 text-[13px] text-white/80">
                        <h3 className="font-semibold text-white">Chats de Genesis en PoliGenesis</h3>
                        <p>Los chats llevados a PoliGenesis son visibles para todos los miembros de la entidad (grupo o página) que tengan rango ≥ 2 (colaborador o superior).</p>
                        <h3 className="font-semibold text-white">Cómo llevar un chat</h3>
                        <ol className="list-decimal pl-4 space-y-1 text-white/70">
                            <li>Abre el chat en <strong>Chats</strong> (Astraura o Telegram sincronizado)</li>
                            <li>Abre el menú del chat (⋯)</li>
                            <li>Selecciona <strong>Llevar a Genesis</strong></li>
                            <li>Elige <strong>PoliGenesis</strong> y la entidad</li>
                            <li>Confirma: el chat queda vinculado y visible aquí</li>
                        </ol>
                        <p className="text-white/50">El chat original sigue en su lugar; esto crea un vínculo, no una copia.</p>
                    </div>
                </Hoja>
            </section>
        );
    }

    return (
        <section aria-label={entidad.nombre} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2 sm:p-4">
            <header className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]" aria-hidden="true">
                    {esGrupo ? <Users className="size-5 text-fuchsia-300" /> : <Building2 className="size-5 text-fuchsia-300" />}
                </span>
                <div>
                    <h2 className="text-base font-semibold text-white">{entidad.nombre}</h2>
                    <p className="text-[12px] text-white/50">{vinculos.length} chat{vinculos.length !== 1 ? "s" : ""} de Genesis</p>
                </div>
            </header>

            <div className="flex min-h-0 flex-1 flex-col gap-4">
                <ul className="flex flex-col gap-2" role="list" aria-label="Chats vinculados">
                    {vinculos.map((v) => (
                        <li key={v.id}>
                            <EntidadVinculo vinculo={v} onElegir={onElegir} />
                        </li>
                    ))}
                </ul>

                <div className="flex flex-wrap gap-2 border-t border-white/10 pt-4">
                    <button
                        type="button"
                        onClick={onCrearChat}
                        className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                    >
                        <Plus className="size-3.5 mr-1.5" aria-hidden /> Nuevo chat
                    </button>
                    <Enlace href={`/poligenesis?entidad=${encodeURIComponent(entidad.id)}`}>
                        <ExternalLink className="size-3.5 mr-1.5" aria-hidden /> Abrir en PoliGenesis
                    </Enlace>
                </div>
            </div>

            <Hoja titulo="Información" abierta={info} onCerrar={() => setInfo(false)}>
                <div className="space-y-3 text-[13px] text-white/80">
                    <h3 className="font-semibold text-white">Chats de {entidad.nombre}</h3>
                    <p>{vinculos.length} chat{vinculos.length !== 1 ? "s" : ""} vinculado{vinculos.length !== 1 ? "s" : ""} a este {esGrupo ? "grupo" : "página"}.</p>
                    <p className="text-white/60">Todos los miembros con rango ≥ 2 ven y participan en estos chats desde Genesis.</p>
                </div>
            </Hoja>
        </section>
    );
}

export default PoliGenesisPanel;