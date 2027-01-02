"use client";

// La votación, igual en todas partes: publicación, chat, tablero de un grupo, página propia. Contrato: architecture/democracia-en-todo.md §1
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowDown, ArrowUp, Check, CircleStop, Clock, EyeOff, Heart, Link2, Lock, Minus, MonitorPlay, Play, Plus, Settings2, ShieldCheck, SkipForward, Star, ThumbsDown, ThumbsUp, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { cambiarOpcion, cerrarVotacion, comprobanteDe, papeletasDe, sugerirOpcion, useNombres, useVotacion, votantesDe, votar, type Respuesta } from "@/lib/democracia/datos";
import { colaEnDirecto, creditos, faltaEnVoto, huellaDe, nivelDe, ordenDeMiVoto, plural, recuentoCoincide, resultado, tiempoRestante, tipoDe, type OpcionVotacion, type Votacion, type Voto } from "@/lib/democracia/votaciones";
import { Aviso, Boton, Cargando, Campo, Entrada, Panel, Selector, compartirEnlace, enlaceSeguro, temaDe } from "./comun";
import estilos from "./democracia.module.css";

const ConvocarAsamblea = dynamic(() => import("./convocar-asamblea").then((m) => m.ConvocarAsamblea), { ssr: false });
const AsambleasDe = dynamic(() => import("./asambleas").then((m) => m.AsambleasDe), { ssr: false });

type Hacer = (p: Promise<Respuesta<Votacion>>, bien?: string) => Promise<boolean>;

/** Barra de recuento: el ancho crece desde cero la primera vez; con movimiento reducido aparece ya puesta. */
function Barra({ pct, marca, fuerte }: { pct: number; marca?: number; fuerte?: boolean }) {
    return (
        <span aria-hidden className="relative block h-1.5 overflow-hidden rounded-full bg-white/10">
            <span className={cn("absolute inset-y-0 left-0 w-full origin-left rounded-full bg-[color:var(--dem)] transition-transform duration-300 ease-out motion-reduce:transition-none", !fuerte && "opacity-60")} style={{ transform: `scaleX(${Math.min(100, Math.max(0, pct)) / 100})` }} />
            {marca !== undefined && <span className="absolute inset-y-0 w-0.5 bg-white" style={{ left: `${marca}%` }} />}
        </span>
    );
}

