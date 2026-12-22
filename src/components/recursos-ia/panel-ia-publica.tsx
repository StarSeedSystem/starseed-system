"use client";

/**
 * PanelIaPublica — una pregunta suelta a la IA que ofrecen otras personas con cuenta (REP1222B).
 * El aviso está siempre a la vista, antes de enviar: quien atiende puede leer la pregunta.
 */
import { useEffect, useRef, useState } from "react";
import { Globe2, Loader2 } from "lucide-react";

import { BTN } from "@/components/astraura/s158/shared";
import { preguntarIaPublica } from "@/lib/network/ia-publica";
import { cn } from "@/lib/utils";
import { FOCO } from "./piezas";

export function PanelIaPublica() {
    const [pregunta, setPregunta] = useState("");
    const [respuesta, setRespuesta] = useState("");
    const [error, setError] = useState("");
    const [enCurso, setEnCurso] = useState(false);
    const corte = useRef<AbortController | null>(null);
    useEffect(() => () => corte.current?.abort(), []);

    const enviar = async () => {
        const c = new AbortController();
        corte.current = c;
        setRespuesta("");
        setError("");
        setEnCurso(true);
        try {
            await preguntarIaPublica(pregunta, { signal: c.signal, onTexto: (t) => setRespuesta((r) => r + t) });
        } catch (e) {
            if (!c.signal.aborted) setError(e instanceof Error ? e.message : "No se pudo.");
        } finally {
            if (corte.current === c) setEnCurso(false);
        }
    };

    return (
        <form
            className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-white/70"
            data-testid="panel-ia-publica"
            onSubmit={(ev) => {
                ev.preventDefault();
                void enviar();
            }}
        >
            <label htmlFor="ia-publica-pregunta" className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
                <Globe2 className="h-3.5 w-3.5 shrink-0 text-[#007FFF]" aria-hidden="true" /> Preguntar a la IA pública
            </label>
            <p id="ia-publica-aviso" className="leading-snug text-[#FFBF00]">
                Contesta el nodo de otra persona, que puede leer tu pregunta y ver tu dirección de internet. No escribas nada privado.
            </p>
            <textarea
                id="ia-publica-pregunta"
                aria-describedby="ia-publica-aviso"
                className={cn("min-h-16 w-full rounded-lg border border-white/10 bg-black/30 p-2 text-xs text-white/90", FOCO)}
                maxLength={8000}
                value={pregunta}
                onChange={(ev) => setPregunta(ev.target.value)}
            />
            <div className="flex flex-wrap items-center gap-2">
                <button type="submit" className={cn(BTN, FOCO, "disabled:opacity-50")} disabled={enCurso || !pregunta.trim()}>
                    {enCurso && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                    {enCurso ? "Buscando respuesta" : "Enviar a un nodo público"}
                </button>
                {enCurso && (
                    <button type="button" className={cn(BTN, FOCO)} onClick={() => corte.current?.abort()}>
                        Cancelar
                    </button>
                )}
                <span className="text-[10px] text-white/50">Con sesión iniciada, hasta 40 preguntas al día.</span>
            </div>
            {respuesta && (
                <p className="whitespace-pre-wrap break-words text-xs text-white/90" aria-live="polite">
                    {respuesta}
                </p>
            )}
            {error && (
                <p role="alert" className="text-[#FFBF00]">
                    {error}
                </p>
            )}
        </form>
    );
}
