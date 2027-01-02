"use client";

// Recursos compartidos: cuánto hay, quién lo tiene, reservas, voluntariado, notas y sugerencias. Contrato: architecture/democracia-en-todo.md §4
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CalendarClock, Check, Download, HandHeart, Link2, MapPin, Paperclip, Pencil, Plus, Search, Send, Sparkles, Trash2, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { chat } from "@/ai/client/chat";
import { createClient } from "@/utils/supabase/client";
import { senalEsencial } from "@/lib/consumo/guardian";
import { onTableChange } from "@/lib/realtime/realtime";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AttachFilePickerButton } from "@/components/files/universal-file-picker";
import { loadCommonsResources } from "@/lib/governance/political";
import { anotarRecurso, guardarRecurso, recursosDe, resolverUso, usarRecurso, useNombres, type Respuesta } from "@/lib/democracia/datos";
import { CLASES_RECURSO, sugerencias, type AdjuntoNota, type ClaseUso, type Recurso, type UsoRecurso } from "@/lib/democracia/recursos";
import type { Ambito } from "@/lib/democracia/votaciones";
import { Area, Aviso, Boton, Campo, Cargando, Casilla, Entrada, Panel, Selector, enlaceSeguro } from "./comun";
import { paraInput } from "./crear-votacion";

const n = (x: number) => new Intl.NumberFormat("es", { maximumFractionDigits: 2 }).format(x);
const fecha = (s: string) => new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(s));
const ROTULO: Record<ClaseUso, string> = { asignacion: "Asignado a", reserva: "Reservado por", voluntariado: "Voluntariado de", entrada: "Entrada anotada por", salida: "Gasto anotado por" };
type Hacer = (p: Promise<Respuesta<unknown>>, bien: string) => Promise<boolean>;

