"use client";

// src/components/creacion/pestana-proyectos.tsx
// Pestaña de proyectos: lista con filtros (míos, compartidos conmigo, públicos, por área, por dueño).
// Asistente de creación: tipo → dueño → visibilidad → participantes → vínculos → diseño → presentación.

import { useCallback, useEffect, useState } from "react";
import { type Proyecto } from "@/lib/creacion/proyectos-almacen";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/use-toast";
import { Plus, Filter, X, ChevronRight, Users, Globe, Lock, FolderKanban, LayoutDashboard, Send, Sparkles, Eye } from "lucide-react";
import { cn } from "@/lib/utils";
import { VistaProyecto } from "./vista-proyecto";

export interface ProyectoConEstado extends Proyecto {
    compartido: boolean;
}

export type FiltroProyecto = "todos" | "mios" | "compartidos" | "publicos" | "por-area" | "por-dueno";
export type PasoAsistente = "tipo" | "dueno" | "visibilidad" | "participantes" | "vinculos" | "diseno" | "presentacion";

export function filtrarProyectos(
    proyectos: ProyectoConEstado[],
    filtro: FiltroProyecto,
    areaSeleccionada?: string,
    duenoSeleccionado?: string,
) {
    let resultado = proyectos;

    switch (filtro) {
        case "mios":
            resultado = proyectos.filter((p) => !p.compartido);
            break;
        case "compartidos":
            resultado = proyectos.filter((p) => p.compartido);
            break;
        case "publicos":
            resultado = proyectos.filter((p) => p.visibilidad === "publica");
            break;
        case "por-area":
            if (areaSeleccionada) {
                resultado = proyectos.filter((p) => p.tipo === areaSeleccionada);
            }
            break;
        case "por-dueno":
            if (duenoSeleccionado) {
                resultado = proyectos.filter((p) => p.ownerRef.id === duenoSeleccionado);
            }
            break;
        case "todos":
        default:
            resultado = proyectos;
            break;
    }

    return resultado;
}

interface ResultadoApi {
    ok: boolean;
    data?: Proyecto[];
    error?: string;
}

function computarCompartido(p: Proyecto, userId: string | null): boolean {
    if (!userId) return false;
    return (
        p.visibilidad === "compartida" ||
        (p.participantes?.length ?? 0) > 0 ||
        Boolean(p.permisos?.lectura?.some((id) => id !== userId)) ||
        Boolean(p.permisos?.escritura?.some((id) => id !== userId)) ||
        Boolean(p.permisos?.admin?.some((id) => id !== userId))
    );
}

const TIPOS_PROYECTO: Array<{ value: string; label: string; icon: React.ReactNode }> = [
    { value: "personal", label: "Personal", icon: <FolderKanban className="w-4 h-4" /> },
    { value: "politica", label: "Política", icon: <LayoutDashboard className="w-4 h-4" /> },
    { value: "educacion", label: "Educación", icon: <Sparkles className="w-4 h-4" /> },
    { value: "cultura", label: "Cultura", icon: <Send className="w-4 h-4" /> },
    { value: "otro", label: "Otro", icon: <FolderKanban className="w-4 h-4" /> },
];

const VISIBILIDADES: Array<{ value: string; label: string; desc: string; icon: React.ReactNode }> = [
    { value: "privada", label: "Privada", desc: "Solo tú y quien invites", icon: <Lock className="w-4 h-4" /> },
    { value: "compartida", label: "Compartida", desc: "Con participantes específicos", icon: <Users className="w-4 h-4" /> },
    { value: "publica", label: "Pública", desc: "Visible para todos", icon: <Globe className="w-4 h-4" /> },
];

