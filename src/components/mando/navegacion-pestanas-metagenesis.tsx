"use client";

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
    BookOpen,
    Bot,
    GitBranch,
    ListChecks,
    MessagesSquare,
    Network,
    Search,
    Settings,
    Wrench,
    X,
    type LucideIcon,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MenuListaMovil } from "@/components/ui/menu-lista-movil";
import { ACENTO_DE_TEMA, idDeTemaPorNombre, type AcentoTema, type IdTema } from "@/lib/mando/metagenesis-temas";

/** (MGX1220P4) Icono de cada tema (lucide; nunca emojis). */
const ICONO_DE_TEMA: Readonly<Record<IdTema, LucideIcon>> = {
    tareas: ListChecks,
    enjambre: Bot,
    direccion: MessagesSquare,
    versiones: GitBranch,
    conocimiento: BookOpen,
    herramientas: Wrench,
    red: Network,
    configuracion: Settings,
};

/** (MGX1220P4) Clases de cada acento Trinity (escritas enteras para que Tailwind las vea). */
const CLASES_ACENTO: Readonly<Record<AcentoTema, { activo: string; icono: string; anillo: string }>> = {
    zenith: {
        activo: "border-sky-400/60 bg-sky-500/20 text-sky-100",
        icono: "text-sky-300",
        anillo: "focus-visible:ring-sky-300/80",
    },
    horizonte: {
        activo: "border-emerald-400/60 bg-emerald-500/20 text-emerald-100",
        icono: "text-emerald-300",
        anillo: "focus-visible:ring-emerald-300/80",
    },
    logica: {
        activo: "border-amber-400/60 bg-amber-500/20 text-amber-100",
        icono: "text-amber-300",
        anillo: "focus-visible:ring-amber-300/80",
    },
    ancla: {
        activo: "border-rose-400/60 bg-rose-500/20 text-rose-100",
        icono: "text-rose-300",
        anillo: "focus-visible:ring-rose-300/80",
    },
};

export interface DefinicionPestana {
    readonly id: string;
    readonly etiqueta: string;
    readonly grupo: string;
}

export interface NavegacionPestanasMetaGenesisProps {
    pestanas: readonly DefinicionPestana[];
    grupos: readonly string[];
    pestanaActiva: string;
    alCambiarPestana: (id: string) => void;
    etiquetaPliegue: string;
    todoPlegado: boolean;
    alAlternarPliegue: () => void;
    renderInsignia?: (id: string) => ReactNode;
    /** (MGX1220A) Tema → la frase que dice qué hay dentro; se lee bajo los temas y en su `title`. */
    descripciones?: Readonly<Record<string, string>>;
}

/**
 * (MGX1220P5) Baja a la navegación y pone el foco en el tema activo (el enlace «Temas» de la
 * cabecera). Si no hay fila de temas a la vista (móvil), al menos baja a las pestañas.
 * Devuelve si pudo poner el foco.
 */
export function enfocarTemaActivo(doc: Document = document): boolean {
    const nav = doc.querySelector<HTMLElement>('nav[aria-label="Temas de MetaGenesis"]');
    const boton =
        nav?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ?? nav?.querySelector<HTMLButtonElement>("button") ?? null;
    const destino: HTMLElement | null = boton ?? doc.getElementById("mando-pestanas");
    destino?.scrollIntoView?.({ behavior: "smooth", block: "center" });
    if (!boton) return false;
    boton.focus({ preventScroll: true });
    return doc.activeElement === boton;
}

/**
 * Navegación aerodinámica de MetaGenesis:
 *   1. Selector de TEMA en una fila limpia (MGX1220A: Tareas y olas, Enjambre y agentes, Chats y dirección,
 *      Versiones y publicación, Conocimiento, Modelos y herramientas, Red y nodos, Ajustes), con la frase
 *      del tema activo debajo. Flechas ←/→, Inicio y Fin recorren los temas.
 *   2. Fila única horizontal (`TabsList`) con las pestañas de la familia activa (o todas las coincidencias de búsqueda)
 *      y navegación por teclado nativa de Radix Tabs.
 *   3. Búsqueda rápida por nombre + control central «Plegar todo / Desplegar todo».
 */
