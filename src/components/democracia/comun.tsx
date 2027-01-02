"use client";

// Piezas de interfaz compartidas por votaciones, asambleas y recursos.
import { createContext, useContext, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { BookOpen, Boxes, CalendarDays, Info, Landmark, Loader2, Music2, Ticket, Vote, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Cada tema de la vida común tiene su color de la paleta Trinity y su icono. */
export const TEMAS: Record<string, { nombre: string; color: string; icono: LucideIcon }> = {
    general: { nombre: "Decisiones", color: "#34D399", icono: Vote },
    politica: { nombre: "Política", color: "#F5B93D", icono: Landmark },
    musica: { nombre: "Música", color: "#E879F9", icono: Music2 },
    evento: { nombre: "Eventos", color: "#5BB0FF", icono: CalendarDays },
    reserva: { nombre: "Reservas", color: "#2DD4BF", icono: Ticket },
    educacion: { nombre: "Educación", color: "#A5B4FC", icono: BookOpen },
    recursos: { nombre: "Recursos", color: "#A3E635", icono: Boxes },
};
export const temaDe = (t: string) => TEMAS[t] ?? TEMAS.general;

const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--dem,#34D399)]";

export function Boton({ tono = "suave", ocupado, icono: Icono, className, children, disabled, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tono?: "fuerte" | "suave" | "texto" | "peligro"; ocupado?: boolean; icono?: LucideIcon }) {
    return (
        <button
            type="button"
            {...p}
            disabled={disabled || ocupado}
            className={cn(
                "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl px-3.5 text-sm font-medium transition-[background-color,opacity,transform] duration-200 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-45 motion-reduce:active:scale-100",
                FOCO,
                tono === "fuerte" && "bg-[color:var(--dem,#34D399)] font-semibold text-slate-950 hover:brightness-110",
                tono === "suave" && "bg-white/[0.07] text-white hover:bg-white/[0.13]",
                tono === "texto" && "px-2 text-white/70 hover:text-white",
                tono === "peligro" && "bg-rose-500/15 text-rose-200 hover:bg-rose-500/25",
                className,
            )}
        >
            {ocupado ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden /> : Icono ? <Icono className="h-4 w-4 shrink-0" aria-hidden /> : null}
            {children}
        </button>
    );
}

/** El rótulo y su control van atados por id. */
const IdCampo = createContext<string | undefined>(undefined);
export function Campo({ rotulo, ayuda, children, className }: { rotulo: string; ayuda?: string; children: ReactNode; className?: string }) {
    const id = useId();
    return (
        <div className={cn("min-w-0", className)}>
            <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-white/85">{rotulo}</label>
            <IdCampo.Provider value={id}>{children}</IdCampo.Provider>
            {ayuda && <p className="mt-1 text-xs leading-relaxed text-white/60">{ayuda}</p>}
        </div>
    );
}
const CAJA = cn("w-full min-w-0 rounded-xl border border-white/15 bg-black/30 px-3 text-sm text-white placeholder:text-white/40 [color-scheme:dark] focus:border-[color:var(--dem,#34D399)]", FOCO);
export function Entrada({ className, ...p }: InputHTMLAttributes<HTMLInputElement>) {
    const id = useContext(IdCampo);
    return <input id={id} {...p} className={cn(CAJA, "h-11", className)} />;
}
export function Area({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
    const id = useContext(IdCampo);
    return <textarea id={id} rows={3} {...p} className={cn(CAJA, "py-2.5 leading-relaxed", className)} />;
}
export function Selector({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) {
    const id = useContext(IdCampo);
    return <select id={id} {...p} className={cn(CAJA, "h-11 cursor-pointer", className)} />;
}
export function Casilla({ rotulo, ayuda, marcada, alCambiar }: { rotulo: string; ayuda?: string; marcada: boolean; alCambiar: (v: boolean) => void }) {
    return (
        <label className="flex min-h-10 cursor-pointer items-start gap-3 rounded-xl px-1 py-1.5">
            <input type="checkbox" checked={marcada} onChange={(e) => alCambiar(e.target.checked)} className={cn("mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[color:var(--dem,#34D399)]", FOCO)} />
            <span className="min-w-0 text-sm text-white/90">{rotulo}{ayuda && <span className="mt-0.5 block text-xs text-white/60">{ayuda}</span>}</span>
        </label>
    );
}

export function Panel({ color = "#34D399", className, children, ...p }: { color?: string; className?: string; children: ReactNode; "aria-label"?: string; id?: string }) {
    return (
        <section
            {...p}
            className={cn("ss-dem relative min-w-0 rounded-2xl border border-white/10 bg-slate-950/55 p-4 text-white shadow-[inset_0_1px_0_rgba(255,255,255,.08)] backdrop-blur-xl sm:p-5", className)}
            style={{ ["--dem" as string]: color }}
        >
            {children}
        </section>
    );
}

export function Aviso({ children, alReintentar, tono = "info" }: { children: ReactNode; alReintentar?: () => void; tono?: "info" | "error" }) {
    return (
        <div role={tono === "error" ? "alert" : "status"} className="flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.05] px-3.5 py-3 text-sm text-white/80">
            <Info className="h-4 w-4 shrink-0 text-white/60" aria-hidden />
            <span className="min-w-0 flex-1 basis-48">{children}</span>
            {alReintentar && <Boton tono="texto" onClick={alReintentar}>Reintentar</Boton>}
        </div>
    );
}

export function Cargando({ alto = 120 }: { alto?: number }) {
    return <div role="status" aria-label="Cargando" className="animate-pulse rounded-2xl bg-white/[0.05] motion-reduce:animate-none" style={{ height: alto }} />;
}

export async function compartirEnlace(titulo: string, ruta: string): Promise<"compartido" | "copiado" | null> {
    const url = `${window.location.origin}${ruta}`;
    if (typeof navigator.share === "function" && matchMedia("(pointer: coarse)").matches) {
        try { await navigator.share({ title: titulo, url }); return "compartido"; } catch { return null; }
    }
    try { await navigator.clipboard.writeText(url); return "copiado"; } catch { return null; }
}

/** Solo direcciones https o rutas del OS: nunca javascript: ni similares. */
export const enlaceSeguro = (u: string | null | undefined) => (u && /^(https:\/\/|\/[^/\\])/.test(u) ? u : undefined);
