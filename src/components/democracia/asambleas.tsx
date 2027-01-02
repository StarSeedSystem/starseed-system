"use client";

// Asambleas: responder, calendario, videollamada y acta. Contrato: architecture/democracia-en-todo.md §2
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useInView } from "framer-motion";
import { CalendarPlus, Check, Clock, Download, HelpCircle, MapPin, Plus, Settings2, Users, Video, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { asambleasDe, cambiarAsamblea, responderAsamblea, useAsamblea, useIds, useNombres, type Respuesta } from "@/lib/democracia/datos";
import { alCalendario, ics, type Asamblea, type ModoAsistencia } from "@/lib/democracia/asambleas";
import type { Ambito } from "@/lib/democracia/votaciones";
import { construirUrlPublica, crearEnlacePublico, crearSesion, origenActual } from "@/lib/mensajeria/sesiones-vivas";
import { createClient } from "@/utils/supabase/client";
import { Area, Aviso, Boton, Campo, Cargando, Entrada, Panel, enlaceSeguro } from "./comun";
import { ConvocarAsamblea } from "./convocar-asamblea";
import { paraInput } from "./crear-votacion";

const cuando = (a: Asamblea) => {
    const hora = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });
    const dia = new Intl.DateTimeFormat("es", { weekday: "long", day: "numeric", month: "long" }).format(new Date(a.empieza));
    return `${dia}, ${hora.format(new Date(a.empieza))}${a.termina ? ` a ${hora.format(new Date(a.termina))}` : ""}`;
};

/** Crea la llamada de StarSeed para esta asamblea y devuelve su enlace (caben 8 personas). */
async function abrirLlamada(a: Asamblea): Promise<{ url: string | null; error: string | null }> {
    const s = await crearSesion({ tipo: "llamada:video", titulo: a.titulo, refId: a.id, ruta: `/asamblea/${a.id}`, acceso: { modo: "publico", permiso: "editar" } });
    if (!s.sesion) return { url: null, error: s.error };
    if (s.sesion.tokenPublico) return { url: construirUrlPublica(origenActual(), s.sesion, s.sesion.tokenPublico), error: null };
    return crearEnlacePublico(s.sesion.id, "editar");
}

