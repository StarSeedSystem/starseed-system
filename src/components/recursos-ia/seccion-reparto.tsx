"use client";

/**
 * SeccionReparto — «Reparto entre nodos» (REP1222A · architecture/reparto-modelos-malla-1222.md).
 *
 * Enseña lo que presta cada nodo, qué modelo local conviene a Astraura, a cada agente y a cada bot, y
 * cómo se divide un modelo que no cabe en un solo sitio. Los planes salen de `reparto.ts` (puro) y elegir
 * solo guarda la decisión; lo que enciende y apaga de verdad es `TarjetaRepartoNodo`, en el propio nodo.
 */
import { useEffect, useMemo, useState } from "react";
import { Bot as BotIcon, BrainCircuit, Combine, Drama, Server, type LucideIcon } from "lucide-react";

import { BTN, Empty, SELECT } from "@/components/astraura/s158/shared";
import { listAgents, subscribeAgents } from "@/lib/agents/store";
import { leerBots, suscribirBots } from "@/lib/astraura-bots/adaptadores/almacen-bots";
import { claveOficial, type VersionLiberada } from "@/lib/astraura/modelos/liberados";
import { uidActual } from "@/lib/consumo/usuario";
import {
    NOMBRE_MODO,
    ambitoDe,
    capasLigeras,
    nodosDeInventario,
    planConjunto,
    planificarReparto,
    sugerirPorEntidad,
    type EntidadIA,
    type NodoReparto,
    type PlanReparto,
    type SugerenciaEntidad,
} from "@/lib/recursos-ia/reparto";
import type { EstadoRepartoNodo } from "@/lib/recursos-ia/reparto-nodo-tipos";
import { useLiberados } from "@/lib/recursos-ia/use-liberados";
import type { Alcance, InventarioRecursos, RequisitosModelo } from "@/lib/recursos-ia/tipos";
import { cn } from "@/lib/utils";
import { BitsBadge, FOCO, fmtGb, fmtNum, todosLosAlmacenes, todosLosProcesadores } from "./piezas";
import type { ConfirmacionDescarga } from "./seccion-capacidades";
import { PanelIaPublica } from "./panel-ia-publica";
import { PanelLiberados } from "./panel-liberados";
import { TarjetaRepartoNodo } from "./tarjeta-reparto-nodo";

const FILA = "min-w-0 rounded-xl border border-white/10 bg-white/[0.03] p-2.5";
const TONOS_PARTE = ["bg-[#007FFF]", "bg-[#39FF14]", "bg-[#FFBF00]", "bg-[#DC143C]"];
/** Cuántas entidades se ven antes de «Ver todas». */
const VISIBLES = 6;

const ICONO_PAPEL: Record<EntidadIA["papel"], LucideIcon> = { astraura: BrainCircuit, agente: Drama, bot: BotIcon, "segundo-plano": Server };
const NOMBRE_PAPEL: Record<EntidadIA["papel"], string> = { astraura: "Astraura", agente: "Agente", bot: "Bot", "segundo-plano": "Segundo plano" };

/** Astraura, los agentes de la biblioteca y los bots de la cuenta, en vivo. */
function useEntidades(alcance: Alcance): EntidadIA[] {
    const ambito = ambitoDe(alcance);
    const grupoId = ambito === "compartida" ? alcance.id : undefined;
    const [uid, setUid] = useState<string | null | undefined>(undefined);
    const [vuelta, setVuelta] = useState(0);
    useEffect(() => {
        let vivo = true;
        uidActual().then((u) => vivo && setUid(u), () => vivo && setUid(null));
        const otra = () => setVuelta((v) => v + 1);
        const quitar = [subscribeAgents(otra), suscribirBots(otra)];
        return () => {
            vivo = false;
            quitar.forEach((q) => q());
        };
    }, []);
    return useMemo(() => {
        const id = uid ?? "local";
        // Los bots se leen cuando se sabe de quién es la sesión: no se enseñan los de otra persona.
        const bots = uid === undefined ? [] : leerBots(id, id).filter((b) => b.activo);
        return [
            { id: "astraura", nombre: "Astraura", papel: "astraura" as const, ambito, grupoId },
            ...bots.map((b) => ({ id: `bot:${b.id}`, nombre: b.nombre, papel: "bot" as const, ambito, grupoId })),
            ...listAgents().map((a) => ({ id: `agente:${a.id}`, nombre: a.name, papel: "agente" as const, ambito, grupoId })),
        ];
        // eslint-disable-next-line react-hooks/exhaustive-deps -- `vuelta` relee los almacenes al cambiar
    }, [uid, vuelta, ambito, grupoId]);
}