function TextoOpcion({ o, grande }: { o: OpcionVotacion; grande?: boolean }) {
    const href = enlaceSeguro(o.enlace);
    return (
        <span className="min-w-0 flex-1 text-left">
            <span className={cn("block break-words font-medium text-white", grande ? "text-xl sm:text-2xl" : "text-sm")}>{o.texto}</span>
            {(o.detalle || href) && (
                <span className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 text-white/65", grande ? "text-base" : "text-xs")}>
                    {o.detalle && <span className="break-words">{o.detalle}</span>}
                    {href && <a href={href} target={href.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex cursor-pointer items-center gap-1 underline decoration-white/30 underline-offset-2 hover:text-white"><Link2 className="h-3 w-3" aria-hidden />Abrir</a>}
                </span>
            )}
        </span>
    );
}

/** Más y menos para repartir, puntuar con intensidad… sin teclado en el móvil. */
function Pasos({ valor, paso, max, alCambiar, rotulo }: { valor: number; paso: number; max: number; alCambiar: (n: number) => void; rotulo: string }) {
    const b = "grid h-10 w-10 cursor-pointer place-items-center rounded-lg bg-white/[0.08] text-white transition-colors duration-200 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-35 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--dem)]";
    return (
        <span role="group" aria-label={rotulo} className="flex shrink-0 items-center gap-1">
            <button type="button" className={b} disabled={valor <= 0} onClick={() => alCambiar(Math.max(0, valor - paso))} aria-label={`Quitar a ${rotulo}`}><Minus className="h-4 w-4" aria-hidden /></button>
            <output className="w-9 text-center text-sm font-semibold tabular-nums" aria-live="polite">{valor}</output>
            <button type="button" className={b} disabled={max <= 0} onClick={() => alCambiar(valor + Math.min(paso, max))} aria-label={`Dar a ${rotulo}`}><Plus className="h-4 w-4" aria-hidden /></button>
        </span>
    );
}

// ── Papeleta: cada tipo con su gesto ──
function Papeleta({ v, hacer, ocupado }: { v: Votacion; hacer: Hacer; ocupado: boolean }) {
    const r = resultado(v);
    const mio = v.mi_voto ?? {};
    const guardado = JSON.stringify(v.mi_voto);
    const [voto, setVoto] = useState<Voto>({});
    const [orden, setOrden] = useState<string[]>([]);
    useEffect(() => {
        setVoto(v.tipo === "ranking" ? {} : (JSON.parse(guardado) as Voto | null) ?? {});
        setOrden(v.tipo === "ranking" ? ordenDeMiVoto({ ...v, mi_voto: JSON.parse(guardado) as Voto | null }) : []);
        // Solo cuando cambia lo guardado: un voto ajeno no borra lo que estás marcando.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [v.id, guardado]);

    const puede = v.abierta && v.puedo_votar && !(v.secreta && v.ya_vote);
    const directo = (v.tipo === "si_no" || v.tipo === "unica") && !v.secreta && v.nivel !== "importante";
    const elegir = (id: string) => (directo ? void hacer(votar(v, { [id]: 1 })) : setVoto({ [id]: 1 }));
    const elegida = (id: string) => (directo ? mio : voto)[id] > 0;
    const final: Voto = v.tipo === "ranking" ? Object.fromEntries(orden.map((id, i) => [id, i + 1])) : Object.fromEntries(Object.entries(voto).filter(([, n]) => n > 0));
    const mioNormal: Voto = v.tipo === "ranking" ? Object.fromEntries(ordenDeMiVoto(v).map((id, i) => [id, i + 1])) : mio;
    const cambiado = JSON.stringify(Object.entries(final).sort()) !== JSON.stringify(Object.entries(mioNormal).sort());
    const falta = faltaEnVoto(v, final);
    const linea = (id: string) => r?.lineas.find((l) => l.opcion.id === id);
    const gana = (id: string) => r?.gana?.id === id;
    const suma = Object.values(voto).reduce((a, b) => a + b, 0);

    const fila = "flex w-full min-w-0 items-center gap-3 rounded-xl px-3 py-2.5 transition-colors duration-200";
    const resumen = (o: OpcionVotacion) => {
        const l = linea(o.id);
        return l ? (
            <span className="mt-2 flex items-center gap-3">
                <span className="min-w-0 flex-1"><Barra pct={l.pct} fuerte={gana(o.id) || elegida(o.id)} /></span>
                <span className="shrink-0 text-xs tabular-nums text-white/75">{l.texto}</span>
            </span>
        ) : null;
    };

    let cuerpo: ReactNode;
    if (v.tipo === "si_no") {
        const iconos = [ThumbsUp, ThumbsDown, Minus];
        const favor = linea(v.opciones[0]?.id ?? "");
        cuerpo = (
            <div className="space-y-3">
                <div role="radiogroup" aria-label={v.titulo} className="grid grid-cols-3 gap-2">
                    {v.opciones.map((o, i) => {
                        const I = iconos[i] ?? Minus;
                        const l = linea(o.id);
                        return (
                            <button key={o.id} type="button" role="radio" aria-checked={elegida(o.id)} disabled={!puede || ocupado} onClick={() => elegir(o.id)}
                                className={cn("flex min-h-[76px] min-w-0 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl px-1 text-sm font-semibold transition-colors duration-200 disabled:cursor-default focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--dem)]",
                                    elegida(o.id) ? "bg-[color:var(--dem)] text-slate-950" : "bg-white/[0.06] text-white enabled:hover:bg-white/[0.12]")}>
                                <I className="h-5 w-5" aria-hidden />
                                <span className="text-[13px] leading-tight">{o.texto}</span>
                                {l && <span className="text-xs font-medium tabular-nums opacity-80">{l.valor}</span>}
                            </button>
                        );
                    })}
                </div>
                {favor && v.participantes > 0 && (
                    <div>
                        <Barra pct={favor.pct} marca={v.umbral} fuerte />
                        <p className="mt-1.5 text-xs text-white/65">{Math.round(favor.pct)} % a favor. La marca es la mayoría necesaria: {v.umbral} %.</p>
                    </div>
                )}
            </div>
        );
    } else if (v.tipo === "ranking" && puede) {
        const mover = (i: number, d: number) => setOrden((s) => { const n = [...s]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
        const fuera = v.opciones.filter((o) => !orden.includes(o.id));
        cuerpo = (
            <div className="space-y-2">
                {orden.length > 0 && (
                    <ol className="space-y-1.5">
                        {orden.map((id, i) => {
                            const o = v.opciones.find((x) => x.id === id);
                            return o && (
                                <li key={id} className={cn(fila, "bg-white/[0.08] py-1.5")}>
                                    <span className="w-5 shrink-0 text-center text-lg font-bold tabular-nums text-[color:var(--dem)]">{i + 1}</span>
                                    <TextoOpcion o={o} />
                                    <Boton tono="texto" icono={ArrowUp} disabled={i === 0} aria-label={`Subir ${o.texto}`} onClick={() => mover(i, -1)} />
                                    <Boton tono="texto" icono={ArrowDown} disabled={i === orden.length - 1} aria-label={`Bajar ${o.texto}`} onClick={() => mover(i, 1)} />
                                    <Boton tono="texto" icono={X} aria-label={`Quitar ${o.texto} de tu orden`} onClick={() => setOrden((s) => s.filter((x) => x !== id))} />
                                </li>
                            );
                        })}
                    </ol>
                )}
                {fuera.length > 0 && <p className="pt-1 text-xs text-white/65">{orden.length ? "Toca la siguiente:" : "Toca las opciones en tu orden preferido, la mejor primero:"}</p>}
                <div className="flex flex-wrap gap-2">
                    {fuera.map((o) => <Boton key={o.id} onClick={() => setOrden((s) => [...s, o.id])} className="max-w-full break-words py-2 text-left">{o.texto}</Boton>)}
                </div>
                {v.ya_vote && r && <ul className="space-y-2 pt-2" aria-label="Cómo va">{[...r.lineas].sort((a, b) => b.valor - a.valor).map((l) => <li key={l.opcion.id} className="text-xs text-white/80">{l.opcion.texto}{resumen(l.opcion)}</li>)}</ul>}
            </div>
        );
    } else {
        const multiple = v.tipo === "multiple" || v.tipo === "turnos";
        const numerica = v.tipo === "reparto" || v.tipo === "cuadratica";
        const nota = v.tipo === "puntuacion";
        const llena = (o: OpcionVotacion) => v.tipo === "turnos" && o.cupo !== null && (o.votos ?? 0) >= o.cupo && !(mio[o.id] > 0);
        const alternar = (id: string) => setVoto((s) => {
            const marcadas = Object.keys(s).filter((k) => s[k] > 0);
            if (s[id]) return Object.fromEntries(marcadas.filter((k) => k !== id).map((k) => [k, 1]));
            return v.max_votos === 1 ? { [id]: 1 } : marcadas.length >= v.max_votos ? s : { ...s, [id]: 1 };
        });
        cuerpo = (
            <div role={v.tipo === "unica" ? "radiogroup" : "group"} aria-label={v.titulo} className="space-y-1.5">
                {v.opciones.map((o) => {
                    const marcada = elegida(o.id);
                    const interior = (
                        <span className="min-w-0 flex-1">
                            <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                                <TextoOpcion o={o} />
                                {gana(o.id) && <span className="shrink-0 rounded-md bg-[color:var(--dem)] px-1.5 py-0.5 text-xs font-semibold text-slate-950">Gana</span>}
                                {llena(o) && <span className="shrink-0 text-xs text-white/65">Completo</span>}
                                {puede && numerica && <Pasos valor={voto[o.id] ?? 0} paso={v.tipo === "reparto" ? 5 : 1} max={v.tipo === "reparto" ? 100 - suma : creditos({ ...voto, [o.id]: (voto[o.id] ?? 0) + 1 }) <= 100 ? 1 : 0} rotulo={o.texto} alCambiar={(n) => setVoto((s) => ({ ...s, [o.id]: n }))} />}
                                {puede && nota && (
                                    <span role="radiogroup" aria-label={`Nota para ${o.texto}`} className="flex shrink-0">
                                        {[1, 2, 3, 4, 5].map((n) => (
                                            <button key={n} type="button" role="radio" aria-checked={voto[o.id] === n} aria-label={`${n} de 5`} onClick={() => setVoto((s) => ({ ...s, [o.id]: s[o.id] === n ? 0 : n }))} className="grid h-10 w-9 cursor-pointer place-items-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--dem)]">
                                                <Star className={cn("h-5 w-5 transition-colors duration-200", (voto[o.id] ?? 0) >= n ? "fill-[color:var(--dem)] text-[color:var(--dem)]" : "text-white/40")} aria-hidden />
                                            </button>
                                        ))}
                                    </span>
                                )}
                            </span>
                            {resumen(o)}
                        </span>
                    );
                    if (numerica || nota || v.tipo === "ranking") return <div key={o.id} className={cn(fila, "bg-white/[0.05]")}>{interior}</div>;
                    return (
                        // div con papel de control: dentro puede ir el enlace «Abrir», que no cabe en un <button>.
                        <div key={o.id} role={multiple ? "checkbox" : "radio"} aria-checked={marcada} aria-disabled={!puede || ocupado || llena(o)} tabIndex={puede ? 0 : -1}
                            onClick={() => { if (puede && !ocupado && !llena(o)) (multiple ? alternar : elegir)(o.id); }}
                            onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === " " || e.key === "Enter") && puede && !ocupado && !llena(o)) { e.preventDefault(); (multiple ? alternar : elegir)(o.id); } }}
                            className={cn(fila, "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--dem)]", marcada ? "bg-white/[0.13]" : "bg-white/[0.05]", puede && !llena(o) ? "cursor-pointer hover:bg-white/[0.11]" : "cursor-default")}>
                            <span aria-hidden className={cn("grid h-6 w-6 shrink-0 place-items-center border-2 transition-colors duration-200", multiple ? "rounded-md" : "rounded-full", marcada ? "border-[color:var(--dem)] bg-[color:var(--dem)] text-slate-950" : "border-white/35")}>{marcada && <Check className="h-4 w-4" strokeWidth={3} />}</span>
                            {interior}
                        </div>
                    );
                })}
                {puede && v.tipo === "reparto" && <p className="pt-1 text-xs text-white/70" aria-live="polite">{100 - suma === 0 ? "Has repartido los 100 puntos." : `Te quedan ${100 - suma} de 100 puntos.`}</p>}
                {puede && v.tipo === "cuadratica" && <p className="pt-1 text-xs text-white/70" aria-live="polite">Te quedan {100 - creditos(voto)} de 100 créditos. Un voto cuesta 1, dos cuestan 4, tres cuestan 9.</p>}
            </div>
        );
    }

    return (
        <div className="space-y-3">
            {cuerpo}
            {puede && !directo && (cambiado || !v.ya_vote) && (
                <div className="flex flex-wrap items-center gap-3">
                    <Boton tono="fuerte" ocupado={ocupado} disabled={!!falta} onClick={() => void hacer(votar(v, final), v.secreta ? "Voto secreto guardado. Tu comprobante está en este aparato." : "Voto guardado")}>
                        {v.tipo === "turnos" ? "Confirmar turno" : !v.ya_vote ? "Votar" : Object.keys(final).length ? "Cambiar mi voto" : "Retirar mi voto"}
                    </Boton>
                    {falta && Object.keys(final).length > 0 && <span className="text-xs text-white/70">{falta}</span>}
                </div>
            )}
            {puede && directo && v.ya_vote && <Boton tono="texto" className="min-h-8 text-xs" disabled={ocupado} onClick={() => void hacer(votar(v, {}), "Voto retirado")}>Retirar mi voto</Boton>}
        </div>
    );
}

// ── Lista en directo: música, preguntas ──
const FORMATOS = ["Canción", "Artista", "Álbum", "Lista"];
function EnDirecto({ v, hacer, ocupado, pantalla }: { v: Votacion; hacer: Hacer; ocupado: boolean; pantalla?: boolean }) {
    const { sonando, espera, hechas } = colaEnDirecto(v);
    const musica = v.tema === "musica";
    const [texto, setTexto] = useState("");
    const [quien, setQuien] = useState("");
    const [enlace, setEnlace] = useState("");
    const [formato, setFormato] = useState(FORMATOS[0]);
    const puede = v.abierta && v.puedo_votar;
    const mio = v.mi_voto ?? {};
    const gestiona = v.puedo_gestionar && v.abierta && !pantalla;
    const alternar = (id: string) => {
        const n = { ...mio };
        if (n[id]) delete n[id]; else n[id] = 1;
        void hacer(votar(v, n));
    };
    const proponer = async () => {
        const detalle = musica ? [formato, quien.trim()].filter(Boolean).join(" · ") : undefined;
        if (await hacer(sugerirOpcion(v.id, { texto: texto.trim(), detalle, enlace: enlace.trim() || undefined }), "Propuesta añadida")) { setTexto(""); setQuien(""); setEnlace(""); }
    };
    return (
        <div className="space-y-4">
            <div className={cn("rounded-xl bg-[color:color-mix(in_srgb,var(--dem)_18%,transparent)]", pantalla ? "p-6" : "p-3.5")}>
                <div className="flex items-center gap-3">
                    {sonando && <span aria-hidden className={estilos.ecualizador}><i /><i /><i /></span>}
                    <span className="min-w-0 flex-1">
                        <span className="block text-xs text-white/70">{musica ? "Suena ahora" : "Ahora"}</span>
                        {sonando ? <TextoOpcion o={sonando} grande={pantalla} /> : <span className="text-sm text-white/80">{espera.length ? "Todavía nada. La más votada será la primera." : "Propón lo primero y empieza la lista."}</span>}
                    </span>
                </div>
                {gestiona && (sonando || espera.length > 0) && (
                    <div className="mt-3 flex flex-wrap gap-2">
                        {espera.length > 0 && <Boton tono="fuerte" icono={SkipForward} ocupado={ocupado} onClick={() => void hacer(cambiarOpcion(espera[0].id, "sonando"))}>Poner la más votada</Boton>}
                        {sonando && <Boton icono={Check} disabled={ocupado} onClick={() => void hacer(cambiarOpcion(sonando.id, "hecha"))}>Terminada</Boton>}
                    </div>
                )}
            </div>
            {espera.length > 0 && (
                <ol className="space-y-1.5" aria-label="En espera, por votos">
                    {espera.slice(0, pantalla ? 8 : 60).map((o, i) => (
                        <li key={o.id} className={cn("flex min-w-0 items-center gap-3 rounded-xl bg-white/[0.05] px-3", pantalla ? "py-4" : "py-2")}>
                            <span className={cn("w-6 shrink-0 text-center font-bold tabular-nums", i === 0 ? "text-[color:var(--dem)]" : "text-white/55", pantalla && "text-2xl")}>{i + 1}</span>
                            <TextoOpcion o={o} grande={pantalla} />
                            {gestiona && <Boton tono="texto" icono={Play} disabled={ocupado} aria-label={`Poner ${o.texto}`} title="Poner ahora" onClick={() => void hacer(cambiarOpcion(o.id, "sonando"))} />}
                            {(gestiona || (o.mia && v.abierta && !pantalla)) && <Boton tono="texto" icono={Trash2} disabled={ocupado} aria-label={`Quitar ${o.texto}`} title="Quitar" onClick={() => void hacer(cambiarOpcion(o.id, "retirada"))} />}
                            <button type="button" aria-pressed={mio[o.id] > 0} aria-label={`Votar ${o.texto}: ${plural(o.votos ?? 0, "voto", "votos")}`} disabled={!puede || ocupado || pantalla} onClick={() => alternar(o.id)}
                                className={cn("flex h-10 min-w-14 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2.5 font-semibold tabular-nums transition-colors duration-200 disabled:cursor-default focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--dem)]", mio[o.id] ? "bg-[color:var(--dem)] text-slate-950" : "bg-white/[0.08] text-white enabled:hover:bg-white/15", pantalla && "text-xl")}>
                                <Heart className={cn("h-4 w-4", mio[o.id] && "fill-current")} aria-hidden />{o.votos ?? 0}
                            </button>
                        </li>
                    ))}
                </ol>
            )}
            {puede && v.sugerencias && !pantalla && (
                <form className="space-y-3 rounded-xl border border-white/10 p-3" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) void proponer(); }}>
                    <div className={cn("grid gap-3", musica && "sm:grid-cols-[7.5rem_1fr_1fr]")}>
                        {musica && <Campo rotulo="Qué es"><Selector value={formato} onChange={(e) => setFormato(e.target.value)}>{FORMATOS.map((f) => <option key={f}>{f}</option>)}</Selector></Campo>}
                        <Campo rotulo={musica ? "Título o nombre" : "Tu propuesta"}><Entrada value={texto} maxLength={200} onChange={(e) => setTexto(e.target.value)} /></Campo>
                        {musica && formato !== "Artista" && <Campo rotulo="De quién"><Entrada value={quien} maxLength={120} onChange={(e) => setQuien(e.target.value)} /></Campo>}
                    </div>
                    {texto.trim() && <Campo rotulo="Enlace (opcional)" ayuda={musica ? "De Spotify, YouTube, Bandcamp o donde esté." : undefined}><Entrada type="url" inputMode="url" placeholder="https://" value={enlace} onChange={(e) => setEnlace(e.target.value)} /></Campo>}
                    <Boton type="submit" tono="fuerte" icono={Plus} ocupado={ocupado} disabled={!texto.trim()}>Proponer</Boton>
                </form>
            )}
            {hechas.length > 0 && !pantalla && (
                <details className="text-sm text-white/70">
                    <summary className="cursor-pointer py-1">{musica ? "Ya sonó" : "Ya pasó"} ({hechas.length})</summary>
                    <ul className="mt-1 space-y-1 pl-4">{hechas.map((o) => <li key={o.id} className="break-words">{o.texto}{o.detalle ? `, ${o.detalle}` : ""}</li>)}</ul>
                </details>
            )}
        </div>
    );
}