export function RecursosPanel({ ambito, ambitoRef, titulo = "Recursos", abrir, color = "#A3E635", className }: { ambito: Ambito; ambitoRef: string | null; titulo?: string; abrir?: string | null; color?: string; className?: string }) {
    const [lista, setLista] = useState<Recurso[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [miembro, setMiembro] = useState(true);
    const [yo, setYo] = useState<string | null>(null);
    const [busca, setBusca] = useState("");
    const [editando, setEditando] = useState<Recurso | "nuevo" | null>(null);
    const [abierto, setAbierto] = useState<string | null>(abrir ?? null);
    const [ocupado, setOcupado] = useState(false);
    const [ideas, setIdeas] = useState<string | null>(null);
    const [pensando, setPensando] = useState(false);
    const [antiguos, setAntiguos] = useState<Awaited<ReturnType<typeof loadCommonsResources>>["list"]>([]);

    const cargar = useCallback(async () => {
        const r = await recursosDe(ambito, ambitoRef);
        setError(r.error);
        setMiembro(r.error !== null || r.dato !== null);
        if (!r.error) setLista(r.dato ?? []);
    }, [ambito, ambitoRef]);
    useEffect(() => { setLista(null); void cargar(); void createClient().auth.getUser().then(({ data }) => setYo(data.user?.id ?? null)); }, [cargar]);
    useEffect(() => {
        let t: ReturnType<typeof setTimeout> | undefined;
        const baja = onTableChange("os_recursos", ambitoRef ? { filter: `ambito_ref=eq.${ambitoRef}` } : {}, () => { clearTimeout(t); t = setTimeout(() => void cargar(), 400); });
        return () => { clearTimeout(t); baja(); };
    }, [ambitoRef, cargar]);
    // La lista vieja de Política vivía en otro sitio: se ofrece traerla, nunca se borra.
    useEffect(() => { if (ambito === "global") void loadCommonsResources().then((r) => setAntiguos(r.list)).catch(() => undefined); }, [ambito]);

    const avisos = useMemo(() => sugerencias(lista ?? []), [lista]);
    const porTraer = antiguos.filter((a) => a.name?.trim() && !lista?.some((x) => x.nombre.toLowerCase() === a.name.trim().toLowerCase()));
    const visibles = (lista ?? []).filter((x) => `${x.nombre} ${x.detalle ?? ""} ${x.lugar ?? ""}`.toLowerCase().includes(busca.trim().toLowerCase()));
    const nombre = useNombres((lista ?? []).flatMap((x) => [x.creado_por, ...x.usos.map((u) => u.persona), ...x.historial.map((u) => u.persona), ...x.notas.map((u) => u.autor)]));

    const hacer: Hacer = async (p, bien) => {
        setOcupado(true);
        const r = await p;
        if (r.error) toast.error(r.error); else { toast.success(bien); await cargar(); }
        setOcupado(false);
        return !r.error;
    };
    const traer = async () => {
        setOcupado(true);
        let hechos = 0, fallo: string | null = null;
        for (const a of porTraer) {
            const r = await guardarRecurso({ ambito, nombre: a.name.trim().slice(0, 160), clase: CLASES_RECURSO.find((c) => c.nombre === a.type)?.id ?? "otro", detalle: [a.notes, a.assignedLabel && `Lo tenía: ${a.assignedLabel}`].filter(Boolean).join(". ") || undefined, total: 1 } as Partial<Recurso>);
            if (r.error) { fallo = r.error; break; }
            hechos++;
        }
        await cargar();
        setOcupado(false);
        if (fallo) toast.error(`Se trajeron ${hechos} de ${porTraer.length}. ${fallo}`); else toast.success(`${hechos} recursos traídos.`);
    };
    const pedirIdeas = async () => {
        setPensando(true);
        try {
            const datos = (lista ?? []).slice(0, 60).map((x) => ({ nombre: x.nombre, clase: x.clase, total: x.total, libre: x.libre, unidad: x.unidad, minimo: x.minimo, estado: x.estado, reservas: x.usos.filter((u) => u.clase === "reserva").length, faltanVoluntarios: Math.max(0, x.voluntarios - x.usos.filter((u) => u.clase === "voluntariado").length) }));
            const r = await chat({ temperature: 0.4, messages: [{ role: "user", content: `Eres Astraura y ayudas a un grupo a compartir mejor sus recursos. Con estos datos reales, da de 3 a 5 ideas concretas y breves en español, en líneas sueltas, sin markdown y sin inventar cantidades:\n${JSON.stringify(datos)}` }] });
            if (!r.text?.trim()) throw new Error("vacío");
            setIdeas(r.text.trim());
        } catch { toast.error("Astraura no pudo responder. Revisa tu proveedor en Ajustes › IA y modelos."); }
        setPensando(false);
    };

    return (
        <section aria-label={titulo} className={cn("min-w-0 space-y-3", className)} style={{ ["--dem" as string]: color }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold text-white">{titulo}</h2>
                {!error && miembro && lista && <Boton tono="fuerte" icono={Plus} onClick={() => setEditando("nuevo")}>Añadir recurso</Boton>}
            </div>
            {error ? <Aviso tono="error" alReintentar={() => void cargar()}>{error}</Aviso> : !miembro ? <Aviso>Los recursos los ven las personas de este espacio.</Aviso> : !lista ? <Cargando /> : (
                <>
                    {porTraer.length > 0 && <Aviso>Hay {porTraer.length} recursos en la lista anterior. <button type="button" disabled={ocupado} onClick={() => void traer()} className="cursor-pointer font-medium underline underline-offset-2">Traerlos aquí</button></Aviso>}
                    {avisos.length > 0 && (
                        <ul className="space-y-1 rounded-2xl bg-white/[0.05] p-2" aria-label="Sugerencias">
                            {avisos.slice(0, 5).map((s, i) => (
                                <li key={i}><button type="button" onClick={() => setAbierto(s.recursoId)} className="flex w-full cursor-pointer items-start gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm text-white/90 transition-colors duration-200 hover:bg-white/[0.07]">
                                    {s.urgente ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F5B93D]" aria-label="Importante" /> : <HandHeart className="mt-0.5 h-4 w-4 shrink-0 text-[color:var(--dem)]" aria-hidden />}{s.texto}
                                </button></li>
                            ))}
                        </ul>
                    )}
                    {lista.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                            {lista.length > 5 && <div className="relative min-w-0 flex-1 basis-52"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" aria-hidden /><Entrada type="search" aria-label="Buscar recursos" placeholder="Buscar" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" /></div>}
                            <Boton icono={Sparkles} ocupado={pensando} onClick={() => void pedirIdeas()}>Pedir ideas a Astraura</Boton>
                        </div>
                    )}
                    {ideas && <div className="relative rounded-2xl bg-white/[0.06] p-4 pr-12"><p className="text-xs font-medium text-white/65">Ideas de Astraura. Compruébalas antes de decidir.</p><p className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-white/90">{ideas}</p><Boton tono="texto" icono={X} aria-label="Cerrar ideas" className="absolute right-1 top-1" onClick={() => setIdeas(null)} /></div>}
                    {lista.length === 0 ? <p className="rounded-2xl border border-dashed border-white/15 p-4 text-sm text-white/80">Aún no hay recursos. Añade lo que compartís: herramientas, salas, comida, un coche, horas de alguien que sabe.</p>
                        : visibles.length === 0 ? <p className="text-sm text-white/70">Nada coincide con «{busca}».</p>
                        : <ul className="space-y-2">{visibles.map((r) => <li key={r.id}><Ficha r={r} yo={yo} nombre={nombre} abierto={abierto === r.id} alAbrir={() => setAbierto((x) => (x === r.id ? null : r.id))} alEditar={() => setEditando(r)} hacer={hacer} ocupado={ocupado} color={color} /></li>)}</ul>}
                </>
            )}
            {editando && <Editor r={editando === "nuevo" ? null : editando} ambito={ambito} ambitoRef={ambitoRef} alCerrar={() => setEditando(null)} hacer={hacer} ocupado={ocupado} />}
        </section>
    );
}

function Ficha({ r, yo, nombre, abierto, alAbrir, alEditar, hacer, ocupado, color }: { r: Recurso; yo: string | null; nombre: (u: string) => string; abierto: boolean; alAbrir: () => void; alEditar: () => void; hacer: Hacer; ocupado: boolean; color: string }) {
    const [forma, setForma] = useState<"reserva" | "asignacion" | "entrada" | "salida" | null>(null);
    const activos = r.usos.filter((u) => u.estado === "activa");
    const gente = activos.filter((u) => u.clase === "voluntariado");
    const pendientes = r.usos.filter((u) => u.estado === "pendiente").length;
    const pct = r.total > 0 ? Math.min(100, (r.libre / r.total) * 100) : 0;
    const voy = gente.some((u) => u.persona === yo);
    const disponible = r.estado === "disponible";
    return (
        <Panel color={color} className="p-0 sm:p-0">
            <button type="button" aria-expanded={abierto} onClick={alAbrir} className="flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl p-4 text-left transition-colors duration-200 hover:bg-white/[0.04] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[color:var(--dem)]">
                <span className="min-w-0 flex-1 basis-40">
                    <span className="block break-words font-semibold">{r.nombre}</span>
                    <span className="block text-xs text-white/65">{[CLASES_RECURSO.find((c) => c.id === r.clase)?.nombre, r.lugar, r.estado === "mantenimiento" && "En mantenimiento", pendientes > 0 && `${pendientes} por aprobar`].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="w-32 shrink-0">
                    <span className="block text-right text-sm tabular-nums"><strong className={cn("text-lg", r.libre > 0 && disponible ? "text-[color:var(--dem)]" : "text-white/70")}>{n(r.libre)}</strong> de {n(r.total)}</span>
                    <span aria-hidden className="my-1 block h-1.5 overflow-hidden rounded-full bg-white/10"><span className="block h-full origin-left rounded-full bg-[color:var(--dem)] transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${pct / 100})` }} /></span>
                    <span className="block text-right text-xs text-white/65">{r.unidad} libres ahora</span>
                </span>
            </button>
            {abierto && (
                <div className="space-y-4 border-t border-white/10 p-4">
                    {r.detalle && <p className="whitespace-pre-line break-words text-sm leading-relaxed text-white/85">{r.detalle}</p>}
                    {r.lugar && <p className="flex items-center gap-1.5 text-sm text-white/80"><MapPin className="h-4 w-4 shrink-0" aria-hidden />{r.lugar}</p>}
                    <div className="flex flex-wrap gap-1.5">
                        {disponible && <Boton icono={CalendarClock} aria-expanded={forma === "reserva"} onClick={() => setForma((x) => (x === "reserva" ? null : "reserva"))}>Reservar</Boton>}
                        {disponible && r.libre > 0 && <Boton icono={UserCheck} aria-expanded={forma === "asignacion"} onClick={() => setForma((x) => (x === "asignacion" ? null : "asignacion"))}>{r.cuido ? "Asignar" : "Llevármelo"}</Boton>}
                        {disponible && !voy && <Boton icono={HandHeart} disabled={ocupado} onClick={() => void hacer(usarRecurso(r.id, { clase: "voluntariado" }), "Gracias por ofrecerte")}>Ofrecerme{r.voluntarios > 0 ? ` (${gente.length} de ${r.voluntarios})` : ""}</Boton>}
                        {r.cuido && <Boton tono="texto" icono={Plus} onClick={() => setForma((x) => (x === "entrada" ? null : "entrada"))}>Reponer</Boton>}
                        {r.cuido && r.total > 0 && <Boton tono="texto" icono={Trash2} onClick={() => setForma((x) => (x === "salida" ? null : "salida"))}>Anotar gasto</Boton>}
                        {r.cuido && <Boton tono="texto" icono={Pencil} onClick={alEditar}>Editar</Boton>}
                    </div>
                    {forma && <Movimiento key={forma} r={r} clase={forma} ocupado={ocupado} alEnviar={async (p) => { const ok = await hacer(usarRecurso(r.id, p), forma === "entrada" || forma === "salida" ? "Existencias actualizadas" : r.aprobar && !r.cuido ? "Petición enviada a quien lo cuida" : "Hecho"); if (ok) setForma(null); }} />}
                    {r.usos.length > 0 && <ul className="space-y-1.5" aria-label="En uso y reservas">{r.usos.map((u) => <Uso key={u.id} u={u} r={r} yo={yo} nombre={nombre} hacer={hacer} ocupado={ocupado} />)}</ul>}
                    <Notas r={r} nombre={nombre} hacer={hacer} ocupado={ocupado} />
                    {r.historial.length > 0 && <details className="text-sm text-white/75"><summary className="cursor-pointer py-1">Historial</summary><ul className="mt-1 space-y-1">{r.historial.map((u) => <li key={u.id} className="break-words text-xs">{fecha(u.creado)}: {ROTULO[u.clase].toLowerCase()} {nombre(u.persona)}, {n(u.cantidad)} {r.unidad}{u.estado === "rechazada" ? " (rechazada)" : u.estado === "cancelada" ? " (cancelada)" : ""}{u.nota ? `. ${u.nota}` : ""}</li>)}</ul></details>}
                </div>
            )}
        </Panel>
    );
}

function Uso({ u, r, yo, nombre, hacer, ocupado }: { u: UsoRecurso; r: Recurso; yo: string | null; nombre: (u: string) => string; hacer: Hacer; ocupado: boolean }) {
    const pendiente = u.estado === "pendiente";
    return (
        <li className="flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.05] px-3 py-2 text-sm">
            <span className="min-w-0 flex-1 basis-48">
                <span className="block break-words">{pendiente ? "Lo pide" : ROTULO[u.clase]} <strong className="font-medium">{u.persona === yo ? "ti" : nombre(u.persona)}</strong>{u.clase !== "voluntariado" && `: ${n(u.cantidad)} ${r.unidad}`}</span>
                <span className="block text-xs text-white/65">{u.hasta ? `${fecha(u.desde)} a ${fecha(u.hasta)}` : `Desde ${fecha(u.desde)}`}{u.nota ? `. ${u.nota}` : ""}</span>
            </span>
            {pendiente && r.cuido && <><Boton tono="fuerte" icono={Check} disabled={ocupado} onClick={() => void hacer(resolverUso(u.id, "activa"), "Aprobada")}>Aprobar</Boton><Boton disabled={ocupado} onClick={() => void hacer(resolverUso(u.id, "rechazada"), "Rechazada")}>Rechazar</Boton></>}
            {!pendiente && (r.cuido || u.persona === yo) && <Boton tono="texto" disabled={ocupado} onClick={() => void hacer(resolverUso(u.id, u.clase === "reserva" && new Date(u.desde).getTime() > Date.now() ? "cancelada" : "terminada"), "Actualizado")}>{u.clase === "voluntariado" ? "Dejarlo" : u.clase === "reserva" && new Date(u.desde).getTime() > Date.now() ? "Cancelar" : "Devuelto"}</Boton>}
            {pendiente && !r.cuido && u.persona === yo && <Boton tono="texto" disabled={ocupado} onClick={() => void hacer(resolverUso(u.id, "cancelada"), "Petición retirada")}>Retirar</Boton>}
        </li>
    );
}

function Movimiento({ r, clase, ocupado, alEnviar }: { r: Recurso; clase: "reserva" | "asignacion" | "entrada" | "salida"; ocupado: boolean; alEnviar: (p: { clase: ClaseUso; cantidad: number; desde?: string; hasta?: string; nota?: string; persona?: string }) => Promise<void> }) {
    const [cantidad, setCantidad] = useState("1");
    const [desde, setDesde] = useState(() => paraInput(new Date(Date.now() + 3_600_000)));
    const [hasta, setHasta] = useState(() => (clase === "reserva" ? paraInput(new Date(Date.now() + 3 * 3_600_000)) : ""));
    const [nota, setNota] = useState("");
    const [persona, setPersona] = useState<{ id: string; nombre: string } | null>(null);
    const [q, setQ] = useState("");
    const [gente, setGente] = useState<{ id: string; nombre: string }[]>([]);
    useEffect(() => {
        const t = q.trim().replace(/[%_,()\\"]/g, "");
        if (t.length < 2) { setGente([]); return; }
        let vivo = true;
        const espera = setTimeout(() => void createClient().from("profiles").select("user_id, display_name, handle").or(`display_name.ilike.%${t}%,handle.ilike.%${t}%`).limit(6).abortSignal(senalEsencial()).then(({ data }) => {
            if (vivo) setGente([...new Map((data ?? []).map((p) => [p.user_id as string, { id: p.user_id as string, nombre: (p.display_name || p.handle || "Sin nombre") as string }])).values()]);
        }), 300);
        return () => { vivo = false; clearTimeout(espera); };
    }, [q]);
    const conFechas = clase === "reserva" || clase === "asignacion";
    const num = Number(cantidad);
    const mal = !(num > 0) ? "Pon una cantidad." : clase === "reserva" && (!desde || !hasta || hasta <= desde) ? "El final tiene que ir después del principio." : null;
    return (
        <form className="space-y-3 rounded-xl bg-white/[0.04] p-3" onSubmit={(e) => { e.preventDefault(); if (!mal) void alEnviar({ clase, cantidad: num, ...(clase === "reserva" ? { desde: new Date(desde).toISOString() } : {}), ...(conFechas && hasta ? { hasta: new Date(hasta).toISOString() } : {}), nota: nota.trim() || undefined, persona: persona?.id }); }}>
            <div className={cn("grid gap-3", conFechas && "sm:grid-cols-3")}>
                <Campo rotulo={`Cuánto (${r.unidad})`}><Entrada type="number" min="0.01" step="any" inputMode="decimal" value={cantidad} onChange={(e) => setCantidad(e.target.value)} /></Campo>
                {clase === "reserva" && <Campo rotulo="Desde"><Entrada type="datetime-local" value={desde} onChange={(e) => setDesde(e.target.value)} /></Campo>}
                {conFechas && <Campo rotulo={clase === "reserva" ? "Hasta" : "Vuelve (opcional)"}><Entrada type="datetime-local" value={hasta} onChange={(e) => setHasta(e.target.value)} /></Campo>}
            </div>
            {conFechas && r.cuido && (persona ? <p className="flex items-center gap-2 text-sm">Para {persona.nombre}<Boton tono="texto" icono={X} aria-label="Cambiar persona" onClick={() => setPersona(null)} /></p> : (
                <div><Campo rotulo="Para quién" ayuda="Si lo dejas vacío, es para ti."><Entrada value={q} placeholder="Busca por nombre" onChange={(e) => setQ(e.target.value)} /></Campo>
                    {gente.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{gente.map((g) => <Boton key={g.id} onClick={() => { setPersona(g); setQ(""); }}>{g.nombre}</Boton>)}</div>}</div>
            ))}
            <Campo rotulo="Nota (opcional)"><Entrada value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} /></Campo>
            <div className="flex flex-wrap items-center gap-3"><Boton type="submit" tono="fuerte" ocupado={ocupado} disabled={!!mal}>{clase === "reserva" ? "Reservar" : clase === "asignacion" ? (r.cuido ? "Asignar" : "Llevármelo") : clase === "entrada" ? "Añadir existencias" : "Anotar gasto"}</Boton>{mal && <span className="text-xs text-white/70">{mal}</span>}</div>
        </form>
    );
}

function Notas({ r, nombre, hacer, ocupado }: { r: Recurso; nombre: (u: string) => string; hacer: Hacer; ocupado: boolean }) {
    const [texto, setTexto] = useState("");
    const [adjuntos, setAdjuntos] = useState<AdjuntoNota[]>([]);
    const [enlace, setEnlace] = useState<string | null>(null);
    const sumar = (a: AdjuntoNota) => (enlaceSeguro(a.url) ? setAdjuntos((s) => [...s, a].slice(0, 12)) : toast.error(`«${a.titulo}» no tiene una dirección que se pueda compartir. Súbelo a tu Biblioteca primero.`));
    return (
        <div className="space-y-2">
            <h4 className="text-sm font-semibold">Notas</h4>
            {r.notas.map((x) => (
                <div key={x.id} className="rounded-xl bg-white/[0.04] px-3 py-2 text-sm">
                    <p className="text-xs text-white/65">{nombre(x.autor)}, {fecha(x.creado)}</p>
                    {x.texto && <p className="mt-0.5 whitespace-pre-line break-words text-white/90">{x.texto}</p>}
                    {x.adjuntos.length > 0 && <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">{x.adjuntos.map((a, i) => { const h = enlaceSeguro(a.url); return h && <li key={i} className="min-w-0"><a href={h} target={h.startsWith("/") ? undefined : "_blank"} rel="noopener noreferrer" className="inline-flex max-w-full cursor-pointer items-center gap-1.5 break-all text-white/85 underline underline-offset-2 hover:text-white">{a.tipo === "archivo" ? <Download className="h-3.5 w-3.5 shrink-0" aria-hidden /> : <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden />}{a.titulo}</a></li>; })}</ul>}
                </div>
            ))}
            {adjuntos.length > 0 && <ul className="flex flex-wrap gap-1.5">{adjuntos.map((a, i) => <li key={i} className="flex min-w-0 items-center gap-1 rounded-lg bg-white/[0.08] pl-2.5 text-xs"><span className="max-w-48 truncate" title={a.titulo}>{a.titulo}</span><Boton tono="texto" icono={X} className="min-h-8" aria-label={`Quitar ${a.titulo}`} onClick={() => setAdjuntos((s) => s.filter((_, j) => j !== i))} /></li>)}</ul>}
            {enlace !== null && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const u = enlace.trim(); if (!enlaceSeguro(u)) { toast.error("El enlace empieza por https:// o es una página de StarSeed, como /eventos."); return; } sumar({ tipo: "enlace", titulo: u.replace(/^https:\/\//, "").slice(0, 80), url: u }); setEnlace(null); }}><Entrada autoFocus aria-label="Enlace o referencia" placeholder="https:// o una página de StarSeed" value={enlace} onChange={(e) => setEnlace(e.target.value)} /><Boton type="submit">Añadir</Boton></form>}
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void hacer(anotarRecurso(r.id, texto.trim(), adjuntos), "Nota añadida").then((ok) => { if (ok) { setTexto(""); setAdjuntos([]); } }); }}>
                <Area aria-label="Escribe una nota" placeholder="Escribe una nota" rows={1} maxLength={4000} value={texto} onChange={(e) => setTexto(e.target.value)} className="min-h-11 flex-1 basis-56" />
                <AttachFilePickerButton folder="recursos" title="Adjuntar a la nota" onPick={(xs) => xs.forEach((a) => sumar({ tipo: a.kind === "ref" ? "enlace" : "archivo", titulo: (a.name || "Adjunto").slice(0, 120), url: a.route || a.url || "" }))} className="grid h-11 w-11 place-items-center rounded-xl bg-white/[0.07] hover:bg-white/[0.13]"><Paperclip className="h-4 w-4" aria-hidden /><span className="sr-only">Adjuntar archivo</span></AttachFilePickerButton>
                <Boton icono={Link2} className="min-h-11" aria-label="Añadir enlace" onClick={() => setEnlace((x) => (x === null ? "" : null))} />
                <Boton type="submit" tono="fuerte" icono={Send} className="min-h-11" ocupado={ocupado} disabled={!texto.trim() && !adjuntos.length}>Anotar</Boton>
            </form>
        </div>
    );
}

function Editor({ r, ambito, ambitoRef, alCerrar, hacer, ocupado }: { r: Recurso | null; ambito: Ambito; ambitoRef: string | null; alCerrar: () => void; hacer: Hacer; ocupado: boolean }) {
    const [f, setF] = useState({ nombre: r?.nombre ?? "", clase: r?.clase ?? "herramienta", detalle: r?.detalle ?? "", unidad: r?.unidad ?? "unidades", total: String(r?.total ?? 1), minimo: String(r?.minimo ?? 0), lugar: r?.lugar ?? "", aprobar: r?.aprobar ?? false, voluntarios: String(r?.voluntarios ?? 0), estado: r?.estado ?? "disponible" });
    const pon = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));
    const confirmar = useConfirm();
    const guardar = () => hacer(guardarRecurso({ ...(r ? { id: r.id } : { ambito, ambito_ref: ambitoRef }), ...f, estado: f.estado as Recurso["estado"], total: Number(f.total) || 0, minimo: Number(f.minimo) || 0, voluntarios: Math.max(0, Math.round(Number(f.voluntarios) || 0)) }), r ? "Recurso actualizado" : "Recurso añadido").then((ok) => ok && alCerrar());
    const retirar = async () => {
        if (r && await confirmar({ title: `¿Retirar «${r.nombre}»?`, description: "Deja de verse en la lista. Su historial se conserva.", confirmText: "Retirar", destructive: true }) && await hacer(guardarRecurso({ id: r.id, estado: "retirado" }), "Recurso retirado")) alCerrar();
    };
    return (
        <Dialog open onOpenChange={(o) => !o && alCerrar()}>
            <DialogContent className="max-w-lg">
                <DialogHeader><DialogTitle>{r ? "Editar recurso" : "Añadir recurso"}</DialogTitle><DialogDescription>Algo que compartís: puede ser una cosa, un lugar o el tiempo de alguien.</DialogDescription></DialogHeader>
                <form className="-mx-1 mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto px-1 pb-1" onSubmit={(e) => { e.preventDefault(); if (f.nombre.trim()) void guardar(); }}>
                    <Campo rotulo="Nombre"><Entrada autoFocus value={f.nombre} maxLength={160} onChange={pon("nombre")} /></Campo>
                    <div className="grid grid-cols-2 gap-3">
                        <Campo rotulo="Tipo"><Selector value={f.clase} onChange={pon("clase")}>{CLASES_RECURSO.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</Selector></Campo>
                        <Campo rotulo="Se cuenta en"><Entrada value={f.unidad} maxLength={40} placeholder="unidades, kg, horas" onChange={pon("unidad")} /></Campo>
                        <Campo rotulo="Cuánto hay"><Entrada type="number" min={0} step="any" value={f.total} onChange={pon("total")} /></Campo>
                        <Campo rotulo="Avisar si baja de"><Entrada type="number" min={0} step="any" value={f.minimo} onChange={pon("minimo")} /></Campo>
                        <Campo rotulo="Dónde está"><Entrada value={f.lugar} maxLength={300} onChange={pon("lugar")} /></Campo>
                        <Campo rotulo="Voluntariado que busca"><Entrada type="number" min={0} value={f.voluntarios} onChange={pon("voluntarios")} /></Campo>
                    </div>
                    <Campo rotulo="Descripción (opcional)"><Area value={f.detalle} maxLength={4000} onChange={pon("detalle")} /></Campo>
                    <Casilla rotulo="Apruebo cada petición" ayuda="Si no, quien lo pide lo tiene al momento mientras quede." marcada={f.aprobar} alCambiar={(v) => setF((s) => ({ ...s, aprobar: v }))} />
                    {r && <Casilla rotulo="En mantenimiento" ayuda="Nadie puede pedirlo mientras tanto." marcada={f.estado === "mantenimiento"} alCambiar={(v) => setF((s) => ({ ...s, estado: v ? "mantenimiento" : "disponible" }))} />}
                    <div className="flex flex-wrap justify-between gap-2">{r ? <Boton tono="peligro" icono={Trash2} disabled={ocupado} onClick={() => void retirar()}>Retirar</Boton> : <span />}<Boton type="submit" tono="fuerte" ocupado={ocupado} disabled={!f.nombre.trim()}>{r ? "Guardar" : "Añadir"}</Boton></div>
                </form>
            </DialogContent>
        </Dialog>
    );
}