function BarraPartes({ plan }: { plan: PlanReparto }) {
    if (!plan.partes.length) return null;
    return (
        <div className="mt-1.5">
            <div className="flex h-1.5 w-full gap-px overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                {plan.partes.map((p, i) => (
                    <span key={p.nodoId} className={cn("h-full", TONOS_PARTE[i % TONOS_PARTE.length])} style={{ width: `${Math.max(2, p.fraccion * 100)}%` }} />
                ))}
            </div>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-white/65" aria-label="Partes del modelo">
                {plan.partes.map((p, i) => (
                    <li key={p.nodoId} className="flex items-center gap-1">
                        <span className={cn("h-1.5 w-1.5 rounded-full", TONOS_PARTE[i % TONOS_PARTE.length])} aria-hidden="true" />
                        {p.nombre}: {fmtGb(p.gb)} ({fmtNum(p.fraccion * 100, 0)} %)
                    </li>
                ))}
            </ul>
        </div>
    );
}

function DetallePlan({ plan }: { plan: PlanReparto }) {
    return (
        <>
            <p className="mt-1 text-[11px] leading-snug text-white/70">{plan.motivo}</p>
            <BarraPartes plan={plan} />
            {plan.modo !== "ninguno" && (
                <p className="mt-1 text-[10px] text-white/50">
                    {plan.descargaGb > 0 ? `Descarga: ${fmtGb(plan.descargaGb)}` : "Ya instalado"}
                    {typeof plan.tokSEstimado === "number" && ` · unos ${fmtNum(plan.tokSEstimado)} tok/s (estimado)`}
                </p>
            )}
        </>
    );
}

function FilaSugerencia({ s, liberada, alElegir }: { s: SugerenciaEntidad; liberada: VersionLiberada | null; alElegir: (m: RequisitosModelo, p: PlanReparto) => void }) {
    const Icono = ICONO_PAPEL[s.entidad.papel];
    return (
        <li className={FILA} data-testid="sugerencia-entidad">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <Icono className="h-3.5 w-3.5 shrink-0 text-[#007FFF]" aria-hidden="true" />
                <span className="min-w-0 truncate text-xs font-semibold text-white/90">{s.entidad.nombre}</span>
                {s.entidad.papel !== "astraura" && <span className="text-[10px] text-white/45">{NOMBRE_PAPEL[s.entidad.papel]}</span>}
                <span className="ml-auto text-[10px] text-white/60">{NOMBRE_MODO[s.plan.modo]}</span>
            </div>
            {s.modelo && (
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-white/85">
                    {s.modelo.nombre} <BitsBadge bits={s.modelo.bits} />
                </p>
            )}
            {s.compartido ? <p className="mt-1 text-[11px] text-white/60">Usa el mismo modelo ya cargado: no gasta memoria de más.</p> : <DetallePlan plan={s.plan} />}
            {s.modelo && !s.compartido && s.plan.descargaGb > 0 && (
                <button type="button" className={cn(BTN, "mt-2", FOCO)} onClick={() => s.modelo && alElegir(s.modelo, s.plan)}>
                    Elegir este modelo
                </button>
            )}
            {liberada && (
                <p className="mt-1.5 text-[10px] text-white/60" data-testid="opcion-liberada">
                    Opción liberada:{" "}
                    <a href={liberada.pagina} target="_blank" rel="noopener noreferrer" className={cn("break-words text-[#7fbfff] underline underline-offset-2", FOCO)}>
                        {liberada.oficial.split("/")[1]}
                    </a>{" "}
                    · {fmtGb(liberada.gb)}
                </p>
            )}
        </li>
    );
}

