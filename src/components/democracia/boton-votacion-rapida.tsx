"use client";

// Una decisión rápida desde el compositor del chat: se abre, se vota dentro del mensaje y cambia en vivo para todo el grupo.
import { useState } from "react";
import dynamic from "next/dynamic";
import { Vote } from "lucide-react";
import type { DmAttachment } from "@/lib/messages/dm";

const CrearVotacion = dynamic(() => import("./crear-votacion").then((m) => m.CrearVotacion), { ssr: false });

export function BotonVotacionRapida({ hiloId, onEnviar, modo = "boton" }: { hiloId: string; onEnviar: (r: { body: string; attachments: DmAttachment[] }) => void | Promise<void>; modo?: "boton" | "item-menu" }) {
    const [abierto, setAbierto] = useState(false);
    return (
        <>
            {modo === "item-menu" ? (
                <button type="button" onClick={() => setAbierto(true)} className="flex w-full cursor-pointer items-center gap-3 rounded-[14px] px-3 py-2.5 text-left transition-colors duration-200 hover:bg-white/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#34D399]">
                    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#6EE7B7]" style={{ background: "#34D3991f", boxShadow: "inset 0 0 0 1px #34D39966" }}><Vote className="h-4 w-4" /></span>
                    <span className="min-w-0"><span className="block text-[14px] font-semibold text-white">Votación</span><span className="block text-[12px] text-white/60">Decidid algo aquí mismo, en segundos</span></span>
                </button>
            ) : (
                <button type="button" onClick={() => setAbierto(true)} title="Abrir una votación" aria-label="Abrir una votación" className="ss-redondo grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full text-[#6EE7B7] transition-colors duration-200 hover:bg-[#34D399]/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#34D399]" style={{ background: "#34D39914", boxShadow: "inset 0 0 0 1px #34D39955" }}>
                    <Vote className="h-[18px] w-[18px]" aria-hidden />
                </button>
            )}
            {abierto && <CrearVotacion abierto alCerrar={() => setAbierto(false)} ambito="chat" ambitoRef={hiloId}
                alCrear={(id, titulo) => void onEnviar({ body: "", attachments: [{ kind: "votacion", name: titulo, refKind: "route", refId: id, route: `/votacion/${id}` }] })} />}
        </>
    );
}
