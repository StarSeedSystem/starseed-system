"use client";

import { bloquesDeTexto, etiquetaOpcion, mensajeDeOpcion, opcionesDeTexto, type TrozoTexto } from "@/lib/mando/texto-canal";

function Trozos({ trozos }: { trozos: TrozoTexto[] }) {
    return trozos.map((t, i) => {
        if (t.clase === "negrita") return <strong key={i} className="font-semibold">{t.texto}</strong>;
        if (t.clase === "codigo") return <code key={i} className="rounded bg-black/35 px-1 py-0.5 font-mono text-[0.95em]">{t.texto}</code>;
        if (t.clase === "enlace") {
            return (
                <a key={i} href={t.url} target="_blank" rel="noopener noreferrer" className="cursor-pointer text-sky-300 underline underline-offset-2 transition-colors duration-200 hover:text-sky-200">
                    {t.texto}
                </a>
            );
        }
        return <span key={i}>{t.texto}</span>;
    });
}

const SANGRIA = ["pl-3", "pl-6", "pl-9"];

/** CAN0102A · El texto de un mensaje con su formato, para que no se vean asteriscos ni direcciones a medias. */
export function TextoCanal({ texto, className = "" }: { texto: string; className?: string }) {
    return (
        <div data-testid="texto-canal" className={`space-y-1 leading-relaxed break-words [overflow-wrap:anywhere] ${className}`}>
            {bloquesDeTexto(texto).map((b, i) => {
                if (b.clase === "espacio") return <div key={i} aria-hidden className="h-1" />;
                if (b.clase === "codigo") return <pre key={i} className="overflow-x-auto whitespace-pre-wrap rounded-lg bg-black/35 p-2 font-mono text-[0.95em]">{b.texto}</pre>;
                if (b.clase === "titulo") return <p key={i} className="pt-1 font-semibold"><Trozos trozos={b.trozos} /></p>;
                if (b.clase === "punto") {
                    return (
                        <p key={i} className={`relative ${SANGRIA[b.nivel]} before:absolute before:-ml-3 before:content-['•']`}>
                            <Trozos trozos={b.trozos} />
                        </p>
                    );
                }
                return <p key={i}><Trozos trozos={b.trozos} /></p>;
            })}
        </div>
    );
}

/** Las opciones «A) … B) …» del mensaje como botones; elegir una la manda como si se hubiera escrito. */
export function OpcionesCanal({ texto, ocupado = false, onElegir }: { texto: string; ocupado?: boolean; onElegir: (mensaje: string) => void }) {
    const opciones = opcionesDeTexto(texto);
    if (opciones.length === 0) return null;
    return (
        <div data-testid="opciones-canal" role="group" aria-label="Elige una opción" className="mt-2 flex flex-wrap gap-1.5">
            {opciones.map((o) => (
                <button
                    key={o.letra}
                    type="button"
                    disabled={ocupado}
                    title={o.texto}
                    onClick={() => onElegir(mensajeDeOpcion(o))}
                    className="min-h-9 cursor-pointer rounded-lg border border-sky-400/35 bg-sky-500/10 px-2.5 py-1.5 text-left text-[11px] text-sky-100 transition-colors duration-200 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {etiquetaOpcion(o)}
                </button>
            ))}
        </div>
    );
}