/** Comprobar mi voto secreto y repetir el recuento con las papeletas publicadas. */
function Comprobar({ v }: { v: Votacion }) {
    const [codigo, setCodigo] = useState(() => comprobanteDe(v.id) ?? "");
    const [dicho, setDicho] = useState<string | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const comprobar = async () => {
        setOcupado(true);
        const r = await papeletasDe(v.id);
        if (r.error || !r.dato) setDicho(r.error ?? "No se pudo leer.");
        else {
            const cuadra = recuentoCoincide(v, r.dato) ? `El recuento coincide con las ${r.dato.length} papeletas publicadas.` : "El recuento NO coincide con las papeletas publicadas. Avisa a quien lleva el espacio.";
            const huella = codigo.trim() ? await huellaDe(codigo) : null;
            const mia = huella && r.dato.find((p) => p.huella === huella);
            const voto = mia && v.opciones.filter((o) => mia.contenido[o.id]).map((o) => o.texto).join(", ");
            setDicho(`${huella ? (mia ? `Tu papeleta está contada: ${voto}. ` : "No hay ninguna papeleta con ese comprobante. ") : ""}${cuadra}`);
        }
        setOcupado(false);
    };
    return (
        <div className="space-y-3">
            <Campo rotulo="Tu comprobante" ayuda="Se guardó en el aparato con el que votaste. Sin él también puedes repetir el recuento."><Entrada value={codigo} onChange={(e) => setCodigo(e.target.value)} className="font-mono text-xs" /></Campo>
            <Boton icono={ShieldCheck} ocupado={ocupado} onClick={() => void comprobar()}>Comprobar</Boton>
            {dicho && <p role="status" className="text-sm text-white/85">{dicho}</p>}
        </div>
    );
}

