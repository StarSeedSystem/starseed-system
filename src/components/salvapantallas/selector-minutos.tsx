"use client";
/** Tiempo sin uso, en una lista corta (SAL1224). Vale en el Centro de Control y en los ajustes. */
import { enPalabras } from "@/lib/salvapantallas/config";
import { cn } from "@/lib/utils";

const LISTA = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60, 120];

export function SelectorMinutos({ etiqueta, valor, onCambio, conAparato = false, deshabilitado, className, testId }: {
    etiqueta: string;
    valor: number;
    onCambio: (min: number) => void;
    /** Añade «Según el aparato» (0). */
    conAparato?: boolean;
    deshabilitado?: boolean;
    className?: string;
    testId?: string;
}) {
    const minutos = [...new Set([...LISTA, ...(valor > 0 ? [valor] : [])])].sort((a, b) => a - b);
    return (
        <label className={cn("flex min-h-[48px] cursor-pointer items-center gap-3 rounded-xl border border-border/60 bg-card/40 px-3 py-2 transition-colors duration-150", deshabilitado && "cursor-not-allowed opacity-50", className)}>
            <span className="min-w-0 flex-1 text-[13px] font-medium leading-tight">{etiqueta}</span>
            <select value={valor} disabled={deshabilitado} data-testid={testId} onChange={(e) => onCambio(Number(e.target.value))}
                className="min-h-9 min-w-0 max-w-[58%] cursor-pointer truncate rounded-lg border border-current/20 bg-black/40 px-2 text-[13px] text-inherit outline-none focus-visible:ring-2 focus-visible:ring-current disabled:cursor-not-allowed [&>option]:bg-zinc-900 [&>option]:text-zinc-100">
                {conAparato && <option value={0}>Según el aparato</option>}
                {minutos.map((m) => <option key={m} value={m}>{enPalabras(m)}</option>)}
            </select>
        </label>
    );
}
