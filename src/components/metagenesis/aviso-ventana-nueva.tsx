"use client";

/**
 * Aviso discreto de MetaGenesis cuando el enlace llega con `?ventana=nueva` (mensajes de Telegram o Hermes):
 * un mensaje no puede forzar una ventana y el navegador bloquearía una apertura automática, así que se
 * ofrece el botón «Abrir en ventana nueva». No sale si esta página ya es una ventana propia de MetaGenesis.
 */
import { useEffect, useState } from "react";
import { abrirMetaGenesis, esVentanaPropiaMetaGenesis } from "@/lib/metagenesis/abrir-ventana";

/** La dirección actual sin el parámetro `ventana` (para no volver a ofrecer el aviso en la ventana nueva). */
export function rutaSinAviso(href: string): string {
    try {
        const u = new URL(href);
        u.searchParams.delete("ventana");
        return `${u.pathname}${u.search}${u.hash}`;
    } catch {
        return "/metagenesis";
    }
}

export function AvisoVentanaNueva() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        try {
            const pide = new URLSearchParams(window.location.search).get("ventana") === "nueva";
            setVisible(pide && !esVentanaPropiaMetaGenesis());
        } catch {
            setVisible(false);
        }
    }, []);

    if (!visible) return null;
    return (
        <div
            role="status"
            data-testid="aviso-ventana-nueva"
            className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-sky-500/10 px-4 py-2 text-xs text-slate-200"
        >
            <span>MetaGenesis funciona mejor en su propia ventana.</span>
            <span className="flex items-center gap-2">
                <button
                    type="button"
                    onClick={() => {
                        void abrirMetaGenesis(rutaSinAviso(window.location.href)).then((r) => {
                            if (r !== "bloqueada") setVisible(false);
                        });
                    }}
                    className="cursor-pointer rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 font-medium text-sky-100 hover:bg-sky-500/25"
                >
                    Abrir en ventana nueva
                </button>
                <button
                    type="button"
                    onClick={() => setVisible(false)}
                    className="cursor-pointer rounded-lg px-2 py-1.5 text-slate-300 hover:bg-white/10"
                >
                    Ahora no
                </button>
            </span>
        </div>
    );
}
