"use client";

/**
 * Proyectos del Centro de Creación: la lista de los tuyos, los que comparten contigo y los públicos, con filtros, y el
 * formulario para crear uno. Abrir un proyecto lleva a `?proyecto=<id>` (VistaProyecto), que también sirve de enlace.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FolderKanban, Globe, Loader2, Lock, Plus, Users } from "lucide-react";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { resolverSeleccion, SELECCION_VACIA, SelectorPersonas } from "@/components/messages/vivo/selector-personas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { uidActual } from "@/lib/consumo/usuario";
import { crearProyecto, listarAccesibles, type Proyecto, type TipoProyecto, type VisibilidadProyecto } from "@/lib/creacion/proyectos-almacen";
import { disenoPorId, listarDisenos } from "@/lib/creacion/disenos-almacen";
import { normalizarVars } from "@/lib/creacion/disenos-tema";
import { fetchProfilesByIds } from "@/lib/social/os-profiles";
import { cn } from "@/lib/utils";
import { ETIQUETA_VISIBILIDAD, VistaProyecto } from "./vista-proyecto";

export interface ProyectoConEstado extends Proyecto {
    /** Es de otra persona y te dio acceso (no cuenta un público cualquiera). */
    compartido: boolean;
}

export type FiltroProyecto = "todos" | "mios" | "compartidos" | "publicos" | "por-area" | "por-dueno";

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

/** Quién soy yo en cada proyecto: «compartido» es lo que otra persona me abrió. */
export function conEstado(proyectos: Proyecto[], yo: string | null): ProyectoConEstado[] {
    return proyectos.map((p) => {
        const ajeno = !(p.ownerRef.kind === "user" && p.ownerRef.id === yo);
        const invitado = yo !== null && (
            Boolean(p.participantes?.some((x) => x.userId === yo)) ||
            [...(p.permisos?.lectura ?? []), ...(p.permisos?.escritura ?? []), ...(p.permisos?.admin ?? [])].includes(yo)
        );
        return { ...p, compartido: ajeno && (invitado || p.visibilidad !== "publica") };
    });
}

const TIPOS: { value: TipoProyecto; label: string }[] = [
    { value: "personal", label: "Personal" },
    { value: "politica", label: "Política" },
    { value: "educacion", label: "Educación" },
    { value: "cultura", label: "Cultura" },
    { value: "otro", label: "Otro" },
];

const VISIBILIDADES: { value: VisibilidadProyecto; desc: string; Icono: typeof Lock }[] = [
    { value: "privada", desc: "Solo tú", Icono: Lock },
    { value: "compartida", desc: "Tú y quien invites", Icono: Users },
    { value: "publica", desc: "Lo ve cualquiera; edita quien invites", Icono: Globe },
];

const FILTROS: { value: FiltroProyecto; label: string }[] = [
    { value: "todos", label: "Todos" },
    { value: "mios", label: "Míos" },
    { value: "compartidos", label: "Compartidos conmigo" },
    { value: "publicos", label: "Públicos" },
];

const SIN_DISENO = "ninguno";
const CUALQUIERA = "cualquiera";