export function PestanaProyectos() {
    const [filtro, setFiltro] = useState<FiltroProyecto>("todos");
    const [areaSeleccionada, setAreaSeleccionada] = useState<string>("");
    const [duenoSeleccionado, setDuenoSeleccionado] = useState<string>("");
    const [proyectos, setProyectos] = useState<Proyecto[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [mostrarAsistente, setMostrarAsistente] = useState(false);
    const [pasoActual, setPasoActual] = useState<PasoAsistente>("tipo");
    const [datosAsistente, setDatosAsistente] = useState<{
        tipo: string;
        dueno: string;
        visibilidad: string;
        nombre: string;
        descripcion: string;
        participantes: Array<{ userId: string; rol: string }>;
        vinculos: string[];
        disenoVinculado: string | null;
        presentacion: string;
    }>({
        tipo: "personal",
        dueno: "",
        visibilidad: "privada",
        nombre: "",
        descripcion: "",
        participantes: [],
        vinculos: [],
        disenoVinculado: null,
        presentacion: "pagina",
    });
    const { toast } = useToast();
    const [proyectoSeleccionado, setProyectoSeleccionado] = useState<string | null>(null);

    const cargarProyectos = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const res = await fetch("/api/creacion/proyectos");
            const datos: ResultadoApi = await res.json();
            if (!datos.ok) throw new Error(datos.error || "Error al cargar");
            setProyectos(datos.data || []);
        } catch (e) {
            setError(e instanceof Error ? e.message : "Error desconocido");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        cargarProyectos();
    }, [cargarProyectos]);

    const filtrados = filtrarProyectos(
        proyectos.map((p) => ({ ...p, compartido: computarCompartido(p, null) })),
        filtro,
        areaSeleccionada || undefined,
        duenoSeleccionado || undefined,
    );

    const pasos: PasoAsistente[] = ["tipo", "dueno", "visibilidad", "participantes", "vinculos", "diseno", "presentacion"];

    const pasoSiguiente = () => {
        const idx = pasos.indexOf(pasoActual);
        if (idx < pasos.length - 1) setPasoActual(pasos[idx + 1]);
    };

    const pasoAnterior = () => {
        const idx = pasos.indexOf(pasoActual);
        if (idx > 0) setPasoActual(pasos[idx - 1]);
    };

    const manejarCrearProyecto = async () => {
        try {
            const res = await fetch("/api/creacion/proyectos", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    nombre: datosAsistente.nombre,
                    descripcion: datosAsistente.descripcion,
                    tipo: datosAsistente.tipo as any,
                    visibilidad: datosAsistente.visibilidad as any,
                    ownerRef: { kind: "user", id: datosAsistente.dueno },
                }),
            });
            const datos = await res.json();
            if (!datos.ok) throw new Error(datos.error || "Error al crear");
            toast({ title: "Proyecto creado", description: datosAsistente.nombre });
            setMostrarAsistente(false);
            setPasoActual("tipo");
            setDatosAsistente({
                tipo: "personal",
                dueno: "",
                visibilidad: "privada",
                nombre: "",
                descripcion: "",
                participantes: [],
                vinculos: [],
                disenoVinculado: null,
                presentacion: "pagina",
            });
            cargarProyectos();
        } catch (e) {
            toast({ title: "Error", description: e instanceof Error ? e.message : "Error al crear", variant: "destructive" });
        }
    };

    const renderPasoAsistente = () => {
        switch (pasoActual) {
            case "tipo":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">¿Qué tipo de proyecto vas a crear?</p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            {TIPOS_PROYECTO.map((t) => (
                                <button
                                    key={t.value}
                                    type="button"
                                    onClick={() => {
                                        setDatosAsistente((d) => ({ ...d, tipo: t.value }));
                                        pasoSiguiente();
                                    }}
                                    className={cn(
                                        "relative p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left",
                                        datosAsistente.tipo === t.value
                                            ? "border-emerald-400/50 bg-emerald-500/10"
                                            : "border-white/10 bg-white/[0.03] hover:border-emerald-400/30 hover:bg-white/[0.06]"
                                    )}
                                >
                                    <div className="text-emerald-300 mb-2">{t.icon}</div>
                                    <span className="font-medium">{t.label}</span>
                                </button>
                            ))}
                        </div>
                    </div>
                );
            case "dueno":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">¿Quién será el dueño del proyecto?</p>
                        <Input
                            placeholder="Tu ID de usuario"
                            value={datosAsistente.dueno}
                            onChange={(e) => setDatosAsistente((d) => ({ ...d, dueno: e.target.value }))}
                            disabled
                        />
                        <p className="text-xs text-white/40">El dueño se asigna automáticamente a tu cuenta.</p>
                        <Button onClick={pasoSiguiente} className="w-full" disabled={!datosAsistente.dueno}>
                            Continuar
                        </Button>
                    </div>
                );
            case "visibilidad":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">¿Quién podrá ver y participar en este proyecto?</p>
                        <div className="space-y-3">
                            {VISIBILIDADES.map((v) => (
                                <button
                                    key={v.value}
                                    type="button"
                                    onClick={() => {
                                        setDatosAsistente((d) => ({ ...d, visibilidad: v.value }));
                                        pasoSiguiente();
                                    }}
                                    className={cn(
                                        "w-full p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-left flex items-center gap-4",
                                        datosAsistente.visibilidad === v.value
                                            ? "border-emerald-400/50 bg-emerald-500/10"
                                            : "border-white/10 bg-white/[0.03] hover:border-emerald-400/30 hover:bg-white/[0.06]"
                                    )}
                                >
                                    <div className="text-emerald-300">{v.icon}</div>
                                    <div>
                                        <span className="font-medium">{v.label}</span>
                                        <p className="text-xs text-white/50">{v.desc}</p>
                                    </div>
                                </button>
                            ))}
                        </div>
                    </div>
                );
            case "participantes":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">Añade participantes (opcional).</p>
                        <Input
                            placeholder="ID de usuario a invitar"
                            value={""}
                            onChange={() => {}}
                        />
                        <p className="text-xs text-white/40">Los participantes se gestionarán tras crear el proyecto.</p>
                        <Button onClick={pasoSiguiente} className="w-full">
                            Continuar
                        </Button>
                    </div>
                );
            case "vinculos":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">Vincula páginas, mensajes, apps, archivos… (opcional).</p>
                        <Input
                            placeholder="URL o referencia a vincular"
                            value={""}
                            onChange={() => {}}
                        />
                        <p className="text-xs text-white/40">Los vínculos se añadirán tras crear el proyecto.</p>
                        <Button onClick={pasoSiguiente} className="w-full">
                            Continuar
                        </Button>
                    </div>
                );
            case "diseno":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">Elige un diseño vinculado (opcional).</p>
                        <Select value={datosAsistente.disenoVinculado ?? ""} onValueChange={(v) => setDatosAsistente((d) => ({ ...d, disenoVinculado: v || null }))}>
                            <SelectTrigger>
                                <SelectValue placeholder="Seleccionar diseño" />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="">Ninguno</SelectItem>
                                <SelectItem value="diseno-1">Diseño ejemplo 1</SelectItem>
                                <SelectItem value="diseno-2">Diseño ejemplo 2</SelectItem>
                            </SelectContent>
                        </Select>
                        <Button onClick={pasoSiguiente} className="w-full">
                            Continuar
                        </Button>
                    </div>
                );
            case "presentacion":
                return (
                    <div className="space-y-4">
                        <p className="text-sm text-white/60">¿Cómo se presentará el proyecto?</p>
                        <div className="grid gap-3 sm:grid-cols-3">
                            {[
                                { value: "pagina", label: "Página propia", icon: <LayoutDashboard className="w-4 h-4" /> },
                                { value: "app", label: "Como app", icon: <FolderKanban className="w-4 h-4" /> },
                                { value: "defecto", label: "Formato por defecto", icon: <Send className="w-4 h-4" /> },
                            ].map((p) => (
                                <button
                                    key={p.value}
                                    type="button"
                                    onClick={() => setDatosAsistente((d) => ({ ...d, presentacion: p.value }))}
                                    className={cn(
                                        "p-4 rounded-2xl border transition-all duration-200 cursor-pointer text-center",
                                        datosAsistente.presentacion === p.value
                                            ? "border-emerald-400/50 bg-emerald-500/10"
                                            : "border-white/10 bg-white/[0.03] hover:border-emerald-400/30 hover:bg-white/[0.06]"
                                    )}
                                >
                                    <div className="text-emerald-300 mb-2">{p.icon}</div>
                                    <span className="font-medium">{p.label}</span>
                                </button>
                            ))}
                        </div>
                        <div className="flex gap-2 justify-end">
                            <Button variant="outline" onClick={pasoAnterior}>
                                Atrás
                            </Button>
                            <Button onClick={manejarCrearProyecto} disabled={!datosAsistente.nombre.trim()}>
                                Crear proyecto
                            </Button>
                        </div>
                    </div>
                );
        }
    };

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-xl font-bold">Proyectos</h2>
                <Dialog open={mostrarAsistente} onOpenChange={setMostrarAsistente}>
                    <DialogTrigger asChild>
                        <Button>
                            <Plus className="h-4 w-4 mr-2" />
                            Nuevo proyecto
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-2xl max-h-[80vh] overflow-auto">
                        <DialogHeader>
                            <DialogTitle>Crear nuevo proyecto</DialogTitle>
                            <DialogDescription>
                                Asistente de 7 pasos: tipo → dueño → visibilidad → participantes → vínculos → diseño → presentación
                            </DialogDescription>
                        </DialogHeader>
                        <div className="flex flex-wrap gap-1 mb-4 text-xs text-white/50">
                            {pasos.map((p, i) => (
                                <span
                                    key={p}
                                    className={cn(
                                        "px-2 py-1 rounded",
                                        i <= pasos.indexOf(pasoActual) ? "bg-emerald-500/20 text-emerald-300" : "bg-white/10 text-white/40"
                                    )}
                                >
                                    {p}
                                    {i < pasos.length - 1 && <ChevronRight className="inline h-3 w-3 ml-1" />}
                                </span>
                            ))}
                        </div>
                        {renderPasoAsistente()}
                    </DialogContent>
                </Dialog>
            </div>

            <div className="flex flex-wrap gap-4">
                <div className="flex gap-2 flex-wrap">
                    {[
                        { value: "todos", label: "Todos" },
                        { value: "mios", label: "Míos" },
                        { value: "compartidos", label: "Compartidos" },
                        { value: "publicos", label: "Públicos" },
                    ].map((f) => (
                        <button
                            key={f.value}
                            onClick={() => {
                                setFiltro(f.value as FiltroProyecto);
                                setAreaSeleccionada("");
                                setDuenoSeleccionado("");
                            }}
                            className={cn(
                                "px-3 py-1 text-sm rounded-lg transition-colors",
                                filtro === f.value
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                                    : "bg-white/10 text-white/50 hover:bg-white/15"
                            )}
                        >
                            {f.label}
                        </button>
                    ))}
                </div>

                {filtro === "por-area" && (
                    <Select value={areaSeleccionada} onValueChange={setAreaSeleccionada}>
                        <SelectTrigger className="w-40">
                            <SelectValue placeholder="Área" />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="">Todas las áreas</SelectItem>
                            {TIPOS_PROYECTO.map((t) => (
                                <SelectItem key={t.value} value={t.value}>
                                    {t.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                )}

                {filtro === "por-dueno" && (
                    <Input
                        placeholder="ID del dueño"
                        value={duenoSeleccionado}
                        onChange={(e) => setDuenoSeleccionado(e.target.value)}
                        className="w-48"
                    />
                )}

                <Select value={filtro} onValueChange={(v) => { setFiltro(v as FiltroProyecto); setAreaSeleccionada(""); setDuenoSeleccionado(""); }}>
                    <SelectTrigger className="w-36">
                        <SelectValue placeholder="Más filtros" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="por-area">Por área</SelectItem>
                        <SelectItem value="por-dueno">Por dueño</SelectItem>
                    </SelectContent>
                </Select>
            </div>

            {cargando && <div className="text-white/60">Cargando proyectos...</div>}
            {error && <div className="text-rose-400">{error}</div>}
            {!cargando && !error && (
                <>
                    {filtrados.length === 0 ? (
                        <div className="text-center py-12 text-white/40">
                            <FolderKanban className="h-12 w-12 mx-auto mb-4 opacity-50" />
                            <p>No hay proyectos con este filtro.</p>
                        </div>
                    ) : (
                        <ul className="space-y-2">
                            {filtrados.map((p) => (
                                <li
                                    key={p.id}
                                    className="border border-white/10 rounded-lg p-3 hover:bg-white/[0.03] transition-colors cursor-pointer"
                                    onClick={() => setProyectoSeleccionado(p.id)}
                                >
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <span className="font-medium">{p.nombre}</span>
                                            <Badge variant={p.visibilidad === "publica" ? "default" : p.visibilidad === "compartida" ? "secondary" : "outline"}>
                                                {p.visibilidad}
                                            </Badge>
                                        </div>
                                        <span className="text-xs text-white/40">{p.tipo}</span>
                                    </div>
                                    <div className="mt-1 text-xs text-white/40 flex items-center gap-2">
                                        <span>{p.descripcion?.slice(0, 80) || "Sin descripción"}</span>
                                        {p.compartido && <span className="text-emerald-400">● Compartido</span>}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </>
            )}

            {proyectoSeleccionado && (
                <Dialog open={!!proyectoSeleccionado} onOpenChange={(open) => !open && setProyectoSeleccionado(null)}>
                    <DialogContent className="max-w-4xl max-h-[85vh] overflow-auto">
                        <VistaProyecto proyectoId={proyectoSeleccionado} />
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}