function QuienVoto({ v }: { v: Votacion }) {
    const [lista, setLista] = useState<{ user_id: string; contenido: Voto }[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => { let vivo = true; void votantesDe(v.id).then((r) => { if (vivo) { setLista(r.dato ?? []); setError(r.error); } }); return () => { vivo = false; }; }, [v.id, v.participantes]);
    const nombre = useNombres(lista?.map((x) => x.user_id) ?? []);
    if (!lista) return <Cargando alto={60} />;
    if (error) return <Aviso tono="error">{error}</Aviso>;
    return <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">{lista.map((x) => <li key={x.user_id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{nombre(x.user_id)}</span><span className="min-w-0 break-words text-right text-white/65">{v.opciones.filter((o) => x.contenido[o.id]).map((o) => o.texto).join(", ")}</span></li>)}</ul>;
}

export function TarjetaVotacion({ id, pantalla, enPagina, className }: { id: string; /** Vista grande para un proyector: solo mirar. */ pantalla?: boolean; enPagina?: boolean; className?: string }) {
    const { dato: v, error, cargando, recargar, poner } = useVotacion(id);
    const [ocupado, setOcupado] = useState(false);
    const [panel, setPanel] = useState<"garantias" | "votantes" | "comprobar" | "gestion" | null>(null);
    const [convocando, setConvocando] = useState(false);
    const [convocadas, setConvocadas] = useState(0);
    const [, latir] = useState(0);
    const confirmar = useConfirm();
    const cierra = v?.abierta ? v.cierra : null;
    useEffect(() => {
        if (!cierra) return;
        const t = setInterval(() => { latir((n) => n + 1); if (new Date(cierra).getTime() <= Date.now()) void recargar(); }, 30_000);
        return () => clearInterval(t);
    }, [cierra, recargar]);
    const r = useMemo(() => (v ? resultado(v) : null), [v]);

    if (cargando && !v) return <Cargando alto={180} />;
    if (!v) return <Aviso tono={error ? "error" : "info"} alReintentar={() => void recargar()}>{error ?? "Esta votación no existe o solo la ven las personas de su espacio."}</Aviso>;

    const hacer: Hacer = async (p, bien) => {
        setOcupado(true);
        const x = await p;
        setOcupado(false);
        if (x.error || !x.dato) { toast.error(x.error ?? "No se pudo completar."); void recargar(); return false; }
        poner(x.dato);
        if (bien) toast.success(bien);
        return true;
    };
    const tema = temaDe(v.tema);
    const nivel = nivelDe(v.nivel);
    const Icono = tema.icono;
    const ruta = `/votacion/${v.id}`;
    const alternar = (p: typeof panel) => setPanel((x) => (x === p ? null : p));
    const porque = !v.abierta ? null : v.con_cuenta && !v.puedo_votar && !v.ya_vote ? "Aquí votan solo las personas de este espacio." : null;
    const cerrar = async (anular: boolean) => {
        const ok = await confirmar({ title: anular ? "¿Anular esta votación?" : "¿Cerrar ya la votación?", description: anular ? "Queda escrita como anulada y nadie podrá votar." : "Nadie podrá votar ni cambiar su voto después.", confirmText: anular ? "Anular" : "Cerrar", destructive: anular });
        if (ok) await hacer(cerrarVotacion(v.id, anular));
    };

    return (
        <Panel color={tema.color} className={cn("@container", pantalla && "border-0 bg-transparent p-0 shadow-none backdrop-blur-none sm:p-0", className)} aria-label={`Votación: ${v.titulo}`}>
            <header>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-white/70">
                    <span className="inline-flex items-center gap-1.5 font-medium text-[color:var(--dem)]"><Icono className="h-4 w-4" aria-hidden />{tema.nombre}</span>
                    <button type="button" aria-expanded={panel === "garantias"} onClick={() => alternar("garantias")} className="inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md underline decoration-white/25 underline-offset-2 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--dem)]">
                        {v.secreta ? <Lock className="h-3.5 w-3.5" aria-hidden /> : <ShieldCheck className="h-3.5 w-3.5" aria-hidden />}{nivel.nombre}
                    </button>
                    <span className="inline-flex items-center gap-1"><Users className="h-3.5 w-3.5" aria-hidden />{v.censo ? `${v.participantes} de ${v.censo}` : plural(v.participantes, "persona", "personas")}</span>
                    {(v.cierra || !v.abierta) && <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden />{v.abierta ? tiempoRestante(v.cierra) : v.estado === "anulada" ? "Anulada" : "Cerrada"}</span>}
                </div>
                <h3 className={cn("mt-1.5 text-balance break-words font-semibold leading-snug", pantalla ? "text-3xl sm:text-5xl" : enPagina ? "text-2xl" : "text-lg")}>{enPagina || pantalla ? v.titulo : <Link href={ruta} className="cursor-pointer rounded hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--dem)]">{v.titulo}</Link>}</h3>
                {v.detalle && <p className={cn("mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-white/75", !enPagina && "line-clamp-3")}>{v.detalle}</p>}
            </header>

            {panel === "garantias" && (
                <div className="mt-3 rounded-xl bg-white/[0.05] p-3 text-sm text-white/85">
                    <p className="font-medium">{tipoDe(v.tipo).nombre}: {tipoDe(v.tipo).frase.toLowerCase()}.</p>
                    <ul className="mt-1.5 space-y-1">{nivel.garantias.map((g) => <li key={g} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--dem)]" aria-hidden />{g}</li>)}</ul>
                    {v.quorum > 0 && <p className="mt-1.5">Tienen que votar al menos {plural(v.quorum, "persona", "personas")}.</p>}
                    {v.secreta && <p className="mt-1.5 text-xs text-white/65">Tu voto queda oculto para las demás personas y para la aplicación. Quien administra la base de datos del servidor podría observarla en el momento exacto en que votas.</p>}
                </div>
            )}

            <div className="mt-4">{v.tipo === "cola" ? <EnDirecto v={v} hacer={hacer} ocupado={ocupado} pantalla={pantalla} /> : <Papeleta v={v} hacer={hacer} ocupado={ocupado || !!pantalla} />}</div>

            {v.tipo !== "cola" && v.sugerencias && v.abierta && v.puedo_votar && !pantalla && <Sugerir v={v} hacer={hacer} ocupado={ocupado} />}

            <div className="mt-3 space-y-2 text-sm">
                {v.tipo !== "cola" && (r ? <p className={cn("font-medium", r.gana ? "text-[color:var(--dem)]" : "text-white/85", pantalla && "text-2xl")}>{r.frase}</p>
                    : <p className="flex items-center gap-2 text-white/70"><EyeOff className="h-4 w-4 shrink-0" aria-hidden />{v.resultados === "al_votar" ? "Verás el resultado cuando votes." : "El resultado se verá al cerrar, para que nadie vote por arrastre."}</p>)}
                {v.secreta && v.ya_vote && v.abierta && <p className="text-white/80">Ya votaste. Un voto secreto no se puede cambiar.</p>}
                {porque && <p className="text-white/80">{porque}</p>}
                {v.abierta && !v.con_cuenta && !pantalla && <AvisoSesion compacto texto="Inicia sesión para votar" detalle="Mientras tanto puedes mirar." />}
            </div>

            {!pantalla && (
                <footer className="mt-3 flex flex-wrap items-center gap-1 border-t border-white/10 pt-2">
                    <Boton tono="texto" icono={Link2} onClick={() => void compartirEnlace(v.titulo, ruta).then((x) => x === "copiado" && toast.success("Enlace copiado"))}>Compartir</Boton>
                    {v.tipo === "cola" && <Link href={`${ruta}?pantalla=1`} className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-2 text-sm font-medium text-white/70 transition-colors duration-200 hover:text-white"><MonitorPlay className="h-4 w-4" aria-hidden />Pantalla</Link>}
                    {!v.secreta && v.con_cuenta && v.resultados_visibles && v.participantes > 0 && <Boton tono="texto" icono={Users} aria-expanded={panel === "votantes"} onClick={() => alternar("votantes")}>Quién votó</Boton>}
                    {v.secreta && !v.abierta && v.estado === "cerrada" && <Boton tono="texto" icono={ShieldCheck} aria-expanded={panel === "comprobar"} onClick={() => alternar("comprobar")}>Comprobar</Boton>}
                    {v.puedo_gestionar && <Boton tono="texto" icono={Settings2} aria-expanded={panel === "gestion"} onClick={() => alternar("gestion")}>Gestionar</Boton>}
                </footer>
            )}
            {panel === "votantes" && <div className="mt-2"><QuienVoto v={v} /></div>}
            {panel === "comprobar" && <div className="mt-2"><Comprobar v={v} /></div>}
            {panel === "gestion" && (
                <div className="mt-2 flex flex-wrap gap-2">
                    <Boton icono={Users} onClick={() => setConvocando(true)}>Convocar asamblea</Boton>
                    {v.abierta && v.nivel !== "secreta" && v.nivel !== "importante" && <Boton icono={CircleStop} disabled={ocupado} onClick={() => void cerrar(false)}>Cerrar ya</Boton>}
                    {v.abierta && <Boton tono="peligro" icono={X} disabled={ocupado} onClick={() => void cerrar(true)}>Anular</Boton>}
                </div>
            )}
            {convocando && <ConvocarAsamblea abierto alCerrar={() => setConvocando(false)} alConvocar={() => setConvocadas((n) => n + 1)} origen={{ votacion_id: v.id }} titulo={`Asamblea: ${v.titulo}`} />}
            {(enPagina || convocadas > 0) && !pantalla && v.con_cuenta && <AsambleasDe key={convocadas} votacion={v.id} className="mt-4" />}
        </Panel>
    );
}

function Sugerir({ v, hacer, ocupado }: { v: Votacion; hacer: Hacer; ocupado: boolean }) {
    const [texto, setTexto] = useState("");
    return (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (texto.trim()) void hacer(sugerirOpcion(v.id, { texto: texto.trim() }), "Opción añadida").then((ok) => ok && setTexto("")); }}>
            <Entrada aria-label="Proponer otra opción" placeholder="Proponer otra opción" value={texto} maxLength={200} onChange={(e) => setTexto(e.target.value)} />
            <Boton type="submit" icono={Plus} disabled={!texto.trim() || ocupado}>Añadir</Boton>
        </form>
    );
}
