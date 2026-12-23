"use client";

/**
 * Potencia de Claude (NIV1222A) — Ajustes de MetaGenesis.
 * Maggasukha (22-12): «un nivelador que debe estar en MetaGenesis configurable manualmente». Cinco niveles, de
 * apagado a máximo, y el modelo de cada especialista. Lo elegido no caduca: vale hasta que se cambie aquí.
 */

import { useCallback, useEffect, useState } from "react";
import { Gauge, Loader2 } from "lucide-react";
import { toast } from "sonner";

import {
    ELECCIONES_MODELO,
    NOMBRE_MODELO,
    porcentaje,
    type EstadoNivelador,
} from "@/lib/mando/nivelador-claude-tipos";
import { guardarFoto, leerFoto } from "@/lib/mando/ultima-foto";
import { cn } from "@/lib/utils";

const RUTA = "/api/mando/nivelador-claude";

export function PotenciaClaude() {
    const [estado, setEstado] = useState<EstadoNivelador | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [guardando, setGuardando] = useState<string | null>(null);

    const aplicar = useCallback(async (r: Response) => {
        const d = (await r.json().catch(() => null)) as (EstadoNivelador & { error?: string }) | null;
        if (!r.ok || !d || d.error) throw new Error(d?.error ?? "Genesis no respondió.");
        setEstado(d);
        guardarFoto("potencia-claude", d, Date.now(), true);
        setError(null);
    }, []);

    useEffect(() => {
        let vivo = true;
        // Lo último que se supo, al momento; la lectura de verdad lo sustituye.
        const foto = leerFoto<EstadoNivelador>("potencia-claude");
        if (foto?.datos.niveles) setEstado((e) => e ?? foto.datos);
        const leer = () =>
            fetch(RUTA, { cache: "no-store" })
                .then((r) => (vivo ? aplicar(r) : undefined))
                .catch((e: Error) => vivo && setError(e.message));
        void leer();
        const reloj = setInterval(leer, 60_000);
        return () => {
            vivo = false;
            clearInterval(reloj);
        };
    }, [aplicar]);

    const cambiar = async (clave: string, cuerpo: Record<string, string>, hecho: string) => {
        setGuardando(clave);
        try {
            await aplicar(
                await fetch(RUTA, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(cuerpo),
                }),
            );
            toast.success(hecho);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "No se pudo guardar.");
        } finally {
            setGuardando(null);
        }
    };

    if (!estado) {
        return (
            <p className="flex items-center gap-2 p-4 text-sm text-white/60" role="status">
                {error ? error : <><Loader2 className="h-4 w-4 animate-spin" /> Leyendo la potencia de Claude…</>}
            </p>
        );
    }

    const actual = estado.niveles.find((n) => n.id === estado.nivel) ?? null;
    return (
        <div className="space-y-5" data-testid="potencia-claude">
            <section className="rounded-xl border border-white/10 bg-black/30 p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Gauge className="h-4 w-4 text-amber-300" /> Cuánto trabaja Claude
                </h3>
                <div role="radiogroup" aria-label="Potencia de Claude" className="mt-3 flex flex-wrap gap-2">
                    {estado.niveles.map((n) => (
                        <button
                            key={n.id}
                            type="button"
                            role="radio"
                            aria-checked={n.id === estado.nivel}
                            disabled={guardando !== null}
                            onClick={() => void cambiar(n.id, { nivel: n.id }, `Potencia de Claude: ${n.nombre}.`)}
                            className={cn(
                                "min-h-11 flex-1 cursor-pointer whitespace-nowrap rounded-lg border px-4 text-sm transition-colors duration-200 disabled:cursor-wait",
                                n.id === estado.nivel
                                    ? "border-amber-300/70 bg-amber-400/20 font-semibold text-amber-100"
                                    : "border-white/10 bg-white/5 text-white/70 hover:bg-white/10",
                            )}
                        >
                            {guardando === n.id ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : n.nombre}
                        </button>
                    ))}
                </div>
                <p className="mt-3 text-sm text-white/80">
                    {actual ? actual.resumen : "Sin nivel elegido: siguen las reglas de antes."}
                </p>
                <p className="mt-1 text-xs text-white/50">Se queda así hasta que lo cambies. No compra créditos: usa el plan.</p>
            </section>

            <section className="rounded-xl border border-white/10 bg-black/30 p-4 text-sm">
                <p className={estado.puede ? "text-emerald-300" : "text-amber-200"}>
                    {estado.puede ? "Claude puede trabajar ahora" : "Claude no puede trabajar ahora"}
                    {estado.motivo ? `: ${estado.motivo}` : ""}
                </p>
                <p className="mt-1 text-white/60">
                    Última lectura del plan: sesión {porcentaje(estado.lectura?.sesion_pct)} · semana{" "}
                    {porcentaje(estado.lectura?.semana_pct)}
                </p>
                {error ? <p className="mt-1 text-amber-200">{error}</p> : null}
            </section>

            <section className="rounded-xl border border-white/10 bg-black/30 p-4">
                <h3 className="text-sm font-semibold text-white">Modelo de cada especialista</h3>
                <p className="mt-1 text-xs text-white/50">
                    En automático, lo complejo sube solo a Opus. Lo que elijas aquí manda siempre.
                </p>
                <ul className="mt-3 divide-y divide-white/5">
                    {estado.especialistas.map((e) => (
                        <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <label htmlFor={`modelo-${e.id}`} className="text-sm text-white/80">{e.nombre}</label>
                            <select
                                id={`modelo-${e.id}`}
                                value={e.elegido ?? "auto"}
                                disabled={guardando !== null}
                                onChange={(ev) =>
                                    void cambiar(e.id, { especialista: e.id, modelo: ev.target.value }, `${e.nombre}: guardado.`)
                                }
                                className="min-h-11 cursor-pointer rounded-lg border border-white/10 bg-black/60 px-3 text-sm text-white"
                            >
                                {ELECCIONES_MODELO.map((m) => (
                                    <option key={m} value={m}>
                                        {m === "auto" ? `Automático (${NOMBRE_MODELO[e.predeterminado]})` : NOMBRE_MODELO[m]}
                                    </option>
                                ))}
                            </select>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