export function NavegacionPestanasMetaGenesis({
    pestanas,
    grupos,
    pestanaActiva,
    alCambiarPestana,
    etiquetaPliegue,
    todoPlegado,
    alAlternarPliegue,
    renderInsignia,
    descripciones,
}: NavegacionPestanasMetaGenesisProps) {
    const refTemas = useRef<(HTMLButtonElement | null)[]>([]);
    const [busqueda, setBusqueda] = useState("");
    const grupoActual = pestanas.find((p) => p.id === pestanaActiva)?.grupo ?? grupos[0] ?? "Trabajo";
    const [grupoSeleccionado, setGrupoSeleccionado] = useState<string>(grupoActual);

    const grupoVisible = grupos.includes(grupoSeleccionado) ? grupoSeleccionado : grupoActual;
    const grupoDeActiva = grupoActual;
    const grupoEfectivo = busqueda.trim() ? grupoVisible : grupoDeActiva || grupoVisible;

    const opcionesMovil = useMemo(
        () => pestanas.map((p) => ({ id: p.id, label: p.etiqueta, hint: p.grupo })),
        [pestanas],
    );

    const visibles = useMemo(() => {
        const q = busqueda.trim().toLowerCase();
        if (q) {
            return pestanas.filter(
                (p) =>
                    p.etiqueta.toLowerCase().includes(q) ||
                    p.grupo.toLowerCase().includes(q) ||
                    p.id.toLowerCase().includes(q),
            );
        }
        return pestanas.filter((p) => p.grupo === grupoEfectivo);
    }, [busqueda, grupoEfectivo, pestanas]);

    const seleccionarGrupo = (g: string) => {
        setGrupoSeleccionado(g);
        setBusqueda("");
        const actualEnGrupo = pestanas.some((p) => p.id === pestanaActiva && p.grupo === g);
        if (!actualEnGrupo) {
            const primera = pestanas.find((p) => p.grupo === g);
            if (primera) alCambiarPestana(primera.id);
        }
    };

    // Teclado: los temas son una fila de botones; las flechas mueven el foco y abren el tema.
    const alTeclaEnTema = (e: KeyboardEvent<HTMLButtonElement>, indice: number) => {
        const n = grupos.length;
        if (!n) return;
        const destino =
            e.key === "ArrowRight" ? (indice + 1) % n
            : e.key === "ArrowLeft" ? (indice - 1 + n) % n
            : e.key === "Home" ? 0
            : e.key === "End" ? n - 1
            : -1;
        if (destino < 0) return;
        e.preventDefault();
        seleccionarGrupo(grupos[destino]);
        refTemas.current[destino]?.focus();
    };

    const descripcionActiva = !busqueda.trim() ? descripciones?.[grupoEfectivo] : undefined;

    return (
        <div className="flex flex-col gap-2" data-testid="navegacion-pestanas-metagenesis">
            <div className="flex sm:hidden">
                <MenuListaMovil
                    opciones={opcionesMovil}
                    valor={pestanaActiva}
                    onCambiar={alCambiarPestana}
                    titulo="Secciones de MetaGenesis"
                    className="w-full"
                />
            </div>

            <div className="hidden sm:flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0A0F1D]/85 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <nav aria-label="Temas de MetaGenesis" className="flex flex-wrap items-center gap-1">
                        {grupos.map((g, i) => {
                            const cuenta = pestanas.filter((p) => p.grupo === g).length;
                            const activo = !busqueda.trim() && grupoEfectivo === g;
                            const idTema = idDeTemaPorNombre(g);
                            const acento: AcentoTema = idTema ? ACENTO_DE_TEMA[idTema] : "zenith";
                            const clases = CLASES_ACENTO[acento];
                            const Icono = idTema ? ICONO_DE_TEMA[idTema] : null;
                            return (
                                <button
                                    key={g}
                                    ref={(el) => {
                                        refTemas.current[i] = el;
                                    }}
                                    type="button"
                                    onClick={() => seleccionarGrupo(g)}
                                    onKeyDown={(e) => alTeclaEnTema(e, i)}
                                    aria-pressed={activo}
                                    title={descripciones?.[g]}
                                    data-tema={g}
                                    data-acento={acento}
                                    className={`cursor-pointer inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 ${clases.anillo} ${
                                        activo
                                            ? clases.activo
                                            : "border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white"
                                    }`}
                                >
                                    {Icono ? <Icono className={`h-3.5 w-3.5 shrink-0 ${clases.icono}`} aria-hidden /> : null}
                                    <span>{g}</span>
                                    <span className="text-[10px] text-white/60" aria-label={`${cuenta} secciones`}>{cuenta}</span>
                                </button>
                            );
                        })}
                    </nav>

                    <div className="flex items-center gap-2">
                        <div className="relative flex items-center">
                            <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-slate-400" aria-hidden />
                            <input
                                type="search"
                                value={busqueda}
                                onChange={(e) => setBusqueda(e.target.value)}
                                placeholder="Buscar sección…"
                                aria-label="Buscar sección en MetaGenesis"
                                className="w-44 rounded-lg border border-white/15 bg-black/40 py-1 pl-7 pr-6 text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                            />
                            {busqueda ? (
                                <button
                                    type="button"
                                    aria-label="Limpiar búsqueda"
                                    onClick={() => setBusqueda("")}
                                    className="absolute right-1.5 cursor-pointer text-slate-400 hover:text-white"
                                >
                                    <X className="h-3 w-3" aria-hidden />
                                </button>
                            ) : null}
                        </div>

                        <button
                            type="button"
                            onClick={alAlternarPliegue}
                            aria-pressed={todoPlegado}
                            data-testid="boton-plegar-todo"
                            className="mc-alzar cursor-pointer rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-1 text-[11px] font-medium text-sky-100"
                        >
                            {etiquetaPliegue}
                        </button>
                    </div>
                </div>

                {descripcionActiva ? (
                    <p className="px-1 text-[11px] leading-snug text-slate-300" data-testid="descripcion-tema">
                        <span className="font-semibold text-sky-200">{grupoEfectivo}</span>
                        {" · "}
                        {descripcionActiva}
                    </p>
                ) : null}

                <Tabs value={pestanaActiva} onValueChange={alCambiarPestana}>
                    <TabsList
                        aria-label={busqueda.trim() ? "Secciones encontradas" : `Secciones de ${grupoEfectivo}`}
                        className="h-auto w-full flex-nowrap justify-start gap-1.5 overflow-x-auto rounded-lg border border-white/10 bg-black/30 p-1.5 scrollbar-thin"
                    >
                        {visibles.length === 0 ? (
                            <span className="px-2 py-1 text-[11px] text-slate-400">
                                Sin secciones para «{busqueda}».
                            </span>
                        ) : (
                            visibles.map((p) => (
                                <TabsTrigger
                                    key={p.id}
                                    value={p.id}
                                    className="mc-alzar flex-none cursor-pointer rounded-md px-3 py-1.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/80 data-[state=active]:border data-[state=active]:border-sky-400/50 data-[state=active]:bg-sky-500/20 data-[state=active]:text-sky-50"
                                >
                                    {p.etiqueta}
                                    {renderInsignia ? renderInsignia(p.id) : null}
                                </TabsTrigger>
                            ))
                        )}
                    </TabsList>
                </Tabs>
            </div>

            <div className="flex items-center justify-center sm:hidden py-1">
                <button
                    type="button"
                    onClick={alAlternarPliegue}
                    aria-pressed={todoPlegado}
                    className="mc-alzar cursor-pointer rounded-md border border-cyan-300/40 bg-cyan-400/10 px-3 py-1.5 text-[11px] text-cyan-100"
                >
                    {etiquetaPliegue}
                </button>
            </div>
        </div>
    );
}
