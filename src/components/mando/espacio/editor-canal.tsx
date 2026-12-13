"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, MessageSquarePlus, X } from "lucide-react";
import type { IdCanalEspacio } from "@/lib/canales/espacio-canal";
import {
    contarCambios, diffLineas, sha256Texto, TOPE_BYTES_EDITAR, TOPE_NOTA, type ResumenPropuesta,
} from "@/lib/canales/propuesta-cambio";

interface Props {
    canal: IdCanalEspacio;
    raizId: string;
    ruta: string;
    /** Texto original tal como llegó del servidor. */
    original: string;
    /** El servidor lo recortó (pasa de 200 KB): no se puede editar aquí. */
    recortado?: boolean;
    onCerrar: () => void;
    /** Rellena el cuadro de mensaje del canal. No envía nada. */
    onPedirCambio: (texto: string) => void;
}

function fechaHora(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function EditorCanal({ canal, raizId, ruta, original, recortado, onCerrar, onPedirCambio }: Props) {
    const [nuevo, setNuevo] = useState(original);
    const [nota, setNota] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [enlaceBiblioteca, setEnlaceBiblioteca] = useState<string | null>(null);
    const [hecho, setHecho] = useState<{ id: string; texto: string } | null>(null);
    const [propuestas, setPropuestas] = useState<ResumenPropuesta[] | null>(null);
    const numeros = useRef<HTMLDivElement>(null);
    const [paso, setPaso] = useState<"inicio" | "confirmar" | "encargando">("inicio");
    const [encargo, setEncargo] = useState<{ cola: string; tarea: string; yaEncargada: boolean } | null>(null);
    const [errorEncargo, setErrorEncargo] = useState<string | null>(null);

    const diff = useMemo(() => (recortado ? [] : diffLineas(original, nuevo)), [original, nuevo, recortado]);
    const cambios = useMemo(() => contarCambios(diff), [diff]);
    const lineas = nuevo.split("\n").length;

    const cargarPropuestas = useCallback(async () => {
        try {
            const r = await fetch(`/api/mando/canales/propuesta?canal=${encodeURIComponent(canal)}&ruta=${encodeURIComponent(ruta)}`, { cache: "no-store" });
            const j = (await r.json()) as { ok?: boolean; propuestas?: ResumenPropuesta[] };
            setPropuestas(r.ok && j.ok !== false ? (j.propuestas ?? []) : []);
        } catch {
            setPropuestas([]);
        }
    }, [canal, ruta]);

    useEffect(() => { void cargarPropuestas(); }, [cargarPropuestas]);

    if (recortado) {
        return (
            <div className="flex flex-col gap-2 rounded border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100" data-testid="editor-recortado">
                <p className="font-medium">Este archivo no se puede editar aquí.</p>
                <p className="text-[11px]">
                    Pasa de 200 KB y solo llegó la primera parte. Si lo editaras así, la propuesta perdería el resto del archivo.
                    Pide el cambio a un agente.
                </p>
                <button type="button" onClick={onCerrar} className="min-h-[40px] w-fit cursor-pointer rounded-lg border border-white/20 px-3 py-2 text-xs text-white/85 hover:bg-white/10">
                    Volver a la vista
                </button>
            </div>
        );
    }

    const demasiado = new TextEncoder().encode(nuevo).length > TOPE_BYTES_EDITAR;

    const encargar = async () => {
        if (!hecho) return;
        setPaso("encargando");
        setErrorEncargo(null);
        try {
            const resp = await fetch("/api/mando/canales/propuesta", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accion: "encargar", id: hecho.id }),
            });
            const j = (await resp.json().catch(() => ({}))) as { ok?: boolean; cola?: string; tarea?: string; yaEncargada?: boolean; error?: string };
            if (!resp.ok || j.ok === false || !j.cola || !j.tarea) {
                setErrorEncargo(j.error || "No se pudo encargar a los agentes. Prueba otra vez.");
                setPaso("inicio");
                return;
            }
            setEncargo({ cola: j.cola, tarea: j.tarea, yaEncargada: j.yaEncargada === true });
            setPaso("inicio");
            void cargarPropuestas();
        } catch {
            setErrorEncargo("No se pudo encargar a los agentes. Prueba otra vez.");
            setPaso("inicio");
        }
    };

    const proponer = async () => {
        setEncargo(null);
        setErrorEncargo(null);
        setPaso("inicio");
        setEnviando(true);
        setError(null);
        setEnlaceBiblioteca(null);
        try {
            const resp = await fetch("/api/mando/canales/propuesta", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ canal, raizId, ruta, baseSha256: sha256Texto(original), nuevo, nota }),
            });
            const j = (await resp.json().catch(() => ({}))) as { ok?: boolean; id?: string; texto?: string; error?: string; enlace?: string };
            if (!resp.ok || j.ok === false || !j.id || !j.texto) {
                setError(j.error || "No se pudo guardar la propuesta. Prueba otra vez.");
                if (j.enlace) setEnlaceBiblioteca(j.enlace);
                return;
            }
            setHecho({ id: j.id, texto: j.texto });
            onPedirCambio(j.texto);
            void cargarPropuestas();
        } catch {
            setError("No se pudo guardar la propuesta. Prueba otra vez.");
        } finally {
            setEnviando(false);
        }
    };

    return (
        <div className="flex flex-col gap-2" data-testid="editor-canal">
            <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-white/70">
                    Editando <code className="text-white">{ruta}</code>. El archivo no se toca: esto crea una propuesta que va al director por el canal.
                </p>
                <button type="button" onClick={onCerrar} aria-label="Cerrar el editor" className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded-lg border border-white/15 text-white/70 hover:bg-white/10">
                    <X className="h-4 w-4" aria-hidden />
                </button>
            </div>

            <div className="grid gap-2 lg:grid-cols-2">
                <div className="flex max-h-[420px] min-h-[200px] overflow-hidden rounded border border-white/10 bg-black/40">
                    <div ref={numeros} aria-hidden className="select-none overflow-hidden border-r border-white/10 px-2 py-2 text-right font-mono text-[11px] leading-5 text-white/35">
                        {Array.from({ length: lineas }, (_, i) => <div key={i}>{i + 1}</div>)}
                    </div>
                    <textarea
                        aria-label="Contenido del archivo"
                        value={nuevo}
                        onChange={(e) => setNuevo(e.target.value)}
                        onScroll={(e) => { if (numeros.current) numeros.current.scrollTop = e.currentTarget.scrollTop; }}
                        spellCheck={false}
                        wrap="off"
                        className="min-w-0 flex-1 resize-none overflow-auto bg-transparent px-2 py-2 font-mono text-[11px] leading-5 text-white/90 outline-none focus-visible:ring-1 focus-visible:ring-violet-400"
                    />
                </div>
                <div className="max-h-[420px] min-h-[200px] overflow-auto rounded border border-white/10 bg-black/40 py-2" data-testid="diff-en-vivo" aria-label="Diferencias con el original">
                    {cambios.total === 0 ? (
                        <p className="px-2 text-[11px] text-white/50">Sin cambios todavía.</p>
                    ) : (
                        <pre className="min-w-max font-mono text-[11px] leading-5">
                            {diff.map((l, i) => l.tipo === "igual" ? null : (
                                <div key={i} className={l.tipo === "anade" ? "bg-emerald-500/15 px-2 text-emerald-100" : "bg-rose-500/15 px-2 text-rose-100"} data-diff={l.tipo}>
                                    {(l.tipo === "anade" ? "+ " : "- ") + l.texto}
                                </div>
                            ))}
                        </pre>
                    )}
                </div>
            </div>
            <p className="text-[10px] text-white/50" role="status">
                {cambios.total === 0 ? "Sin cambios." : `${cambios.anadidas} línea(s) añadida(s), ${cambios.quitadas} quitada(s).`}
                {demasiado ? " El archivo nuevo pasa de 200 KB: no se puede proponer." : ""}
            </p>

            <label className="flex flex-col gap-1 text-[11px] text-white/70">
                Nota para el director (qué cambias y por qué)
                <input
                    type="text"
                    value={nota}
                    maxLength={TOPE_NOTA}
                    onChange={(e) => setNota(e.target.value)}
                    className="min-h-[40px] rounded border border-white/15 bg-black/40 px-2 text-xs text-white outline-none focus-visible:ring-1 focus-visible:ring-violet-400"
                />
            </label>

            {error ? (
                <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                    {error}
                    {enlaceBiblioteca ? <> <a href={enlaceBiblioteca} className="underline">Abrir la Biblioteca</a></> : null}
                </p>
            ) : null}
            {hecho ? (
                <p role="status" className="rounded border border-emerald-400/30 bg-emerald-500/10 px-2 py-1.5 text-[11px] text-emerald-100" data-testid="propuesta-hecha">
                    Propuesta {hecho.id} guardada. Ya está escrita en el cuadro del canal: envíala para que el director la encargue.
                </p>
            ) : null}
            {hecho ? (
                <div className="flex flex-col gap-1.5 rounded border border-white/10 bg-white/5 p-2" data-testid="encargar-agentes">
                    <p className="text-[11px] text-white/70">
                        Los agentes lo aplican por la cola, con las puertas de siempre; nada se escribe desde el navegador.
                    </p>
                    {encargo ? (
                        <p role="status" className="text-[11px] text-emerald-100" data-testid="encargo-hecho">
                            {encargo.yaEncargada ? "Ya estaba encargada. " : ""}Encargo en cola: {encargo.cola} · tarea {encargo.tarea}
                        </p>
                    ) : paso === "inicio" ? (
                        <button
                            type="button"
                            onClick={() => setPaso("confirmar")}
                            className="inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-violet-400/40 px-3 py-2 text-xs text-violet-100 hover:bg-violet-500/20"
                        >
                            <Bot className="h-3.5 w-3.5" aria-hidden />
                            Encargar a los agentes
                        </button>
                    ) : (
                        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Confirmar el encargo">
                            <span className="text-[11px] text-white/80">Se creará una cola con esta única tarea. ¿Seguro?</span>
                            <button
                                type="button"
                                onClick={() => void encargar()}
                                disabled={paso === "encargando"}
                                className="inline-flex min-h-[40px] cursor-pointer items-center rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {paso === "encargando" ? "Encargando…" : "Sí, encargar"}
                            </button>
                            <button
                                type="button"
                                onClick={() => setPaso("inicio")}
                                disabled={paso === "encargando"}
                                className="min-h-[40px] cursor-pointer rounded-lg border border-white/20 px-3 py-2 text-xs text-white/80 hover:bg-white/10 disabled:opacity-50"
                            >
                                Cancelar
                            </button>
                        </div>
                    )}
                    {errorEncargo ? (
                        <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">{errorEncargo}</p>
                    ) : null}
                </div>
            ) : null}

            <button
                type="button"
                onClick={() => void proponer()}
                disabled={enviando || cambios.total === 0 || demasiado}
                className="inline-flex min-h-[44px] w-fit cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
                <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
                Proponer este cambio
            </button>

            <div>
                <h4 className="mb-1 text-[11px] font-semibold text-white/85">Propuestas de este archivo</h4>
                {propuestas === null ? (
                    <p className="text-[11px] text-white/50">Leyendo…</p>
                ) : propuestas.length === 0 ? (
                    <p className="text-[11px] text-white/50">Todavía no hay propuestas para este archivo.</p>
                ) : (
                    <ul className="flex flex-col gap-1 text-[11px] text-white/70" data-testid="lista-propuestas">
                        {propuestas.map((p) => (
                            <li key={p.id}>
                                <span className="font-mono text-white/85">{p.id}</span> · {p.estado} · {fechaHora(p.t)} · {p.lineas} línea(s)
                                {p.nota ? <span className="block text-[10px] text-white/50">{p.nota}</span> : null}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}
