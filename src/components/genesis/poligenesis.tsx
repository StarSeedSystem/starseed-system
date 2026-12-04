"use client";

/*
 * PoliGenesis — el Genesis de grupos y páginas (2026-10-10). Eliges la entidad que gestionas;
 * tu rol sale de os_entity_roles (o de ser la cuenta dueña) y el modo del motor de gobernanza:
 *   · jerárquico + rol de gestión → aplicas con confirmación y deshacer;
 *   · democrático → cada cambio es una propuesta que la entidad vota en Decisiones; cuando se
 *     aprueba, quien gestiona la aplica aquí (se vuelve a validar).
 * SOP: architecture/genesis-personas-poligenesis.md
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { CheckCircle2, ExternalLink, Landmark, Loader2, RefreshCw, Users2, Vote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { aplicarOperacion } from "@/lib/genesis/aplicar";
import { anotar, leerHistorial } from "@/lib/genesis/historial";
import { puertosDelOs } from "@/lib/genesis/puertos-os";
import { misEntidades, modoDe, proponer, propuestaAprobada, propuestasDe, type EntidadGestionable, type PropuestaGenesis } from "@/lib/genesis/entidades";
import { decidirAplicacion, type Ambito } from "@/lib/genesis/operaciones";
import { createProposal } from "@/lib/governance/engine";
import { PanelOperaciones } from "./panel-operaciones";
import { SeccionAsignacionesGenesis, guardarAsignaciones, type FilaPanel } from "./conectores/seccion-asignaciones";
import { HerramientasDisenoPoliGenesis } from "./herramientas-diseno-poligenesis";
import { BotsEntidad } from "@/components/astraura-bots/bots-entidad";
import { GobiernoProtoResumen } from "@/components/protomolecula/gobierno";
import { almacenNavegador, cargarEncargos, type RegistroEncargo } from "@/lib/protogenesis/almacen-encargos";
import { decidirResultado, propuestaMetaGenesis, faltaDePlan, type Falta } from "@/lib/protogenesis/decision";
import { PanelProtoGenesis } from "@/components/protogenesis/panel-protogenesis";
import { ActualizacionesPoliGenesis, type EntidadActualizable } from "@/components/actualizaciones/panel-actualizaciones";

const SUGERENCIAS = ["Actualiza la descripción para presentar mejor al grupo", "Cambia el color de acento a verde esmeralda", "Crea un agente público que dé la bienvenida a quien llega"];

const ActualizacionesPoliGenesisDinamico = dynamic(
    () => import("@/components/actualizaciones/panel-actualizaciones").then((m) => m.ActualizacionesPoliGenesis),
    { ssr: false, loading: () => <p className="text-[11px] text-white/50">Cargando actualizaciones…</p> },
);

export function PoliGenesis({ entidadInicial }: { entidadInicial?: string | null }) {
    const [lista, setLista] = useState<EntidadGestionable[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [elegida, setElegida] = useState<string>("");
    const [modo, setModo] = useState<{ democratico: boolean; explicito: boolean } | null>(null);
    const [propuestas, setPropuestas] = useState<PropuestaGenesis[]>([]);
    const [aplicadas, setAplicadas] = useState<Set<string>>(new Set());
    const [aplicando, setAplicando] = useState<string | null>(null);
    const [encargos, setEncargos] = useState<RegistroEncargo[] | null>(null);
    // Id del encargo cuyo panel ProtoGenesis está abierto (PG1013I): uno a la vez.
    const [panelAbierto, setPanelAbierto] = useState<string | null>(null);
    const puertos = useMemo(() => puertosDelOs(), []);

    useEffect(() => {
        void misEntidades().then((r) => {
            if (!r.ok) return setError(r.motivo);
            setLista(r.lista);
            const inicial = r.lista.find((e) => e.id === entidadInicial || e.slug === entidadInicial) ?? r.lista[0];
            if (inicial) setElegida(inicial.id);
        });
    }, [entidadInicial]);

    const entidad = lista?.find((e) => e.id === elegida) ?? null;
    const ambito: Ambito | null = useMemo(() => (entidad ? { tipo: "entidad", entidad: { tipo: entidad.tipo, id: entidad.id, slug: entidad.slug, nombre: entidad.nombre } } : null), [entidad]);

    // La decisión del resultado de cada encargo (§2.7): en entidad manda su gobierno,
    // y lo que toca fuera de la molécula se convierte en borrador para MetaGenesis (§4).
    const decisionPara = useCallback(
        (registro: RegistroEncargo): { modo: string; motivo: string; borrador: { id: string; titulo: string } | null } => {
            const falta: Falta | null = faltaDePlan(registro.plan);
            const d = decidirResultado({
                ambito: registro.encargo.ambito,
                esDueno: entidad?.dueña ?? false,
                rol: entidad?.dueña ? "owner" : entidad?.rol ?? null,
                democratico: modo?.democratico ?? false,
                tocaFueraDeLaMolecula: falta !== null,
            });
            return { modo: d.modo, motivo: d.motivo, borrador: falta ? propuestaMetaGenesis(registro.encargo, falta) : null };
        },
        [entidad, modo],
    );

    const cargarPropuestas = useCallback(async () => {
        if (!entidad || !ambito) return;
        const [r, h] = await Promise.all([propuestasDe(entidad), leerHistorial(ambito)]);
        if (r.ok) setPropuestas(r.lista);
        setAplicadas(new Set(h.entradas.filter((x) => x.estado === "aplicada" && x.propuestaId).map((x) => x.propuestaId as string)));
    }, [entidad, ambito]);

    useEffect(() => {
        if (!entidad) return;
        setModo(null);
        void modoDe(entidad).then(setModo);
        void cargarPropuestas();
        // Los encargos de la Protomolécula de ESTA entidad (PG1013I): viven en grupo, con su entidadId.
        // El modo de gobierno y el rol se cargan más abajo y manda `decisionPara`.
        const almacen = almacenNavegador();
        if (almacen) {
            const lista = cargarEncargos(almacen).filter(
                (r) => r.encargo.ambito === "grupo" && (r.encargo.entidadId === entidad.id || r.encargo.moleculaId === entidad.id),
            );
            setEncargos(lista);
        } else {
            setEncargos([]); // No access to storage or no entidad
        }
    }, [entidad, cargarPropuestas]);

    const cargarContexto = useCallback(async () => {
        if (!entidad) return { contexto: {} };
        const l = await puertos.entidad.leer(entidad.tipo, entidad.slug);
        const descripcion = l.ok && typeof l.valores.description === "string" ? l.valores.description : undefined;
        return { contexto: { entidad: { nombre: entidad.nombre, tipo: entidad.tipo, descripcion } } };
    }, [entidad, puertos]);

    // Guardar asignaciones: jerárquico aplica (persistencia local del ámbito); democrático crea propuesta.
    const guardarAsignacionesEntidad = useCallback(
        async (filas: FilaPanel[]) => {
            if (!entidad || !ambito) return;
            const modoAplicar = decidirAplicacion(ambito, entidad.rango, modo?.democratico ?? false).modo;
            if (modoAplicar === "proponer") {
                const r = await createProposal({
                    scope: entidad.tipo === "grupo" ? "group" : "page",
                    scopeRef: entidad.slug,
                    title: `PoliGenesis · Asignaciones por papel y director de ${entidad.nombre}`.slice(0, 160),
                    description: [
                        "Motivo: la entidad decide en democracia quién sirve a cada papel y director.",
                        "La cadena propuesta por cada rol se guarda dentro del comando; si se aprueba, quien gestiona la aplica.",
                    ].join("\n"),
                    kind: "decision",
                    command: {
                        type: "custom",
                        payload: { label: "Asignaciones por papel y director", spec: JSON.stringify(filas), origen: "genesis-asignaciones", entidad_id: entidad.id },
                    },
                });
                if (r.ok && r.id) {
                    toast.success("Propuesta de asignaciones creada: la entidad la vota en Decisiones.");
                    void cargarPropuestas();
                } else {
                    toast.error(r.error ?? "No se pudo crear la propuesta.");
                }
                return;
            }
            guardarAsignaciones(entidad.id, filas);
            toast.success("Asignaciones del ámbito guardadas.");
        },
        [entidad, ambito, modo, cargarPropuestas],
    );

    const aplicarAprobada = async (p: PropuestaGenesis) => {
        if (!p.op || !ambito) return;
        setAplicando(p.id);
        try {
            const r = await aplicarOperacion(p.op, ambito, puertos);
            if (!r.ok) {
                toast.error(r.motivo);
                return;
            }
            await anotar({ ...r.entrada, propuestaId: p.id, resultado: `${r.resultado} (propuesta aprobada)` });
            toast.success("Aplicado lo que aprobó la entidad.");
            await cargarPropuestas();
        } finally {
            setAplicando(null);
        }
    };

    if (error) return <p className="rounded-xl border border-white/10 p-3 text-sm text-white/70">{error}</p>;
    if (!lista)
        return (
            <p className="flex items-center gap-2 text-xs text-white/50">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Buscando los grupos y páginas que gestionas…
            </p>
        );
    if (lista.length === 0)
        return (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-white/70" data-testid="poligenesis-vacio">
                <p>No gestionas ningún grupo ni página todavía (hace falta ser la cuenta dueña o tener rol de colaboración o de gestión).</p>
                <Link href="/hub" className="inline-flex cursor-pointer items-center gap-1 text-emerald-300 hover:underline">
                    Ir al Hub de comunidades <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </Link>
            </div>
        );

    const decision = ambito && modo ? decidirAplicacion(ambito, entidad?.rango ?? 0, modo.democratico) : null;
    const enVotacion = propuestas.filter((p) => p.estado === "open");
    const aprobadas = propuestas.filter((p) => propuestaAprobada(p.estado) && !aplicadas.has(p.id));

    return (
        <section className="space-y-4" data-testid="poligenesis">
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-cyan-400/20 bg-cyan-500/[0.05] p-3">
                <Users2 className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
                <label htmlFor="poligenesis-entidad" className="text-xs text-white/70">
                    Entidad
                </label>
                <select
                    id="poligenesis-entidad"
                    className="min-w-0 flex-1 cursor-pointer rounded-lg border border-white/15 bg-black/30 p-2 text-sm sm:max-w-xs"
                    value={elegida}
                    onChange={(e) => setElegida(e.target.value)}
                >
                    {lista.map((e) => (
                        <option key={e.id} value={e.id}>
                            {e.nombre} · {e.tipo === "grupo" ? "grupo" : "página"} · {e.dueña ? "dueña" : e.rol}
                        </option>
                    ))}
                </select>
                {entidad ? (
                    <span className="flex items-center gap-1 text-[11px] text-white/55">
                        <Landmark className="h-3.5 w-3.5" aria-hidden />
                        {modo ? (modo.democratico ? `democrática${modo.explicito ? "" : " (por defecto del OS)"}` : "jerárquica") : "comprobando modo…"}
                    </span>
                ) : null}
            </div>

            {ambito && decision ? (
                <PanelOperaciones
                    key={ambito.tipo === "entidad" ? `operaciones-${ambito.entidad.id}` : "operaciones-x"}
                    ambito={ambito}
                    modo={decision.modo}
                    motivoModo={decision.motivo}
                    puertos={puertos}
                    cargarContexto={cargarContexto}
                    onProponer={(op) => (entidad ? proponer(entidad, op) : Promise.resolve({ ok: false as const, motivo: "Elige una entidad." }))}
                    puedeGestionar={(entidad?.rango ?? 0) >= 3}
                    sugerencias={SUGERENCIAS}
                />
            ) : (
                <p className="flex items-center gap-2 text-xs text-white/50">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Comprobando tu rol y el modo de gobierno…
                </p>
            )}

            {ambito?.tipo === "entidad" && decision && decision.modo !== "sin-permiso" ? (
                <SeccionAsignacionesGenesis
                    key={`asignaciones-${ambito.entidad.id}`}
                    ambito={ambito.entidad.id}
                    titulo="Conectar · asignaciones del ámbito"
                    modo={decision.modo}
                    onGuardar={(filas) => void guardarAsignacionesEntidad(filas)}
                />
            ) : null}

            {ambito?.tipo === "entidad" && entidad ? (
                <>
                    <BotsEntidad key={`bots-${ambito.entidad.id}`} entidad={ambito.entidad} rol={entidad.dueña ? "dueno" : entidad.rango >= 3 ? "admin" : entidad.rango >= 2 ? "miembro" : "observador"} />
                    <HerramientasDisenoPoliGenesis key={`herramientas-${ambito.entidad.id}`} />
                </>
            ) : null}

            {enVotacion.length + aprobadas.length > 0 ? (
                <section className="space-y-2" aria-label="Propuestas de PoliGenesis">
                    <div className="flex items-center gap-2">
                        <Vote className="h-4 w-4 text-cyan-300" aria-hidden />
                        <h3 className="text-sm font-semibold text-white/85">Propuestas de esta entidad</h3>
                        <Button variant="ghost" size="sm" className="ml-auto h-7 cursor-pointer gap-1 text-xs" onClick={() => void cargarPropuestas()}>
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Actualizar
                        </Button>
                    </div>
                    <ul className="space-y-1.5">
                        {[...aprobadas, ...enVotacion].map((p) => (
                            <li key={p.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm text-white/90">{p.titulo}</span>
                                    <span className="block text-[11px] text-white/45">
                                        {propuestaAprobada(p.estado) ? "aprobada, falta aplicarla" : "en votación"}
                                        {p.problema ? ` · ya no se puede aplicar: ${p.problema}` : ""}
                                    </span>
                                </span>
                                <Link href={`/decisiones?p=${p.id}`} className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-cyan-200 hover:underline">
                                    Ver votación <ExternalLink className="h-3 w-3" aria-hidden />
                                </Link>
                                {propuestaAprobada(p.estado) && p.op && (entidad?.rango ?? 0) >= 3 ? (
                                    <Button size="sm" className="h-7 cursor-pointer gap-1 text-xs" disabled={aplicando !== null} onClick={() => void aplicarAprobada(p)}>
                                        {aplicando === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />}
                                        Aplicar lo aprobado
                                    </Button>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                </section>
            ) : null}
            {/* Sección de encargos de ProtoGenesis de esta entidad (PG1013I) */}
            {encargos !== null && (
                <section id="protoGenesis-encargos" aria-label="Encargos de ProtoGenesis para esta entidad">
                    <h2 className="text-base font-semibold">ProtoGenesis de esta entidad</h2>
                    <p className="mt-0.5 text-[11px] text-white/55">
                        La génesis de cada creación: un director, varios agentes a la vez y tu decisión al final.
                    </p>
                    {entidad ? (
                        /* El gobierno de la Protomolécula de la entidad YA existe (Ola 1026P): se monta con su contexto, no se copia. */
                        <div className="mt-2">
                            <GobiernoProtoResumen contexto={{ ruta: `/${entidad.tipo === "pagina" ? "pagina" : "grupo"}/${entidad.slug}`, entidad: { tipo: entidad.tipo, id: entidad.id, nombre: entidad.nombre }, gobernadaPor: { tipo: entidad.tipo, id: entidad.id, nombre: entidad.nombre }, ambito: "grupo" }} />
                        </div>
                    ) : null}
                    {encargos.length === 0 ? (
                        <p className="mt-2 text-[11px] text-white/60">
                            Aún no hay encargos para esta entidad.
                        </p>
                    ) : (
                        <ul className="mt-2 space-y-1">
                    {encargos.map((registro) => {
                        const decision = decisionPara(registro);
                        return (
                            <li key={registro.encargo.id} className="w-full rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5 text-xs text-white/80">
                                <div className="flex items-center gap-2">
                                    <div className="min-w-0 flex-1">
                                        <span className="block truncate">{registro.encargo.intencion}</span>
                                        {registro.plan ? (
                                            <span className="text-[10px] text-white/45">Con plan: {registro.plan.pasos.length} pasos</span>
                                        ) : (
                                            <span className="text-[10px] text-white/45">Sin plan</span>
                                        )}
                                        {/* Quién decide el resultado aquí: el gobierno de la entidad (§2.7). */}
                                        <span className="block truncate text-[10px] text-cyan-200/70">{decision.motivo}</span>
                                        {decision.modo === "proponer-metagenesis" && decision.borrador ? (
                                            <span className="block truncate text-[10px] text-amber-200/80">
                                                Borrador para MetaGenesis: {decision.borrador.id} — {decision.borrador.titulo}
                                            </span>
                                        ) : null}
                                    </div>
                                    <span className="shrink-0 text-[10px] text-white/45">
                                        {registro.actualizadoEn ? new Date(registro.actualizadoEn).toLocaleString() : ""}
                                    </span>
                                    {/* Acceso al panel: con el rol y el modo de gobierno que ya conoce este archivo. */}
                                    <button
                                        type="button"
                                        onClick={() => setPanelAbierto(panelAbierto === registro.encargo.id ? null : registro.encargo.id)}
                                        className="shrink-0 cursor-pointer rounded-lg border border-cyan-300/30 px-2 py-1 text-[10px] text-cyan-200 transition-colors duration-200 hover:bg-cyan-500/10"
                                    >
                                        {panelAbierto === registro.encargo.id ? "Cerrar panel" : "Abrir panel"}
                                    </button>
                                </div>
                                {panelAbierto === registro.encargo.id ? (
                                    <div className="mt-2 border-t border-white/10 pt-2">
                                        <PanelProtoGenesis
                                            moleculaId={registro.encargo.moleculaId}
                                            ambito={registro.encargo.ambito}
                                            rol={entidad?.dueña ? "owner" : entidad?.rol ?? null}
                                            democratico={modo?.democratico ?? false}
                                            esDueno={entidad?.dueña ?? false}
                                            plan={registro.plan}
                                            estados={registro.estados}
                                            asignaciones={registro.asignaciones}
                                        />
                                    </div>
                                ) : null}
                            </li>
                        );
                    })}
                        </ul>
                    )}
                </section>
            )}

            {entidad && (
                <section aria-label="Actualizaciones de la entidad" className="space-y-2">
                    <ActualizacionesPoliGenesisDinamico
                        entidad={{ tipo: entidad.tipo, slug: entidad.slug, nombre: entidad.nombre }}
                        democratico={modo?.democratico ?? false}
                        puedeGestionar={decidirAplicacion({ tipo: "entidad", entidad: { tipo: entidad.tipo, id: entidad.id, slug: entidad.slug, nombre: entidad.nombre } }, entidad.rango, modo?.democratico ?? false).modo !== "sin-permiso"}
                    />
                </section>
            )}
        </section>
    );
}