export function TarjetaAsamblea({ id, enPagina, className }: { id: string; enPagina?: boolean; className?: string }) {
    const { dato: a, error, cargando, recargar, poner } = useAsamblea(id);
    const [ocupado, setOcupado] = useState(false);
    const [gestion, setGestion] = useState(false);
    const confirmar = useConfirm();
    const nombre = useNombres(a?.asistentes.map((x) => x.uid) ?? []);
    if (cargando && !a) return <Cargando alto={150} />;
    if (!a) return <Aviso tono={error ? "error" : "info"} alReintentar={() => void recargar()}>{error ?? "Esta asamblea no existe o solo la ven las personas convocadas."}</Aviso>;

    const hacer = async (p: Promise<Respuesta<Asamblea>>, bien?: string) => {
        setOcupado(true);
        const r = await p;
        setOcupado(false);
        if (r.error || !r.dato) { toast.error(r.error ?? "No se pudo completar."); return false; }
        poner(r.dato);
        if (bien) toast.success(bien);
        return true;
    };
    const videollamada = async () => {
        setOcupado(true);
        const r = await abrirLlamada(a);
        setOcupado(false);
        if (!r.url) { toast.error(r.error ?? "No se pudo abrir la llamada."); return; }
        await hacer(cambiarAsamblea(a.id, { enlace_video: r.url }), "Videollamada abierta. El enlace ya está en la asamblea.");
    };
    const descargar = () => {
        const url = URL.createObjectURL(new Blob([ics(a, `${window.location.origin}/asamblea/${a.id}`)], { type: "text/calendar;charset=utf-8" }));
        const l = Object.assign(document.createElement("a"), { href: url, download: "asamblea.ics" });
        l.click();
        setTimeout(() => URL.revokeObjectURL(url), 2_000);
    };
    const viva = a.estado === "convocada";
    const plazas = a.aforo ? a.aforo - (a.cuenta.presencial ?? 0) : null;
    const respuestas: { modo: ModoAsistencia; texto: string; icono: typeof Check; cabe: boolean }[] = [
        { modo: "presencial", texto: "Voy", icono: MapPin, cabe: a.presencial },
        { modo: "video", texto: "Videollamada", icono: Video, cabe: a.video },
        { modo: "quiza", texto: "Quizá", icono: HelpCircle, cabe: true },
        { modo: "no", texto: "No puedo", icono: X, cabe: true },
    ];
    const enlace = enlaceSeguro(a.enlace_video);
    const mapa = enlaceSeguro(a.mapa);
    const d = new Date(a.empieza);
    return (
        <Panel color="#F5B93D" className={className} aria-label={`Asamblea: ${a.titulo}`}>
            <div className="flex items-start gap-4">
                <div aria-hidden className={cn("w-14 shrink-0 overflow-hidden rounded-xl bg-white/[0.08] text-center", a.estado === "cancelada" && "opacity-50")}>
                    <div className="bg-[color:var(--dem)] py-0.5 text-xs font-semibold text-slate-950">{new Intl.DateTimeFormat("es", { month: "short" }).format(d)}</div>
                    <div className="py-1 text-2xl font-bold tabular-nums">{d.getDate()}</div>
                </div>
                <div className="min-w-0 flex-1">
                    <h3 className={cn("text-balance break-words font-semibold leading-snug", enPagina ? "text-2xl" : "text-base", a.estado === "cancelada" && "line-through opacity-70")}>{enPagina ? a.titulo : <Link href={`/asamblea/${a.id}`} className="cursor-pointer hover:underline">{a.titulo}</Link>}</h3>
                    <p className="mt-1 flex items-start gap-1.5 text-sm text-white/80"><Clock className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><time dateTime={a.empieza} className="first-letter:uppercase">{cuando(a)}</time></p>
                    {a.presencial && a.lugar && <p className="mt-0.5 flex items-start gap-1.5 text-sm text-white/80"><MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><span className="min-w-0 break-words">{a.lugar}{mapa && <> · <a href={mapa} target="_blank" rel="noopener noreferrer" className="cursor-pointer underline underline-offset-2">Ver mapa</a></>}</span></p>}
                    {a.video && !enlace && <p className="mt-0.5 flex items-start gap-1.5 text-sm text-white/80"><Video className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />El enlace de la videollamada aparecerá aquí cuando se abra.</p>}
                    {a.estado !== "convocada" && <p className="mt-1 text-sm font-medium text-[color:var(--dem)]">{a.estado === "cancelada" ? "Cancelada" : "Celebrada"}</p>}
                </div>
            </div>
            {a.motivo && <p className={cn("mt-3 whitespace-pre-line break-words text-sm leading-relaxed text-white/80", !enPagina && "line-clamp-3")}>{a.motivo}</p>}
            {a.orden_dia.length > 0 && (enPagina ? (
                <div className="mt-4"><h4 className="text-sm font-semibold">Orden del día</h4><ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm text-white/85 marker:text-white/55">{a.orden_dia.map((t, i) => <li key={i} className="break-words">{t}</li>)}</ol></div>
            ) : <p className="mt-2 text-xs text-white/65">{a.orden_dia.length === 1 ? "1 punto" : `${a.orden_dia.length} puntos`} en el orden del día</p>)}

            {viva && (
                <div role="radiogroup" aria-label="¿Asistes?" className="mt-4 grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap">
                    {respuestas.filter((r) => r.cabe).map((r) => {
                        const mia = a.mi_modo === r.modo;
                        const lleno = r.modo === "presencial" && plazas !== null && plazas <= 0 && !mia;
                        return (
                            <button key={r.modo} type="button" role="radio" aria-checked={mia} disabled={ocupado || lleno} onClick={() => void hacer(responderAsamblea(a.id, r.modo))}
                                className={cn("inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--dem)]", mia ? "bg-[color:var(--dem)] text-slate-950" : "bg-white/[0.07] hover:bg-white/[0.13]")}>
                                <r.icono className="h-4 w-4 shrink-0" aria-hidden />{lleno ? "Lleno" : r.texto}{(a.cuenta[r.modo] ?? 0) > 0 && <span className="tabular-nums opacity-70">{a.cuenta[r.modo]}</span>}
                            </button>
                        );
                    })}
                </div>
            )}
            {viva && plazas !== null && plazas > 0 && <p className="mt-1.5 text-xs text-white/65">{plazas === 1 ? "Queda 1 plaza" : `Quedan ${plazas} plazas`} en el lugar.</p>}

            <div className="mt-3 flex flex-wrap gap-1.5">
                {viva && enlace && <a href={enlace} target={enlace.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl bg-[#5BB0FF] px-3.5 text-sm font-semibold text-slate-950 transition-[filter] duration-200 hover:brightness-110"><Video className="h-4 w-4" aria-hidden />Entrar a la videollamada</a>}
                {a.estado !== "cancelada" && <Boton icono={CalendarPlus} onClick={() => { alCalendario(a); toast.success("En tu calendario, con aviso un día y una hora antes."); }}>Añadir al calendario</Boton>}
                {a.estado !== "cancelada" && <Boton tono="texto" icono={Download} onClick={descargar}>Archivo .ics</Boton>}
                {a.puedo_gestionar && a.estado !== "cancelada" && <Boton tono="texto" icono={Settings2} aria-expanded={gestion} onClick={() => setGestion((x) => !x)}>Gestionar</Boton>}
            </div>

            {gestion && (
                <Gestion key={a.empieza + (a.lugar ?? "")} a={a} ocupado={ocupado} hacer={hacer} videollamada={videollamada}
                    cancelar={async () => { if (await confirmar({ title: "¿Cancelar la asamblea?", description: "Se avisará a todas las personas convocadas. No se puede deshacer.", confirmText: "Cancelar asamblea", cancelText: "Volver", destructive: true })) await hacer(cambiarAsamblea(a.id, { estado: "cancelada" }), "Asamblea cancelada"); }} />
            )}
            {a.acta && <div className="mt-4 border-t border-white/10 pt-3"><h4 className="text-sm font-semibold">Acta</h4><p className="mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-white/85">{a.acta}</p></div>}
            {enPagina && a.asistentes.length > 0 && (
                <div className="mt-4 border-t border-white/10 pt-3">
                    <h4 className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4" aria-hidden />Respuestas</h4>
                    <ul className="mt-2 grid gap-x-8 gap-y-1 text-sm sm:grid-cols-2">{a.asistentes.map((x) => <li key={x.uid} className="flex justify-between gap-3 text-white/85"><span className="min-w-0 break-words">{nombre(x.uid)}</span><span className="shrink-0 text-white/60">{respuestas.find((r) => r.modo === x.modo)?.texto}</span></li>)}</ul>
                </div>
            )}
        </Panel>
    );
}

function Gestion({ a, ocupado, hacer, videollamada, cancelar }: { a: Asamblea; ocupado: boolean; hacer: (p: Promise<Respuesta<Asamblea>>, bien?: string) => Promise<boolean>; videollamada: () => Promise<void>; cancelar: () => Promise<void> }) {
    const [empieza, setEmpieza] = useState(() => paraInput(new Date(a.empieza)));
    const [lugar, setLugar] = useState(a.lugar ?? "");
    const [acta, setActa] = useState(a.acta ?? "");
    const viva = a.estado === "convocada";
    const empezada = new Date(a.empieza).getTime() <= Date.now();
    const mover = () => {
        const ini = new Date(empieza);
        const dura = a.termina ? new Date(a.termina).getTime() - new Date(a.empieza).getTime() : 0;
        const fecha = ini.getTime() !== Math.floor(new Date(a.empieza).getTime() / 60_000) * 60_000;
        void hacer(cambiarAsamblea(a.id, { ...(fecha ? { empieza: ini.toISOString(), ...(dura ? { termina: new Date(ini.getTime() + dura).toISOString() } : {}) } : {}), ...(lugar.trim() !== (a.lugar ?? "") ? { lugar: lugar.trim() } : {}) }), "Cambio guardado y avisado");
    };
    return (
        <div className="mt-3 space-y-4 rounded-xl bg-white/[0.04] p-3">
            {viva && a.video && !a.enlace_video && <Boton icono={Video} ocupado={ocupado} onClick={() => void videollamada()}>Abrir videollamada</Boton>}
            {viva && (
                <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
                    <Campo rotulo="Nueva fecha"><Entrada type="datetime-local" value={empieza} onChange={(e) => setEmpieza(e.target.value)} /></Campo>
                    {a.presencial && <Campo rotulo="Lugar"><Entrada value={lugar} maxLength={300} onChange={(e) => setLugar(e.target.value)} /></Campo>}
                    <Boton disabled={ocupado || !empieza || (empieza === paraInput(new Date(a.empieza)) && lugar.trim() === (a.lugar ?? ""))} onClick={mover}>Guardar y avisar</Boton>
                </div>
            )}
            {(empezada || a.estado === "celebrada") && (
                <div className="space-y-2">
                    <Campo rotulo="Acta: qué se habló y qué se acordó"><Area rows={5} maxLength={20000} value={acta} onChange={(e) => setActa(e.target.value)} /></Campo>
                    <Boton tono="fuerte" icono={Check} ocupado={ocupado} disabled={!acta.trim()} onClick={() => void hacer(cambiarAsamblea(a.id, { acta: acta.trim(), ...(viva ? { estado: "celebrada" as const } : {}) }), "Acta publicada")}>Publicar acta</Boton>
                </div>
            )}
            {viva && <Boton tono="peligro" icono={X} disabled={ocupado} onClick={() => void cancelar()}>Cancelar asamblea</Boton>}
        </div>
    );
}

/** Asambleas de una propuesta, una votación o un espacio, con su botón de convocar. */
export function AsambleasDe({ propuesta, votacion, ambito, ambitoRef, titulo, puedeConvocar, tituloNueva, siempre, className }: {
    propuesta?: string; votacion?: string; ambito?: Ambito; ambitoRef?: string | null; titulo?: string; puedeConvocar?: boolean; tituloNueva?: string;
    /** Enseña también la lista vacía y el error (en su propia sección). Si no, no ocupa sitio. */
    siempre?: boolean; className?: string;
}) {
    const { ids, error, recargar } = useIds(() => asambleasDe({ propuesta, votacion, ambito, ref: ambitoRef }), `${propuesta}:${votacion}:${ambito}:${ambitoRef}`);
    const [convocando, setConvocando] = useState(false);
    if (!siempre && !puedeConvocar && !ids?.length) return null;
    return (
        <section aria-label={titulo ?? "Asambleas"} className={cn("space-y-3", className)} style={{ ["--dem" as string]: "#F5B93D" }}>
            {(titulo || puedeConvocar) && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                    {titulo && <h2 className="text-lg font-semibold text-white">{titulo}</h2>}
                    {puedeConvocar && !(siempre && error) && <Boton icono={Plus} onClick={() => setConvocando(true)}>Convocar asamblea</Boton>}
                </div>
            )}
            {siempre && error ? <Aviso tono="error" alReintentar={() => void recargar()}>{error}</Aviso> : siempre && !ids ? <Cargando /> : siempre && !ids?.length ? <p className="rounded-2xl border border-dashed border-white/15 p-4 text-sm text-white/80">No hay asambleas convocadas. Cuando una decisión importe de verdad, convoca a hablarla en persona.</p> : null}
            {ids?.map((id) => <TarjetaAsamblea key={id} id={id} />)}
            {convocando && <ConvocarAsamblea abierto alCerrar={() => setConvocando(false)} alConvocar={() => void recargar()} titulo={tituloNueva} origen={{ proposal_id: propuesta, votacion_id: votacion, ambito, ambito_ref: ambitoRef }} />}
        </section>
    );
}

/** Las asambleas de una propuesta en su tarjeta. En listas largas solo lee las que se llegan a ver. */
export function AsambleasDePropuesta({ propuesta, titulo, autor, ambito, abierta }: { propuesta: string; titulo: string; autor: string | null; ambito: string; abierta: boolean }) {
    const caja = useRef<HTMLDivElement>(null);
    const visible = useInView(caja, { once: true, margin: "200px" });
    const [yo, setYo] = useState<string | null>(null);
    useEffect(() => { if (visible) void createClient().auth.getSession().then(({ data }) => setYo(data.session?.user.id ?? null)); }, [visible]);
    // En lo que es de toda la red convoca quien propone; en un espacio, cualquiera de sus miembros.
    const puede = abierta && !!yo && (ambito !== "global" || yo === autor);
    return <div ref={caja} className="mt-3 min-h-px">{visible && <AsambleasDe propuesta={propuesta} tituloNueva={titulo} puedeConvocar={puede} />}</div>;
}
