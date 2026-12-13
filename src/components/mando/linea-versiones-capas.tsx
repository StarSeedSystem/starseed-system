"use client";

/**
 * «Línea de versiones por capa» y «Compilaciones en lista» (2026-12-12) · MetaGenesis › Publicación › Actualizaciones.
 * Una tarjeta por capa (qué llegó, por qué medio, cuándo, con enlaces al canal y al commit) y, encima, el grupo de
 * compilaciones de las apps que espera la aprobación de Maggasukha, con «Aprobar» y «Rechazar». Esos botones solo
 * escriben una petición (`POST /api/mando/lanzamientos/pruebas/control`): no compilan nada aquí.
 * Sondea `GET /api/mando/versiones-capas` cada 30 s sin parpadeo. Lo que falta dice «sin dato».
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, ExternalLink, Loader2, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
    haceTexto,
    NOMBRE_ESTADO_FILA,
    shaCorto,
    type FilaVersionCapa,
    type ListaCompilaciones,
    type RespuestaVersionesCapas,
    type TarjetaCapaVersiones,
} from "@/lib/mando/versiones-capas";

const SONDEO_MS = 30_000;
const ENLACE = "inline-flex min-h-9 items-center gap-1 rounded-md px-1.5 text-xs text-sky-300 underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300";
const TONO_ESTADO: Record<string, string> = {
    aplicada: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
    publicada: "border-emerald-500/30 bg-emerald-500/15 text-emerald-300",
    "en-lista": "border-sky-500/30 bg-sky-500/15 text-sky-300",
    aprobada: "border-sky-500/30 bg-sky-500/15 text-sky-300",
    compilando: "border-amber-500/30 bg-amber-500/15 text-amber-300",
    "esperando-aprobacion": "border-amber-500/30 bg-amber-500/15 text-amber-300",
    rechazada: "border-zinc-500/30 bg-zinc-500/20 text-zinc-300",
    fallida: "border-red-500/30 bg-red-500/15 text-red-300",
};

function Chip({ estado }: { estado: string }) {
    return (
        <span className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium ${TONO_ESTADO[estado] ?? "border-zinc-500/30 bg-zinc-500/20 text-zinc-300"}`}>
            {NOMBRE_ESTADO_FILA[estado] ?? estado}
        </span>
    );
}

function FilaLinea({ f, ahora }: { f: FilaVersionCapa; ahora: number }) {
    return (
        <li className="space-y-1 rounded-lg border border-white/10 bg-black/20 p-2.5 text-xs" data-testid="fila-version">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="font-mono text-white/90">{shaCorto(f.sha)}</span>
                <Chip estado={f.estado} />
                <span className="text-white/55">{haceTexto(f.t, ahora)}</span>
                {f.nCommits !== null ? <span className="text-white/55">{f.nCommits} {f.nCommits === 1 ? "cambio" : "cambios"}</span> : null}
            </div>
            {f.resumen ? <p className="break-words text-white/75">{f.resumen}</p> : null}
            {f.cambios.length ? (
                <ul className="list-disc space-y-0.5 pl-4 text-white/65">
                    {f.cambios.map((c, i) => (
                        <li key={`${i}-${c}`} className="break-words">{c}</li>
                    ))}
                </ul>
            ) : null}
            <p className="break-words text-white/50">Llegó por {f.medio}{f.quien ? ` · ${f.quien}` : ""}</p>
            <div className="flex flex-wrap gap-x-3">
                <a href={f.enlaceCanal} className={ENLACE} aria-label={`Ver canal de ${shaCorto(f.sha)}`}>
                    <ExternalLink className="h-3 w-3" aria-hidden /> Ver canal
                </a>
                {f.enlaceCommit ? (
                    <a href={f.enlaceCommit} target="_blank" rel="noreferrer noopener" className={ENLACE} aria-label={`Ver commit ${shaCorto(f.sha)}`}>
                        <ExternalLink className="h-3 w-3" aria-hidden /> Ver commit
                    </a>
                ) : null}
            </div>
        </li>
    );
}

function TarjetaCapa({ t, ahora, pantalla }: { t: TarjetaCapaVersiones; ahora: number; pantalla: RespuestaVersionesCapas["pantalla"] }) {
    const [abierta, setAbierta] = useState(false);
    const u = t.ultima;
    const idLinea = `linea-capa-${t.capa}`;
    return (
        <li className="min-w-0 space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3" data-testid={`capa-${t.capa}`}>
            <div className="flex flex-wrap items-center gap-2">
                <h5 className="text-[13px] font-semibold text-white/90">{t.nombre}</h5>
                {u ? <Chip estado={u.estado} /> : null}
            </div>
            <p className="break-words text-xs text-white/55">Llega por {t.medio}.</p>
            <p className="text-xs text-white/55">{t.reinstalar ? "Hace falta compilar y actualizar o reinstalar las apps." : "No hace falta reinstalar nada."}</p>
            {u ? (
                <p className="break-words text-xs text-white/80">
                    Última: <span className="font-mono">{shaCorto(u.sha)}</span> · {haceTexto(u.t, ahora)}
                    {u.nCommits !== null ? ` · ${u.nCommits} ${u.nCommits === 1 ? "cambio" : "cambios"}` : ""}
                    {u.resumen ? ` · ${u.resumen}` : ""}
                </p>
            ) : (
                <p className="text-xs text-white/50">Sin dato: aún no hay versiones anotadas en esta capa.</p>
            )}
            {t.capa === "interfaz" && pantalla ? (
                <p className="break-words text-xs text-white/60">
                    Pantalla de MetaGenesis: build {pantalla.build ?? "sin dato"} · {pantalla.estado === "al-dia" ? "al día" : pantalla.estado ?? "sin dato"}
                    {pantalla.t ? ` · ${haceTexto(pantalla.t, ahora)}` : ""}
                    {pantalla.freno ? ` · ${pantalla.freno}` : ""}
                </p>
            ) : null}
            {t.filas.length ? (
                <>
                    <button
                        type="button"
                        onClick={() => setAbierta((a) => !a)}
                        aria-expanded={abierta}
                        aria-controls={idLinea}
                        className="inline-flex min-h-9 items-center gap-1 rounded-md text-xs font-medium text-white/75 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-300"
                    >
                        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${abierta ? "rotate-180" : ""}`} aria-hidden />
                        {abierta ? "Ocultar la línea de tiempo" : `Ver la línea de tiempo (${t.filas.length})`}
                    </button>
                    {abierta ? (
                        <ol id={idLinea} className="space-y-2" aria-label={`Línea de tiempo de ${t.nombre}`}>
                            {t.filas.map((f, i) => (
                                <FilaLinea key={`${f.sha ?? "s"}-${f.t ?? i}-${i}`} f={f} ahora={ahora} />
                            ))}
                        </ol>
                    ) : null}
                </>
            ) : null}
        </li>
    );
}

type Accion = "aprobar-compilacion" | "rechazar-compilacion";

function Compilaciones({ lista, ahora, alCambiar }: { lista: ListaCompilaciones; ahora: number; alCambiar: () => void }) {
    const [ocupado, setOcupado] = useState<Accion | null>(null);
    const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
    const esperando = lista.estado === "esperando-aprobacion" && !!lista.id;

    const enviar = async (accion: Accion) => {
        if (!lista.id) return;
        setOcupado(accion);
        setAviso(null);
        try {
            const r = await fetch("/api/mando/lanzamientos/pruebas/control", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accion, grupo: lista.id }),
            });
            const j = (await r.json().catch(() => ({}))) as { ok?: boolean; error?: string };
            if (r.ok && j.ok !== false) {
                setAviso({ ok: true, texto: accion === "aprobar-compilacion" ? "Aprobada: el director la compilará en su próxima pasada." : "Rechazada: no se compilará." });
                alCambiar();
            } else {
                setAviso({ ok: false, texto: j.error || "No se pudo enviar la orden." });
            }
        } catch {
            setAviso({ ok: false, texto: "No se pudo enviar la orden: no hay conexión con Genesis." });
        } finally {
            setOcupado(null);
        }
    };

    return (
        <section aria-label="Compilaciones en lista" className="space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3" data-testid="compilaciones-en-lista">
            <h4 className="text-[13px] font-semibold text-white/90">Compilaciones en lista</h4>
            {lista.estado === "sin-grupo" ? (
                <p className="text-xs text-white/60">No hay compilaciones en espera.</p>
            ) : (
                <div className="space-y-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                        <Chip estado={lista.estado === "aprobada" ? "aprobada" : "esperando-aprobacion"} />
                        {lista.importante ? <span className="rounded-full border border-red-500/30 bg-red-500/15 px-2 py-0.5 text-[10px] text-red-300">Importante</span> : null}
                        <span className="text-white/65">
                            {lista.nPeticiones !== null ? `${lista.nPeticiones} ${lista.nPeticiones === 1 ? "petición junta" : "peticiones juntas"}` : "peticiones: sin dato"}
                        </span>
                        {lista.commit ? (
                            lista.enlaceCommit ? (
                                <a href={lista.enlaceCommit} target="_blank" rel="noreferrer noopener" className={ENLACE} aria-label={`Ver commit ${shaCorto(lista.commit)}`}>
                                    <span className="font-mono">{shaCorto(lista.commit)}</span> <ExternalLink className="h-3 w-3" aria-hidden />
                                </a>
                            ) : (
                                <span className="font-mono text-white/70">{shaCorto(lista.commit)}</span>
                            )
                        ) : null}
                    </div>
                    <p className="break-words text-white/65">
                        Abierta {haceTexto(lista.abiertoEn, ahora)}
                        {lista.hoy && lista.hoy.lanzadas !== null && lista.hoy.tope !== null ? ` · hoy van ${lista.hoy.lanzadas} de ${lista.hoy.tope} compilaciones` : ""}.
                    </p>
                    {lista.cambios.length ? (
                        <ul className="list-disc space-y-0.5 pl-4 text-white/75" aria-label="Cambios que esperan compilación">
                            {lista.cambios.map((c, i) => (
                                <li key={`${i}-${c}`} className="break-words">{c}</li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-white/50">Cambios: sin dato.</p>
                    )}
                    {esperando ? (
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <Button size="sm" disabled={ocupado !== null} onClick={() => void enviar("aprobar-compilacion")} className="min-h-10 text-xs">
                                {ocupado === "aprobar-compilacion" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                                Aprobar
                            </Button>
                            <Button size="sm" variant="outline" disabled={ocupado !== null} onClick={() => void enviar("rechazar-compilacion")} className="min-h-10 text-xs">
                                {ocupado === "rechazar-compilacion" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <XCircle className="h-3.5 w-3.5" aria-hidden />}
                                Rechazar
                            </Button>
                        </div>
                    ) : (
                        <p className="text-white/55">Ya está aprobada: el director la compila en su próxima pasada.</p>
                    )}
                </div>
            )}
            {aviso ? (
                <p role={aviso.ok ? "status" : "alert"} className={`break-words text-xs ${aviso.ok ? "text-emerald-300" : "text-rose-200"}`}>
                    {aviso.texto}
                </p>
            ) : null}
        </section>
    );
}

export function LineaVersionesCapas() {
    const [datos, setDatos] = useState<RespuestaVersionesCapas | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [ahora, setAhora] = useState(() => Date.now());
    const vivo = useRef(true);

    const leer = useCallback(async () => {
        try {
            const r = await fetch("/api/mando/versiones-capas", { cache: "no-store" });
            const j = (await r.json().catch(() => null)) as (RespuestaVersionesCapas & { error?: string }) | null;
            if (!vivo.current) return;
            if (r.ok && j && Array.isArray(j.capas)) {
                setDatos(j);
                setError(null);
            } else {
                setError(j?.error || "No se pudo leer la línea de versiones.");
            }
        } catch {
            if (vivo.current) setError("No se pudo leer la línea de versiones: sin conexión con Genesis.");
        }
        if (vivo.current) setAhora(Date.now());
    }, []);

    useEffect(() => {
        vivo.current = true;
        void leer();
        const id = setInterval(() => {
            if (typeof document === "undefined" || document.visibilityState !== "hidden") void leer();
        }, SONDEO_MS);
        return () => {
            vivo.current = false;
            clearInterval(id);
        };
    }, [leer]);

    return (
        <div className="space-y-3" data-testid="linea-versiones-capas">
            {datos ? <Compilaciones lista={datos.lista} ahora={ahora} alCambiar={() => void leer()} /> : null}
            <section aria-label="Línea de versiones por capa" className="space-y-2 rounded-2xl border border-white/10 bg-black/30 p-3">
                <h4 className="text-[13px] font-semibold text-white/90">Línea de versiones por capa</h4>
                <p className="text-xs text-white/55">Qué llegó a cada capa, por qué medio y cuándo. Cada cambio enlaza con su canal de producción y su commit.</p>
                {!datos && !error ? (
                    <p className="flex items-center gap-2 text-xs text-white/55" aria-busy="true">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Leyendo las versiones…
                    </p>
                ) : null}
                {error ? (
                    <p className="break-words text-xs text-rose-200" role="alert">
                        {error}{datos ? " Se muestra lo último que se pudo leer." : ""}
                    </p>
                ) : null}
                {datos ? (
                    <ul className="grid grid-cols-1 gap-2 lg:grid-cols-2" aria-label="Capas">
                        {datos.capas.map((t) => (
                            <TarjetaCapa key={t.capa} t={t} ahora={ahora} pantalla={datos.pantalla} />
                        ))}
                    </ul>
                ) : null}
            </section>
        </div>
    );
}

export default LineaVersionesCapas;
