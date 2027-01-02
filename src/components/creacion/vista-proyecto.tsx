"use client";

/**
 * Un proyecto abierto (/crear?area=proyectos&proyecto=<id>): áreas con documentos reales, vínculos, personas, hitos
 * (van al calendario) y diseño. Cada cambio se guarda al momento y la base comprueba el permiso.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
    Archive, ArrowLeft, Box, Calendar, Check, Copy, FileText, FolderKanban, LayoutDashboard, Link2, Loader2,
    Palette, Plus, Table as TablaIcono, Trash2, UserPlus, X,
} from "lucide-react";
import {
    actualizarProyecto, archivarProyecto, obtenerAccesible, puedeAdministrar, puedeEscribir, quitarParticipante,
    type AreaTrabajoProyecto, type Proyecto, type RolParticipante,
} from "@/lib/creacion/proyectos-almacen";
import { urlVinculo } from "@/lib/creacion/proyectos-puro";
import { abrirAreasA, cerrarAreasA, crearArea, rutaArea, TIPOS_AREA, type TipoArea } from "@/lib/creacion/proyectos-areas";
import { disenoPorId, listarDisenos } from "@/lib/creacion/disenos-almacen";
import { aplicarDisenoComoTema, hslAHex, normalizarVars } from "@/lib/creacion/disenos-tema";
import { uidActual } from "@/lib/consumo/usuario";
import { fetchProfilesByIds, type OsProfile } from "@/lib/social/os-profiles";
import { colorDeUsuario } from "@/lib/vivo/tabla/presencia";
import { resolverSeleccion, SELECCION_VACIA, SelectorPersonas } from "@/components/messages/vivo/selector-personas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { PresenciaProyecto } from "./presencia-proyecto";

export const ETIQUETA_VISIBILIDAD: Record<Proyecto["visibilidad"], string> = { privada: "Privado", compartida: "Compartido", publica: "Público" };
const ETIQUETA_ROL: Record<RolParticipante, string> = { owner: "Dueño", admin: "Administra", editor: "Edita", viewer: "Solo ve" };
const ICONO_AREA: Record<AreaTrabajoProyecto["tipo"], typeof Box> = {
    pizarra: LayoutDashboard, documento: FileText, tabla: TablaIcono, escena: Box, otro: FolderKanban,
};
const TARJETA = "rounded-2xl border border-white/10 bg-white/[0.03] p-4";
const SIN_DISENO = "ninguno";

/** «2027-01-15» es un día, no una hora: se pinta sin pasar por la zona horaria. */
function fechaLarga(fecha: string): string {
    const [a, m, d] = fecha.slice(0, 10).split("-").map(Number);
    const f = new Date(a, (m || 1) - 1, d || 1);
    return Number.isNaN(f.getTime()) ? fecha : f.toLocaleDateString("es", { day: "numeric", month: "long", year: "numeric" });
}

function Vacio({ children }: { children: React.ReactNode }) {
    return <p className="rounded-2xl border border-dashed border-white/10 px-4 py-8 text-center text-sm text-white/50">{children}</p>;
}

