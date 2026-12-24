"use client";

/** Piezas comunes de los servidores StarSeed: el propósito, el aviso de ejemplo y el botón apagado con su motivo. */
import { useRef, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { FlaskConical, HeartHandshake, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { NO_DISPONIBLE } from "@/lib/servidores-starseed/interruptores";
import { PROPOSITO } from "@/lib/servidores-starseed/textos";

export const TARJETA = "rounded-2xl border border-border/60 bg-card/50 p-4 backdrop-blur-xl sm:p-5";

export function Tarjeta({ titulo, children, className }: { titulo?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn(TARJETA, "min-w-0", className)}>
      {titulo && <h3 className="mb-3 text-base font-semibold text-foreground">{titulo}</h3>}
      {children}
    </section>
  );
}

/** Va en la cartera, en los planes y antes de cada compra (aprobado el 23-12-2026). */
export function AvisoProposito({ completo = false }: { completo?: boolean }) {
  return (
    <aside aria-label={PROPOSITO.titulo} className="flex gap-3 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4">
      <HeartHandshake className="mt-0.5 size-5 shrink-0 text-emerald-300" aria-hidden />
      <div className="min-w-0 space-y-2 text-sm leading-relaxed text-foreground/90">
        <p className="font-semibold text-foreground">{PROPOSITO.titulo}</p>
        <p>{PROPOSITO.corto}</p>
        <p>{PROPOSITO.meta}</p>
        {completo && (
          <>
            <p>Para que se pueda comprobar, StarSeed publicará:</p>
            <ul className="list-disc space-y-1 pl-5">{PROPOSITO.cuentas.map((c) => <li key={c}>{c}</li>)}</ul>
          </>
        )}
      </div>
    </aside>
  );
}

export function AvisoEjemplo({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

/** Botón que todavía no hace nada: se ve, no se puede pulsar y dice por qué. */
export function BotonApagado({ children, motivo = NO_DISPONIBLE }: { children: ReactNode; motivo?: string }) {
  return (
    <div className="space-y-1.5">
      <button type="button" disabled className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-border/60 bg-foreground/5 px-4 text-sm font-semibold text-muted-foreground">
        <Lock className="size-4" aria-hidden /> {children}
      </button>
      <p className="text-xs leading-relaxed text-muted-foreground">{motivo}</p>
    </div>
  );
}

export function Eleccion<T extends string>({ etiqueta, opciones, valor, alCambiar }: {
  etiqueta: string; opciones: readonly (readonly [T, string])[]; valor: T; alCambiar: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-medium text-foreground">{etiqueta}</legend>
      <div className="flex flex-wrap gap-2">
        {opciones.map(([id, nombre]) => (
          <button key={id} type="button" aria-pressed={valor === id} onClick={() => alCambiar(id)}
            className={cn(
              "min-h-11 cursor-pointer rounded-xl border px-3 text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
              valor === id ? "border-primary/60 bg-primary/20 font-semibold text-foreground" : "border-border/60 text-muted-foreground hover:bg-foreground/10 hover:text-foreground",
            )}>
            {nombre}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Deslizador({ id, etiqueta, valor, min = 0, max, paso = 1, texto, alCambiar }: {
  id: string; etiqueta: string; valor: number; min?: number; max: number; paso?: number; texto: string; alCambiar: (n: number) => void;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <label htmlFor={id} className="font-medium text-foreground">{etiqueta}</label>
        <output htmlFor={id} className="shrink-0 tabular-nums text-foreground/90">{texto}</output>
      </div>
      <input id={id} type="range" min={min} max={max} step={paso} value={valor} aria-valuetext={texto}
        onChange={(e) => alCambiar(Number(e.target.value))}
        className="mt-1 h-11 w-full cursor-pointer accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" />
    </div>
  );
}

const BOTON = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50";
const TONOS = {
  principal: "border-primary/60 bg-primary/20 text-foreground hover:bg-primary/30",
  normal: "border-border/60 text-foreground hover:bg-foreground/10",
  peligro: "border-red-400/50 bg-red-500/10 text-red-200 hover:bg-red-500/20",
} as const;

export function Boton({ tono = "normal", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { tono?: keyof typeof TONOS }) {
  return <button type="button" {...p} className={cn(BOTON, TONOS[tono], className)} />;
}

export const CAMPO = "min-h-11 w-full min-w-0 rounded-xl border border-border/60 bg-background/60 px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";

export function Campo({ id, etiqueta, ayuda, children }: { id: string; etiqueta: string; ayuda?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">{etiqueta}</label>
      {children}
      {ayuda && <p className="text-xs leading-relaxed text-muted-foreground">{ayuda}</p>}
    </div>
  );
}

export function MensajeError({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-sm text-red-100">{children}</p> : null;
}

/** Una acción a la vez, con su error a la vista. `hacer` devuelve true si salió bien. */
export function useAccion() {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const enMarcha = useRef(false);
  const hacer = async (f: () => Promise<unknown>): Promise<boolean> => {
    if (enMarcha.current) return false;
    enMarcha.current = true;
    setOcupado(true);
    setError("");
    try {
      await f();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo completar.");
      return false;
    } finally {
      enMarcha.current = false;
      setOcupado(false);
    }
  };
  return { ocupado, error, hacer };
}