function FormularioProyecto({ yo, alCrear }: { yo: string; alCrear: (p: Proyecto) => void }) {
    const [nombre, setNombre] = useState("");
    const [descripcion, setDescripcion] = useState("");
    const [tipo, setTipo] = useState<TipoProyecto>("personal");
    const [visibilidad, setVisibilidad] = useState<VisibilidadProyecto>("privada");
    const [seleccion, setSeleccion] = useState(SELECCION_VACIA);
    const [diseno, setDiseno] = useState(SIN_DISENO);
    const [creando, setCreando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const disenos = useMemo(() => listarDisenos(), []);

    const crear = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!nombre.trim() || creando) return;
        setCreando(true);
        setError(null);
        try {
            const agregadoEn = new Date().toISOString();
            const ids = visibilidad === "privada" ? [] : await resolverSeleccion(seleccion, [yo]);
            const d = diseno === SIN_DISENO ? undefined : disenoPorId(diseno);
            alCrear(await crearProyecto({
                nombre: nombre.trim(), descripcion: descripcion.trim(), tipo, visibilidad,
                ownerRef: { kind: "user", id: yo },
                participantes: ids.map((userId) => ({ userId, rol: "editor" as const, agregadoEn })),
                disenoVinculado: d?.id ?? null,
                disenoDatos: d ? { nombre: d.nombre, vars: normalizarVars(d.tokens.vars) } : null,
            }));
        } catch (err) {
            setError((err as Error).message);
            setCreando(false);
        }
    };

    return (
        <form onSubmit={crear} className="space-y-4">
            <Input autoFocus value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre del proyecto" aria-label="Nombre del proyecto" maxLength={120} />
            <Textarea value={descripcion} onChange={(e) => setDescripcion(e.target.value)} placeholder="De qué trata (opcional)" aria-label="Descripción" rows={2} maxLength={2000} />
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm">
                    <span className="text-white/60">Tipo</span>
                    <Select value={tipo} onValueChange={(v) => setTipo(v as TipoProyecto)}>
                        <SelectTrigger aria-label="Tipo de proyecto"><SelectValue /></SelectTrigger>
                        <SelectContent>{TIPOS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
                    </Select>
                </label>
                {disenos.length > 0 && (
                    <label className="space-y-1 text-sm">
                        <span className="text-white/60">Diseño</span>
                        <Select value={diseno} onValueChange={setDiseno}>
                            <SelectTrigger aria-label="Diseño del proyecto"><SelectValue /></SelectTrigger>
                            <SelectContent>
                                <SelectItem value={SIN_DISENO}>Sin diseño</SelectItem>
                                {disenos.map((d) => <SelectItem key={d.id} value={d.id}>{d.nombre}</SelectItem>)}
                            </SelectContent>
                        </Select>
                    </label>
                )}
            </div>
            <div role="radiogroup" aria-label="Quién lo ve" className="grid gap-2 sm:grid-cols-3">
                {VISIBILIDADES.map(({ value, desc, Icono }) => (
                    <button key={value} type="button" role="radio" aria-checked={visibilidad === value} onClick={() => setVisibilidad(value)}
                        className={cn("cursor-pointer rounded-xl border p-3 text-left transition-colors duration-200", visibilidad === value ? "border-emerald-400/50 bg-emerald-500/10" : "border-white/10 hover:bg-white/[0.06]")}>
                        <span className="flex items-center gap-2 text-sm font-medium"><Icono className="h-4 w-4 text-emerald-300" />{ETIQUETA_VISIBILIDAD[value]}</span>
                        <span className="text-xs text-white/50">{desc}</span>
                    </button>
                ))}
            </div>
            {visibilidad !== "privada" && (
                <div className="space-y-1">
                    <p className="text-sm text-white/60">Invita a quien vaya a editarlo (puedes hacerlo después)</p>
                    <SelectorPersonas seleccion={seleccion} onCambiar={setSeleccion} excluir={[yo]} />
                </div>
            )}
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            <div className="flex justify-end">
                <Button type="submit" disabled={creando || !nombre.trim()}>{creando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Crear proyecto</Button>
            </div>
        </form>
    );
}

export function PestanaProyectos() {
    const router = useRouter();
    const ruta = usePathname();
    const sp = useSearchParams();
    const abierto = sp?.get("proyecto") ?? null;
    const [yo, setYo] = useState<string | null>(null);
    const [proyectos, setProyectos] = useState<Proyecto[]>([]);
    const [nombres, setNombres] = useState<Record<string, string>>({});
    const [filtro, setFiltro] = useState<FiltroProyecto>("todos");
    const [area, setArea] = useState(CUALQUIERA);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [creando, setCreando] = useState(false);

    const irA = useCallback((id: string | null) => {
        const q = new URLSearchParams(sp?.toString());
        q.set("area", "proyectos");
        q.delete("createEntity");
        if (id) q.set("proyecto", id); else q.delete("proyecto");
        router.push(`${ruta ?? "/crear"}?${q.toString()}`, { scroll: false });
    }, [router, ruta, sp]);

    const cargar = useCallback(async () => {
        try {
            const [uid, lista] = await Promise.all([uidActual(), listarAccesibles()]);
            setYo(uid);
            setProyectos(lista);
            setError(null);
            // La lista ya se puede ver: los nombres llegan después, sin dejarla en «cargando».
            setCargando(false);
            const duenos = [...new Set(lista.map((p) => p.ownerRef.id))];
            if (duenos.length) {
                const r = await fetchProfilesByIds(duenos).catch(() => ({}));
                setNombres(Object.fromEntries(Object.entries(r).map(([id, x]) => [id, x.displayName])));
            }
        } catch (e) {
            setError(`No se pudieron leer los proyectos: ${(e as Error).message}`);
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => { if (!abierto) void cargar(); }, [abierto, cargar]);

    const visibles = useMemo(() => {
        const base = filtrarProyectos(conEstado(proyectos, yo), filtro);
        return area === CUALQUIERA ? base : filtrarProyectos(base, "por-area", area);
    }, [proyectos, yo, filtro, area]);

    if (abierto) return <VistaProyecto proyectoId={abierto} alVolver={() => irA(null)} />;

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <h2 className="text-xl font-bold">Proyectos</h2>
                {yo && <Button onClick={() => setCreando(true)}><Plus className="mr-2 h-4 w-4" /> Nuevo proyecto</Button>}
            </div>
            {!cargando && !yo && <AvisoSesion compacto texto="Inicia sesión para crear proyectos y ver los tuyos" />}

            <div className="flex flex-wrap items-center gap-2">
                {FILTROS.map((f) => (
                    <button key={f.value} type="button" aria-pressed={filtro === f.value} onClick={() => setFiltro(f.value)}
                        className={cn("cursor-pointer rounded-lg border px-3 py-1.5 text-sm transition-colors duration-200", filtro === f.value ? "border-emerald-400/30 bg-emerald-500/20 text-emerald-200" : "border-transparent bg-white/10 text-white/60 hover:bg-white/15")}>
                        {f.label}
                    </button>
                ))}
                <Select value={area} onValueChange={setArea}>
                    <SelectTrigger className="w-44" aria-label="Filtrar por tipo"><SelectValue /></SelectTrigger>
                    <SelectContent>
                        <SelectItem value={CUALQUIERA}>Todos los tipos</SelectItem>
                        {TIPOS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}
                    </SelectContent>
                </Select>
            </div>

            {cargando && <p className="text-white/60">Cargando proyectos…</p>}
            {error && <p role="alert" className="text-rose-300">{error}</p>}
            {!cargando && !error && (visibles.length === 0 ? (
                <div className="py-12 text-center text-white/50">
                    <FolderKanban className="mx-auto mb-4 h-12 w-12 opacity-50" />
                    <p>{proyectos.length ? "No hay proyectos con este filtro." : "Aún no hay proyectos."}</p>
                </div>
            ) : (
                <ul className="space-y-2">
                    {visibles.map((p) => (
                        <li key={p.id}>
                            <button type="button" onClick={() => irA(p.id)} className="w-full cursor-pointer rounded-xl border border-white/10 p-3 text-left transition-colors duration-200 hover:bg-white/[0.05]">
                                <span className="flex items-center justify-between gap-3">
                                    <span className="flex min-w-0 items-center gap-2">
                                        <span className="truncate font-medium">{p.nombre}</span>
                                        <Badge variant="outline">{ETIQUETA_VISIBILIDAD[p.visibilidad]}</Badge>
                                    </span>
                                    <span className="shrink-0 text-xs text-white/50">{TIPOS.find((t) => t.value === p.tipo)?.label}</span>
                                </span>
                                <span className="mt-1 block truncate text-xs text-white/50">
                                    {p.ownerRef.id === yo ? "Tuyo" : `De ${nombres[p.ownerRef.id] ?? "Usuario"}`}{p.descripcion ? ` · ${p.descripcion}` : ""}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            ))}

            <Dialog open={creando} onOpenChange={setCreando}>
                <DialogContent className="max-h-[85vh] max-w-2xl overflow-auto">
                    <DialogHeader>
                        <DialogTitle>Nuevo proyecto</DialogTitle>
                        <DialogDescription>Después podrás añadir pizarras, documentos, tablas, hitos y vínculos.</DialogDescription>
                    </DialogHeader>
                    {yo && <FormularioProyecto yo={yo} alCrear={(p) => { setCreando(false); irA(p.id); }} />}
                </DialogContent>
            </Dialog>
        </div>
    );
}
