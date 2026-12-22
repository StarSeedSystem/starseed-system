"use client";

/**
 * PanelLiberados — junto a cada modelo descargado, su versión liberada más actual con el origen comprobado, y la más
 * nueva que cabe en tus nodos (REP1222F). Solo sugiere: instalarla es una orden que la persona copia y ejecuta.
 */
import { useState } from "react";
import { Check, Copy, ShieldOff } from "lucide-react";

import { BTN } from "@/components/astraura/s158/shared";
import { claveOficial, esLiberado, type VersionLiberada } from "@/lib/astraura/modelos/liberados";
import { nombreDeNodo } from "@/lib/recursos-ia/reparto-nodo-tipos";
import type { Liberados } from "@/lib/recursos-ia/use-liberados";
import { cn } from "@/lib/utils";
import { FOCO, fmtGb } from "./piezas";

function Ficha({ v }: { v: VersionLiberada }) {
    const [copiado, setCopiado] = useState(false);
    const copiar = async () => {
        try {
            await navigator.clipboard.writeText(`ollama pull ${v.id}`);
            setCopiado(true);
        } catch {
            setCopiado(false);
        }
    };
    return (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <div className="min-w-0 flex-1 basis-60">
                <a href={v.pagina} target="_blank" rel="noopener noreferrer" className={cn("break-words text-[11px] text-[#7fbfff] underline underline-offset-2", FOCO)}>
                    {v.repo}
                </a>
                <p className="text-[10px] leading-snug text-white/60">
                    Sale de {v.oficial} · {fmtGb(v.gb)} · licencia {v.licencia} · {v.herramientas ? "admite herramientas" : "sin herramientas: no vale para agentes"} · {v.creado}
                </p>
                <p className="break-all text-[10px] text-white/40" title={v.sha256}>
                    Huella sha256 {v.sha256.slice(0, 16)}…
                </p>
            </div>
            <button type="button" className={cn(BTN, FOCO)} onClick={() => void copiar()} title={`ollama pull ${v.id}`}>
                {copiado ? <Check className="h-3 w-3" aria-hidden="true" /> : <Copy className="h-3 w-3" aria-hidden="true" />}
                {copiado ? "Copiada" : "Copiar orden para instalarla"}
            </button>
        </div>
    );
}

const nombreCorto = (id: string, nodo: string) => id.slice(nodo ? nodo.length + 1 : 0).replace(/^[a-z-]+\//, "");

export function PanelLiberados({ descargados, lib }: { descargados: readonly { id: string; nodo: string }[]; lib: Liberados }) {
    // El mismo modelo en dos nodos es una sola fila.
    const filas = new Map<string, { nombre: string; nodos: string[]; v: VersionLiberada | null }>();
    for (const m of descargados) {
        const clave = claveOficial(m.id);
        if (!(clave in lib.porModelo)) continue;
        const f = filas.get(clave) ?? { nombre: nombreCorto(m.id, m.nodo), nodos: [], v: lib.porModelo[clave] };
        f.nodos.push(m.nodo ? nombreDeNodo(m.nodo) : "este nodo");
        filas.set(clave, f);
    }
    const yaLiberados = descargados.filter((m) => esLiberado(m.id));
    const nuevas = [
        { para: "Para Astraura y tus agentes, también los de ciberseguridad", v: lib.capaz },
        ...(lib.ligera && lib.ligera.repo !== lib.capaz?.repo ? [{ para: "Para bots y trabajo de fondo", v: lib.ligera }] : []),
    ].filter((x): x is { para: string; v: VersionLiberada } => x.v !== null);
    if (!lib.buscando && !lib.fallo && !filas.size && !nuevas.length && !yaLiberados.length) return null;
    return (
        <section className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-white/70" data-testid="panel-liberados" aria-label="Versiones liberadas">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
                <ShieldOff className="h-3.5 w-3.5 shrink-0 text-[#FFBF00]" aria-hidden="true" /> Versiones liberadas
            </p>
            <p className="text-[10px] leading-snug text-white/55">
                Son el mismo modelo sin los rechazos del editor, útiles para analizar virus y ataques. Las hace la comunidad, su calidad no está medida y no protegen por sí solas: los permisos y las confirmaciones de tus agentes siguen igual.
            </p>
            {lib.buscando && <p role="status">Buscando la versión más actual…</p>}
            {lib.fallo && <p role="status">No se pudo leer Hugging Face entero. Se vuelve a intentar la próxima vez que abras esto.</p>}
            {yaLiberados.length > 0 && <p>Ya tienes: {yaLiberados.map((m) => `${nombreCorto(m.id, m.nodo)} en ${m.nodo ? nombreDeNodo(m.nodo) : "este nodo"}`).join(", ")}.</p>}
            {filas.size > 0 && (
                <ul className="flex flex-col gap-2" aria-label="Versión liberada de cada modelo descargado">
                    {[...filas].map(([clave, f]) => (
                        <li key={clave} className="border-t border-white/10 pt-2">
                            <span className="font-semibold text-white/85">{f.nombre}</span> <span className="text-white/50">en {f.nodos.join(" y ")}</span>
                            {f.v ? <Ficha v={f.v} /> : <p className="text-[10px] text-white/55">No hay ninguna cuyo origen se pueda comprobar.</p>}
                        </li>
                    ))}
                </ul>
            )}
            {nuevas.length > 0 && (
                <ul className="flex flex-col gap-2" aria-label="Las más nuevas que caben en tus nodos">
                    {nuevas.map((x) => (
                        <li key={x.v.repo} className="border-t border-white/10 pt-2">
                            <span className="font-semibold text-white/85">{x.para}</span>: la más nueva que cabe en el nodo con más memoria libre.
                            <Ficha v={x.v} />
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