function FilaNodo({ n, catalogo }: { n: NodoReparto; catalogo: RequisitosModelo[] }) {
    const ligeras = capasLigeras(n, catalogo);
    const motores = [n.puedeRepartir && "comparte modelos con otros nodos", n.puedeMagnitude && "admite Magnitude"].filter(Boolean).join(" · ");
    return (
        <li className={cn(FILA, "text-[11px]")}>
            <span className="block truncate font-semibold text-white/85">{n.nombre}</span>
            <span className="block text-white/65">
                Presta {fmtGb(n.memoriaGb)} de memoria{n.memoriaEstimada ? " (estimado)" : ""}
            </span>
            <span className="block text-[10px] text-white/45">{motores || "usa la IA de tus otros nodos"}</span>
            {ligeras.length > 0 && (
                <ul className="mt-1 text-[10px] text-white/60" aria-label={`Capas ligeras de ${n.nombre}`}>
                    {ligeras.map((c) => (
                        <li key={c.capa}>
                            {c.modelo.nombre}: {c.para}
                            {c.instalado ? " · instalado" : ` · ${fmtGb(c.modelo.disco.gb ?? 0)}`}
                        </li>
                    ))}
                </ul>
            )}
        </li>
    );
}

export function SeccionReparto({
    inv,
    catalogo,
    alcance,
    tamanos,
    alElegir,
}: {
    inv: InventarioRecursos;
    catalogo: RequisitosModelo[];
    alcance: Alcance;
    tamanos: Record<string, number>;
    alElegir: (c: ConfirmacionDescarga) => void;
}) {
    const nodos = useMemo(() => nodosDeInventario(inv), [inv]);
    const entidades = useEntidades(alcance);
    const sugerencias = useMemo(() => sugerirPorEntidad(entidades, catalogo, nodos), [entidades, catalogo, nodos]);
    const [todas, setTodas] = useState(false);
    const [modeloId, setModeloId] = useState("");
    const ambito = ambitoDe(alcance);
    const grupoId = ambito === "compartida" ? alcance.id : undefined;
    const deTexto = useMemo(() => catalogo.filter((m) => m.capacidades.includes("texto") && m.formato === "gguf" && m.clase !== "servidor"), [catalogo]);
    const elegido = deTexto.find((m) => m.id === modeloId);
    const plan = elegido ? planificarReparto(elegido, nodos, { ambito, grupoId, tamanoGb: tamanos[elegido.id] }) : null;
    const [nodo, setNodo] = useState<EstadoRepartoNodo | null>(null);
    const descargados = useMemo(
        () => nodo?.instalados ?? (inv.modelosInstalados ?? []).map((m) => ({ id: m.modeloId, nodo: "" })),
        [nodo, inv],
    );
    const lib = useLiberados(useMemo(() => descargados.map((m) => m.id), [descargados]), Math.max(0, ...nodos.map((n) => n.memoriaGb)));
    /** La misma que usa, liberada; si no hay, la más nueva que cabe. En grupos y en lo público, solo oficiales. */
    const liberadaPara = (s: SugerenciaEntidad) => {
        if (s.entidad.ambito !== "privada") return null;
        const misma = s.modelo && lib.porModelo[claveOficial(s.modelo.id)];
        return misma || (s.entidad.papel === "bot" || s.entidad.papel === "segundo-plano" ? lib.ligera : lib.capaz);
    };
    const conjunto = useMemo(() => planConjunto(catalogo, nodos, { ambito, grupoId }), [catalogo, nodos, ambito, grupoId]);

    const elegir = (modelo: RequisitosModelo, p: PlanReparto) => {
        const principal = p.partes[0];
        const nodo = nodos.find((n) => n.id === principal?.nodoId);
        const procId = (nodo?.gpu ?? nodo?.cpu)?.id;
        alElegir({
            modeloId: modelo.id,
            modelo,
            tamanoGb: tamanos[modelo.id] ?? modelo.disco.gb,
            almacen: todosLosAlmacenes(inv).find((a) => a.id === p.almacenId),
            procesador: todosLosProcesadores(inv).find((x) => x.id === procId),
        });
    };

    // Sin nodo propio es cuando más falta hace la IA que ofrecen otras personas.
    if (!nodos.length)
        return (
            <div className="flex min-w-0 flex-col gap-3">
                <Empty text="Todavía no se detectó ningún nodo con memoria para modelos locales." />
                <PanelIaPublica />
            </div>
        );
    return (
        <div className="flex min-w-0 flex-col gap-3" data-testid="seccion-reparto">
            <TarjetaRepartoNodo alLeer={setNodo} />
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Memoria que presta cada nodo">
                {nodos.map((n) => (
                    <FilaNodo key={n.id} n={n} catalogo={catalogo} />
                ))}
            </ul>

            <ul className="grid gap-2 md:grid-cols-2" aria-label="Modelo sugerido para Astraura, agentes y bots">
                {(todas ? sugerencias : sugerencias.slice(0, VISIBLES)).map((s) => (
                    <FilaSugerencia key={s.entidad.id} s={s} liberada={liberadaPara(s)} alElegir={elegir} />
                ))}
            </ul>
            {sugerencias.length > VISIBLES && (
                <button type="button" className={cn(BTN, "self-start", FOCO)} aria-expanded={todas} onClick={() => setTodas((v) => !v)}>
                    {todas ? "Ver menos" : `Ver los ${sugerencias.length}`}
                </button>
            )}

            {ambito === "privada" && <PanelLiberados descargados={descargados} lib={lib} />}

            {conjunto && (
                <div className={FILA} data-testid="plan-conjunto">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-white/90">
                        <Combine className="h-3.5 w-3.5 shrink-0 text-[#39FF14]" aria-hidden="true" /> Varios modelos a la vez
                    </p>
                    <p className="mt-1 text-[11px] leading-snug text-white/70">{conjunto.motivo}</p>
                    <p className="mt-1 text-[10px] text-white/50">{conjunto.miembros.map((m) => `${m.nombre} en ${m.nodo}`).join(" · ")}</p>
                </div>
            )}

            <div className={FILA}>
                <label className="flex flex-col gap-1.5 text-[11px] text-white/70 sm:flex-row sm:items-center">
                    Ver cómo se repartiría
                    <select className={cn(SELECT, "sm:w-72")} value={modeloId} onChange={(e) => setModeloId(e.target.value)}>
                        <option value="">Elige un modelo</option>
                        {deTexto.map((m) => (
                            <option key={m.id} value={m.id}>
                                {m.nombre}
                                {typeof m.disco.gb === "number" ? ` · ${fmtGb(m.disco.gb)}` : ""}
                            </option>
                        ))}
                    </select>
                </label>
                {plan && elegido && (
                    <div className="mt-2" data-testid="plan-reparto" data-modo={plan.modo}>
                        <p className="text-xs font-semibold text-white/90">{NOMBRE_MODO[plan.modo]}</p>
                        <DetallePlan plan={plan} />
                        {plan.modo === "ninguno" && plan.descartados.length > 0 && (
                            <ul className="mt-1 text-[10px] text-white/55">
                                {plan.descartados.map((d) => (
                                    <li key={d.nodoId}>
                                        {d.nombre}: {d.motivo}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {plan.modo !== "ninguno" && plan.descargaGb > 0 && (
                            <button type="button" className={cn(BTN, "mt-2", FOCO)} onClick={() => elegir(elegido, plan)}>
                                Elegir este modelo
                            </button>
                        )}
                    </div>
                )}
            </div>
            <PanelIaPublica />
        </div>
    );
}