export function VistaProyecto({ proyectoId, alVolver }: { proyectoId: string; alVolver?: () => void }) {
    const [p, setP] = useState<Proyecto | null>(null);
    const [yo, setYo] = useState<string | null>(null);
    const [perfiles, setPerfiles] = useState<Record<string, OsProfile>>({});
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const [pestana, setPestana] = useState("areas");
    const [archivo, setArchivo] = useState<string | null>(null);
    const [tipoArea, setTipoArea] = useState<TipoArea>("pizarra");
    const [nombreArea, setNombreArea] = useState("");
    const [vinculo, setVinculo] = useState({ titulo: "", url: "" });
    const [hito, setHito] = useState({ titulo: "", fecha: "" });
    const [seleccion, setSeleccion] = useState(SELECCION_VACIA);
    const [rol, setRol] = useState<"editor" | "viewer" | "admin">("editor");
    const { toast } = useToast();

    const cargar = useCallback(async () => {
        try {
            const [uid, proyecto] = await Promise.all([uidActual(), obtenerAccesible(proyectoId)]);
            setYo(uid);
            setP(proyecto);
            setError(proyecto ? null : "Este proyecto no existe o no tienes permiso para verlo.");
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setCargando(false);
        }
    }, [proyectoId]);

    useEffect(() => { setCargando(true); void cargar(); }, [cargar]);
    // Lo que cambien las demás personas se ve al volver a la ventana.
    useEffect(() => {
        const alMirar = () => void cargar();
        window.addEventListener("focus", alMirar);
        return () => window.removeEventListener("focus", alMirar);
    }, [cargar]);

    const personas = useMemo(
        () => (p ? [...new Set([p.ownerRef.id, ...(p.participantes ?? []).map((x) => x.userId), ...(yo ? [yo] : [])])] : []),
        [p, yo],
    );
    const clavePersonas = personas.join(",");
    useEffect(() => {
        if (!clavePersonas) return;
        let vivo = true;
        void fetchProfilesByIds(clavePersonas.split(","), { esencial: true }).then((r) => { if (vivo) setPerfiles(r); }).catch(() => {});
        return () => { vivo = false; };
    }, [clavePersonas]);

    /** Guarda y repinta; si falla, lo dice y no cambia nada en pantalla. */
    const hacer = useCallback(async (accion: () => Promise<Proyecto | null>): Promise<boolean> => {
        setOcupado(true);
        try {
            const nuevo = await accion();
            if (!nuevo) throw new Error("No se pudo guardar el cambio.");
            setP(nuevo);
            return true;
        } catch (e) {
            toast({ title: "No se guardó", description: (e as Error).message, variant: "destructive" });
            return false;
        } finally {
            setOcupado(false);
        }
    }, [toast]);

    if (cargando) return <p className="flex min-h-[200px] items-center justify-center gap-2 text-white/60"><Loader2 className="h-4 w-4 animate-spin" /> Cargando proyecto…</p>;
    if (error || !p) {
        return (
            <div className="space-y-4 py-12 text-center">
                <FolderKanban className="mx-auto h-12 w-12 text-white/30" />
                <p className="text-rose-300">{error}</p>
                {alVolver && <Button variant="outline" onClick={alVolver}>Volver a los proyectos</Button>}
            </div>
        );
    }

    const edita = yo !== null && puedeEscribir(p, yo) && !p.archivado;
    const administra = yo !== null && puedeAdministrar(p, yo) && !p.archivado;
    const nombreDe = (id: string) => perfiles[id]?.displayName ?? "Usuario";
    const cambiar = (c: Partial<Proyecto>) => hacer(() => actualizarProyecto(p.id, c, p.ownerRef));
    const url = `/crear?area=proyectos&proyecto=${encodeURIComponent(p.id)}`;

    const copiarEnlace = async () => {
        try {
            await navigator.clipboard.writeText(new URL(url, window.location.origin).href);
            toast({ title: "Enlace copiado", description: p.visibilidad === "publica" ? "Cualquiera puede abrirlo." : "Solo lo abre quien participa." });
        } catch {
            toast({ title: "No se pudo copiar el enlace", variant: "destructive" });
        }
    };
    const anadirArea = async () => {
        const nombre = nombreArea.trim();
        if (!nombre) return;
        const ok = await hacer(async () => {
            const area = await crearArea(p, tipoArea, nombre, yo);
            return actualizarProyecto(p.id, { areasTrabajo: [...(p.areasTrabajo ?? []), area] }, p.ownerRef);
        });
        if (ok) setNombreArea("");
    };
    const anadirVinculo = async () => {
        const destino = urlVinculo(vinculo.url);
        if (!destino) { toast({ title: "Dirección no válida", description: "Usa una ruta del OS (/biblioteca) o una web que empiece por https://.", variant: "destructive" }); return; }
        const nuevo = { id: crypto.randomUUID(), titulo: vinculo.titulo.trim() || destino, url: destino };
        if (await cambiar({ vinculos: [...(p.vinculos ?? []), nuevo] })) setVinculo({ titulo: "", url: "" });
    };
    const anadirHito = async () => {
        if (!hito.titulo.trim() || !hito.fecha) return;
        const nuevo = { id: crypto.randomUUID(), titulo: hito.titulo.trim(), fecha: hito.fecha, completado: false };
        if (await cambiar({ hitos: [...(p.hitos ?? []), nuevo] })) setHito({ titulo: "", fecha: "" });
    };
    const invitar = async () => {
        const ids = await resolverSeleccion(seleccion, personas);
        if (!ids.length) { toast({ title: "No hay nadie nuevo que invitar" }); return; }
        const agregadoEn = new Date().toISOString();
        const ok = await cambiar({
            participantes: [...(p.participantes ?? []), ...ids.map((userId) => ({ userId, rol, agregadoEn }))],
            ...(p.visibilidad === "privada" ? { visibilidad: "compartida" as const } : {}),
        });
        if (!ok) return;
        setSeleccion(SELECCION_VACIA);
        await abrirAreasA(p, ids, rol === "viewer" ? "viewer" : "editor");
    };
    const quitar = async (id: string) => {
        if (await hacer(() => quitarParticipante(p.id, id, p.ownerRef))) await cerrarAreasA(p, id);
    };
    const elegirDiseno = (id: string) => {
        const d = id === SIN_DISENO ? undefined : disenoPorId(id);
        void cambiar({ disenoVinculado: d?.id ?? null, disenoDatos: d ? { nombre: d.nombre, vars: normalizarVars(d.tokens.vars) } : null });
    };
    const disenos = listarDisenos();

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                    {alVolver && <button type="button" onClick={alVolver} className="flex cursor-pointer items-center gap-1 text-xs text-white/60 hover:text-white"><ArrowLeft className="h-3.5 w-3.5" /> Proyectos</button>}
                    <h2 className="break-words text-2xl font-bold">{p.nombre}</h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-white/60">
                        <Badge variant="outline">{ETIQUETA_VISIBILIDAD[p.visibilidad]}</Badge>
                        {p.archivado && <Badge variant="secondary">Archivado</Badge>}
                        <span>De {p.ownerRef.id === yo ? "ti" : nombreDe(p.ownerRef.id)}</span>
                        <span>Actualizado el {new Date(p.actualizadoEn).toLocaleDateString("es")}</span>
                    </div>
                    {p.descripcion && <p className="max-w-2xl text-sm text-white/70">{p.descripcion}</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={() => void copiarEnlace()}><Copy className="mr-1 h-4 w-4" /> Copiar enlace</Button>
                    {administra && (
                        <Button variant="outline" size="sm" disabled={ocupado} onClick={() => { if (confirm("¿Archivar este proyecto? Dejará de salir en la lista.")) void hacer(() => archivarProyecto(p.id, p.ownerRef)); }}>
                            <Archive className="mr-1 h-4 w-4" /> Archivar
                        </Button>
                    )}
                </div>
            </div>

            {yo && (
                <PresenciaProyecto
                    espacioId={`proyecto-${p.id}`} area={pestana} archivo={archivo}
                    yo={{ uid: yo, nombre: nombreDe(yo), color: colorDeUsuario(yo) }} key={perfiles[yo]?.displayName ?? "sin-nombre"}
                />
            )}

            <Tabs value={pestana} onValueChange={(v) => { setPestana(v); setArchivo(null); }}>
                <TabsList className="flex h-auto w-full flex-wrap justify-start">
                    <TabsTrigger value="areas">Áreas</TabsTrigger>
                    <TabsTrigger value="vinculos">Vínculos</TabsTrigger>
                    <TabsTrigger value="personas">Personas</TabsTrigger>
                    <TabsTrigger value="hitos">Hitos</TabsTrigger>
                    <TabsTrigger value="diseno">Diseño</TabsTrigger>
                </TabsList>

                <TabsContent value="areas" className="space-y-4">
                    {edita && (
                        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void anadirArea(); }}>
                            <Select value={tipoArea} onValueChange={(v) => setTipoArea(v as TipoArea)}>
                                <SelectTrigger className="w-40" aria-label="Tipo de área"><SelectValue /></SelectTrigger>
                                <SelectContent>{TIPOS_AREA.map((t) => <SelectItem key={t.tipo} value={t.tipo}>{t.nombre}</SelectItem>)}</SelectContent>
                            </Select>
                            <Input className="w-56" value={nombreArea} onChange={(e) => setNombreArea(e.target.value)} placeholder="Nombre del área" aria-label="Nombre del área" maxLength={80} />
                            <Button type="submit" disabled={ocupado || !nombreArea.trim()}>{ocupado ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Plus className="mr-1 h-4 w-4" />} Crear área</Button>
                        </form>
                    )}
                    {!p.areasTrabajo?.length ? <Vacio>Aún no hay áreas. Cada área es una pizarra, un documento, una tabla o una escena compartida con el proyecto.</Vacio> : (
                        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {p.areasTrabajo.map((a) => {
                                const Icono = ICONO_AREA[a.tipo] ?? FolderKanban;
                                const ruta = rutaArea(a);
                                return (
                                    <li key={a.id} className={cn(TARJETA, "flex items-center gap-3")}>
                                        <Icono className="h-5 w-5 shrink-0 text-emerald-300" />
                                        <span className="min-w-0 flex-1 truncate font-medium">{a.nombre}</span>
                                        {ruta
                                            ? <Button asChild size="sm" variant="outline"><Link href={ruta} onClick={() => setArchivo(a.nombre)}>Abrir</Link></Button>
                                            : <span className="text-xs text-white/40">Sin documento</span>}
                                        {edita && <Button size="icon" variant="ghost" disabled={ocupado} aria-label={`Quitar «${a.nombre}» del proyecto`} onClick={() => { if (confirm(`¿Quitar «${a.nombre}» del proyecto? El documento no se borra.`)) void cambiar({ areasTrabajo: p.areasTrabajo?.filter((x) => x.id !== a.id) }); }}><X className="h-4 w-4" /></Button>}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </TabsContent>

                <TabsContent value="vinculos" className="space-y-4">
                    {edita && (
                        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void anadirVinculo(); }}>
                            <Input className="w-48" value={vinculo.titulo} onChange={(e) => setVinculo((v) => ({ ...v, titulo: e.target.value }))} placeholder="Título" aria-label="Título del vínculo" maxLength={120} />
                            <Input className="w-72 max-w-full" value={vinculo.url} onChange={(e) => setVinculo((v) => ({ ...v, url: e.target.value }))} placeholder="/ruta del OS o https://…" aria-label="Dirección del vínculo" />
                            <Button type="submit" disabled={ocupado || !vinculo.url.trim()}><Plus className="mr-1 h-4 w-4" /> Añadir</Button>
                        </form>
                    )}
                    {!p.vinculos?.length ? <Vacio>Enlaza páginas, mensajes, apps, archivos o webs relacionadas con el proyecto.</Vacio> : (
                        <ul className="space-y-2">
                            {p.vinculos.map((v) => {
                                const destino = urlVinculo(v.url);
                                const fuera = destino?.startsWith("https:");
                                return (
                                    <li key={v.id} className={cn(TARJETA, "flex items-center gap-3 py-3")}>
                                        <Link2 className="h-4 w-4 shrink-0 text-emerald-300" />
                                        {destino
                                            ? <Link href={destino} target={fuera ? "_blank" : undefined} rel={fuera ? "noopener noreferrer" : undefined} className="min-w-0 flex-1 truncate underline-offset-2 hover:underline">{v.titulo}</Link>
                                            : <span className="min-w-0 flex-1 truncate">{v.titulo}</span>}
                                        {edita && <Button size="icon" variant="ghost" disabled={ocupado} aria-label={`Quitar ${v.titulo}`} onClick={() => void cambiar({ vinculos: p.vinculos?.filter((x) => x.id !== v.id) })}><Trash2 className="h-4 w-4" /></Button>}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </TabsContent>

                <TabsContent value="personas" className="space-y-4">
                    <ul className="space-y-2">
                        <li className={cn(TARJETA, "flex items-center justify-between py-3")}><span>{nombreDe(p.ownerRef.id)}</span><Badge variant="outline">{ETIQUETA_ROL.owner}</Badge></li>
                        {(p.participantes ?? []).filter((x) => x.userId !== p.ownerRef.id).map((x) => (
                            <li key={x.userId} className={cn(TARJETA, "flex items-center gap-3 py-3")}>
                                <span className="min-w-0 flex-1 truncate">{nombreDe(x.userId)}</span>
                                <Badge variant="outline">{ETIQUETA_ROL[x.rol]}</Badge>
                                {administra && <Button size="icon" variant="ghost" disabled={ocupado} aria-label={`Quitar a ${nombreDe(x.userId)}`} onClick={() => { if (confirm(`¿Quitar a ${nombreDe(x.userId)} del proyecto?`)) void quitar(x.userId); }}><Trash2 className="h-4 w-4" /></Button>}
                            </li>
                        ))}
                    </ul>
                    {administra && (
                        <div className={cn(TARJETA, "space-y-3")}>
                            <p className="flex items-center gap-2 text-sm font-medium"><UserPlus className="h-4 w-4 text-emerald-300" /> Invitar</p>
                            <SelectorPersonas seleccion={seleccion} onCambiar={setSeleccion} excluir={personas} />
                            <div className="flex flex-wrap gap-2">
                                <Select value={rol} onValueChange={(v) => setRol(v as typeof rol)}>
                                    <SelectTrigger className="w-40" aria-label="Permiso"><SelectValue /></SelectTrigger>
                                    <SelectContent>{(["viewer", "editor", "admin"] as const).map((r) => <SelectItem key={r} value={r}>{ETIQUETA_ROL[r]}</SelectItem>)}</SelectContent>
                                </Select>
                                <Button disabled={ocupado} onClick={() => void invitar()}>Invitar al proyecto</Button>
                            </div>
                        </div>
                    )}
                </TabsContent>

                <TabsContent value="hitos" className="space-y-4">
                    {edita && (
                        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void anadirHito(); }}>
                            <Input className="w-64" value={hito.titulo} onChange={(e) => setHito((h) => ({ ...h, titulo: e.target.value }))} placeholder="Qué hay que lograr" aria-label="Título del hito" maxLength={120} />
                            <Input type="date" className="w-44" value={hito.fecha} onChange={(e) => setHito((h) => ({ ...h, fecha: e.target.value }))} aria-label="Fecha del hito" />
                            <Button type="submit" disabled={ocupado || !hito.titulo.trim() || !hito.fecha}><Plus className="mr-1 h-4 w-4" /> Añadir hito</Button>
                        </form>
                    )}
                    {!p.hitos?.length ? <Vacio>Los hitos que añadas aparecen también en tu calendario, con aviso un día y una hora antes.</Vacio> : (
                        <ul className="space-y-2">
                            {[...p.hitos].sort((a, b) => a.fecha.localeCompare(b.fecha)).map((h) => (
                                <li key={h.id} className={cn(TARJETA, "flex items-center gap-3 py-3")}>
                                    <Button size="icon" variant="outline" disabled={!edita || ocupado} aria-pressed={h.completado} aria-label={h.completado ? `Marcar «${h.titulo}» como pendiente` : `Completar «${h.titulo}»`} onClick={() => void cambiar({ hitos: p.hitos?.map((x) => (x.id === h.id ? { ...x, completado: !x.completado } : x)) })}>
                                        {h.completado ? <Check className="h-4 w-4 text-emerald-300" /> : <Calendar className="h-4 w-4 text-white/50" />}
                                    </Button>
                                    <span className="min-w-0 flex-1">
                                        <span className={cn("block truncate font-medium", h.completado && "text-white/50 line-through")}>{h.titulo}</span>
                                        <span className="text-xs text-white/50">{fechaLarga(h.fecha)}</span>
                                    </span>
                                    {edita && <Button size="icon" variant="ghost" disabled={ocupado} aria-label={`Quitar el hito ${h.titulo}`} onClick={() => void cambiar({ hitos: p.hitos?.filter((x) => x.id !== h.id) })}><Trash2 className="h-4 w-4" /></Button>}
                                </li>
                            ))}
                        </ul>
                    )}
                </TabsContent>

                <TabsContent value="diseno" className="space-y-4">
                    {edita && (disenos.length ? (
                        <Select value={disenos.some((d) => d.id === p.disenoVinculado) ? p.disenoVinculado! : SIN_DISENO} onValueChange={elegirDiseno} disabled={ocupado}>
                            <SelectTrigger className="w-64" aria-label="Diseño del proyecto"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={SIN_DISENO}>Sin diseño</SelectItem>
                                {disenos.map((d) => <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    ) : <p className="text-sm text-white/60">No tienes diseños. <Link href="/crear?area=disenos" className="underline">Crea uno</Link> y vuelve para vincularlo.</p>)}
                    {p.disenoDatos ? (
                        <div className={cn(TARJETA, "flex flex-wrap items-center gap-3")}>
                            <Palette className="h-5 w-5 text-emerald-300" />
                            <span className="font-medium">{p.disenoDatos.nombre}</span>
                            <span className="flex gap-1" aria-hidden>
                                {Object.values(p.disenoDatos.vars).map(hslAHex).filter((c): c is string => !!c).slice(0, 6).map((c, i) => <span key={`${c}-${i}`} className="h-5 w-5 rounded-full border border-white/20" style={{ background: c }} />)}
                            </span>
                            <Button size="sm" variant="outline" className="ml-auto" onClick={() => {
                                const ok = aplicarDisenoComoTema({ id: p.disenoVinculado ?? p.id, nombre: p.disenoDatos!.nombre, descripcion: `Del proyecto ${p.nombre}`, tokens: { vars: p.disenoDatos!.vars } });
                                toast(ok ? { title: "Tema aplicado a tu StarSeed OS", description: "Lo cambias o quitas en Cuenta › Personalización." } : { title: "No se pudo aplicar el diseño", variant: "destructive" });
                            }}>Usarlo como tema de mi OS</Button>
                        </div>
                    ) : <Vacio>Este proyecto no tiene un diseño vinculado.</Vacio>}
                </TabsContent>
            </Tabs>
        </div>
    );
}
