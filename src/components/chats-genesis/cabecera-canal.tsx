"use client";

import { ChevronDown, ChevronUp, ExternalLink, Settings, Zap, Database, GitBranch, Eye, AlertTriangle, CircleHelp } from "lucide-react";
import { cn } from "@/lib/utils";
import { PERFILES_CANALES, type PerfilCanalEspecializado, type AccionRapidaCanal } from "@/lib/mando/canales-especializados";

export interface CabeceraCanalProps {
    perfil: PerfilCanalEspecializado;
    colapsada: boolean;
    onToggle: (colapsada: boolean) => void;
}

const TONO_CLASES: Record<PerfilCanalEspecializado["tono"], { acento: string; borde: string; fondo: string; boton: string }> = {
    violet: { acento: "text-violet-300", borde: "border-violet-400/30", fondo: "bg-violet-500/10", boton: "border-violet-400/30 hover:bg-violet-500/15 text-violet-100" },
    sky: { acento: "text-sky-300", borde: "border-sky-400/30", fondo: "bg-sky-500/10", boton: "border-sky-400/30 hover:bg-sky-500/15 text-sky-100" },
    emerald: { acento: "text-emerald-300", borde: "border-emerald-400/30", fondo: "bg-emerald-500/10", boton: "border-emerald-400/30 hover:bg-emerald-500/15 text-emerald-100" },
};

const ICONO_HERRAMIENTA: Record<string, typeof Settings> = {
    eficiencia: Zap,
    orquestacion: GitBranch,
    almacenamiento: Database,
    diseno: Settings,
    audiovisual: Settings,
    sintesis: Settings,
    alcance: Settings,
    default: Settings,
};

function IconoHerramienta({ categoria }: { categoria: string }) {
    const Icono = ICONO_HERRAMIENTA[categoria] ?? Settings;
    return <Icono className="h-3 w-3" aria-hidden />;
}

function BadgeAviso({ children, regla }: { children: React.ReactNode; regla?: string }) {
    return (
        <span className={cn("inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-100", regla && "cursor-help")} title={regla}>
            <AlertTriangle className="h-2.5 w-2.5" aria-hidden />
            {children}
        </span>
    );
}

export function CabeceraCanal({ perfil, colapsada, onToggle }: CabeceraCanalProps) {
    const tono = TONO_CLASES[perfil.tono];
    const herramientasPrincipales = perfil.herramientas.slice(0, 4);
    const accionesPrincipales = perfil.accionesRapidas.slice(0, 3);

    return (
        <div
            data-testid="cabecera-canal"
            data-canal={perfil.id}
            className={cn(
                "flex flex-col gap-2 rounded-xl border bg-white/[0.03] p-3 transition-all duration-300 ease-out",
                tono.borde,
                colapsada ? "max-h-12" : "max-h-[500px]",
            )}
            style={{ overflow: "hidden" }}
        >
            <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                    <span className={cn("font-medium truncate", tono.acento)}>
                        {perfil.nombreCorto} · {perfil.botTelegram}
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-white/60">
                        <ExternalLink className="h-2.5 w-2.5" aria-hidden />
                        {perfil.puenteAstraura}
                    </span>
                </div>
                <button
                    type="button"
                    onClick={() => onToggle(!colapsada)}
                    aria-label={colapsada ? "Expandir cabecera del canal" : "Colapsar cabecera del canal"}
                    aria-expanded={!colapsada}
                    className="flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
                >
                    {colapsada ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                    <span className="hidden sm:inline">{colapsada ? "Expandir" : "Colapsar"}</span>
                </button>
            </div>

            {!colapsada && (
                <div className="flex flex-col gap-3 pt-2 border-t border-white/5 animate-in fade-in slide-down-from-top-2 duration-300">
                    <p className="text-[12px] leading-snug text-white/70">{perfil.descripcion}</p>

                    <section aria-label="Herramientas del canal" className="flex flex-col gap-2">
                        <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-white/50">
                            <Zap className="h-3 w-3" aria-hidden /> Herramientas
                        </h4>
                        <div className="flex flex-wrap gap-1.5" role="list">
                            {herramientasPrincipales.map((h) => (
                                <button
                                    key={h.id}
                                    type="button"
                                    title={h.regla ?? h.nombre}
                                    className={cn(
                                        "cursor-pointer inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors",
                                        tono.boton,
                                    )}
                                    role="listitem"
                                >
                                    <IconoHerramienta categoria={h.categoria} />
                                    <span>{h.nombre}</span>
                                    {h.regla && <BadgeAviso>{h.regla}</BadgeAviso>}
                                </button>
                            ))}
                            {perfil.herramientas.length > 4 && (
                                <span className="flex items-center rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/50">
                                    +{perfil.herramientas.length - 4} más
                                </span>
                            )}
                        </div>
                    </section>

                    {perfil.reglasClave.length > 0 && (
                        <section aria-label="Reglas clave" className="flex flex-col gap-1.5">
                            <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-white/50">
                                <CircleHelp className="h-3 w-3" aria-hidden /> Reglas
                            </h4>
                            <ul className="flex flex-col gap-1" role="list">
                                {perfil.reglasClave.map((regla, i) => (
                                    <li key={i} className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11px] leading-snug text-amber-100">
                                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                                        <span>{regla}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    <section aria-label="Acciones rápidas" className="flex flex-col gap-2">
                        <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-white/50">
                            <GitBranch className="h-3 w-3" aria-hidden /> Acciones rápidas
                        </h4>
                        <div className="flex flex-wrap gap-1.5" role="list">
                            {accionesPrincipales.map((a) => (
                                <button
                                    key={a.id}
                                    type="button"
                                    title={a.descripcion}
                                    className={cn(
                                        "cursor-pointer inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] transition-colors",
                                        tono.boton,
                                    )}
                                    role="listitem"
                                >
                                    <Zap className="h-3 w-3" aria-hidden />
                                    <span>{a.etiqueta}</span>
                                </button>
                            ))}
                            {perfil.accionesRapidas.length > 3 && (
                                <span className="flex items-center rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/50">
                                    +{perfil.accionesRapidas.length - 3} más
                                </span>
                            )}
                        </div>
                    </section>

                    <section aria-label="Nodos y medios" className="flex flex-col gap-1.5">
                        <h4 className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-white/50">
                            <Database className="h-3 w-3" aria-hidden /> Nodos
                        </h4>
                        <div className="flex flex-wrap gap-1.5 text-[11px] text-white/70">
                            {perfil.nodos.map((n, i) => (
                                <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-0.5">
                                    <span className="font-medium">{n.nombre}</span>
                                    <span className="text-white/50">·</span>
                                    <span>{n.rol}</span>
                                    <span className="text-white/40">({n.sistema})</span>
                                </span>
                            ))}
                        </div>
                    </section>
                </div>
            )}
        </div>
    );
}

export default CabeceraCanal;
