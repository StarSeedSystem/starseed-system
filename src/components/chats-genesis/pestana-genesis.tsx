"use client";

/**
 * Astraura › Chat › Genesis (GEN1113D · 2026-11-13, contrato architecture/astraura-chats-genesis.md §2.3)
 * ─────────────────────────────────────────────────────────────────────────────
 * La pestaña donde se leen y escriben, desde cualquier aparato de la cuenta, el chat de dirección de
 * MetaGenesis y los tres Puentes de Telegram, y donde aparecen los chats llevados a Genesis y a
 * PoliGenesis. A la izquierda la lista (en móvil, un botón que abre la lista completa); a la
 * derecha el hilo elegido con su cabecera y su cuadro de texto.
 *
 * Quién ve qué sale de `miAccesoMetaGenesis()` (comodidad: la puerta vuelve a decidirlo todo).
 * Los mensajes van por la puerta del A1 (`cliente`), nunca por Supabase.
 *
 * GEN1114F: aquí se leen, una vez para toda la pestaña, el catálogo de nombres de la Mac (`canon`) y la
 * clave de este aparato, y se pasan a los hilos: de ahí salen el nombre que se ve y se firma, y si se
 * puede escribir. Sin catálogo se dice desde cuándo falta; los nombres quedan como provisionales.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { Bot, ExternalLink, MessageSquare, Users2 } from "lucide-react";

import { miAccesoMetaGenesis } from "@/lib/metagenesis/accesos";
import { misEntidades } from "@/lib/genesis/entidades";
import { crearClienteChatsGenesis, type ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import { crearClienteCanon, leerCopiaCanon, type CatalogoCanon } from "@/lib/chats-genesis/canon";
import { consultarEmparejamiento, crearClienteAparatos, type ClienteAparatos } from "@/lib/chats-genesis/emparejar";
import { aparatoLocal, type AparatoLocal } from "@/lib/chats-genesis/firma-aparato";
import type { PrefsChatsGenesis, PuenteTelegram, VinculoChat } from "@/lib/chats-genesis/tipos";
import { conMetaGenesisInicial, guardarPrefsChatsGenesis, leerCopiaLocalChatsGenesis, leerPrefsChatsGenesis } from "@/lib/chats-genesis/vinculos";
import {
    claveDeFuente,
    fuentesLegibles,
    fusionarMensajes,
    type FuenteCrossMedia,
    type MensajeUnificado,
} from "@/lib/chats-genesis/hilo-unificado";
import { canalesEspecializadosOrdenados, canalPorPuenteAstraura } from "@/lib/mando/canales-especializados";
import { estadoAgenteGenesis } from "@/components/messaging/conexiones-genesis";
import { cn } from "@/lib/utils";
import { nombreDeChat } from "@/lib/chats-genesis/canon";

import { momentoTexto } from "./cabecera-espejo";
import { HiloDireccion } from "./hilo-direccion";
import { HiloPuente } from "./hilo-puente";
import { GenesisChatView } from "./genesis-chat-view";
import { GenesisPersonal } from "./genesis-personal";
import { PoliGenesisPanel } from "./poligenesis-panel";
import { alClicMetaGenesis, abrirMetaGenesis } from "@/lib/metagenesis/abrir-ventana";
import {
    ID_AGENTE_GENESIS,
    ID_DIRECCION,
    ID_GENESIS_INICIO,
    ID_POLIGENESIS_INICIO,
    ID_METAGENESIS_CONSOLA,
    ListaChatsGenesis,
    TEXTO_FASE_2,
    entradasDeLista,
    idDeEntradaVinculo,
    type AccesoMeta,
    type EntidadLista,
} from "./lista-chats-genesis";

const CLAVE_SELECCION = "starseed.genesis.chats.seleccion.v1";

function leerSeleccion(): string | null {
    try { return typeof window === "undefined" ? null : window.localStorage.getItem(CLAVE_SELECCION); } catch { return null; }
}

function guardarSeleccion(id: string): void {
    try { window.localStorage.setItem(CLAVE_SELECCION, id); } catch { /* solo en memoria */ }
}

export interface PestanaGenesisProps {
    /** Cliente de la puerta del A1; sin él se crea el de la app. Las pruebas pasan uno falso. */
    cliente?: ClienteChatsGenesis;
    /** GEN1114F · pruebas: el cliente del catálogo y el de emparejar (por defecto, los de la app). */
    clienteCanon?: ReturnType<typeof crearClienteCanon>;
    clienteAparatos?: ClienteAparatos;
}

/** Cada cuánto se vuelve a pedir el catálogo mientras la pestaña está abierta. */
const CATALOGO_CADA_MS = 10 * 60_000;

/** Lee el catálogo de la Mac (por la puerta) y dice, si falta, por qué y desde cuándo (§10). */
function useCatalogo(miembro: boolean, clienteCanon?: ReturnType<typeof crearClienteCanon>) {
    const [catalogo, setCatalogo] = useState<CatalogoCanon | null>(() => leerCopiaCanon()?.catalogo ?? null);
    const [aviso, setAviso] = useState<string | null>(null);
    const fallaDesde = useRef<number | null>(null);
    useEffect(() => {
        if (!miembro) return;
        const cli = clienteCanon ?? crearClienteCanon();
        const ctl = new AbortController();
        const leer = async () => {
            const r = await cli.leer(ctl.signal).catch(() => ({ ok: false as const, estado: 0, error: "La puerta de datos del A1 no responde", copia: null }));
            if (ctl.signal.aborted) return;
            if (r.ok) {
                fallaDesde.current = null;
                setCatalogo(r.catalogo);
                setAviso(r.catalogo ? null : "La Mac aún no ha publicado el catálogo de nombres: los nombres son provisionales.");
                return;
            }
            if (fallaDesde.current === null) fallaDesde.current = Date.now();
            const desde = momentoTexto(fallaDesde.current, Date.now());
            setCatalogo(r.copia);
            setAviso(r.copia
                ? `Nombres de la copia guardada en este aparato: no se pudo leer el catálogo de la Mac desde ${desde} (${r.error}).`
                : `Sin catálogo de la Mac desde ${desde} (${r.error}): los nombres son provisionales.`);
        };
        void leer();
        const id = window.setInterval(() => void leer(), CATALOGO_CADA_MS);
        return () => { ctl.abort(); window.clearInterval(id); };
    }, [miembro, clienteCanon]);
    return { catalogo, aviso };
}

/** La clave de este aparato: undefined mientras se lee; después, la que haya (o null). */
function useAparato(miembro: boolean, clienteAparatos?: ClienteAparatos) {
    const [aparato, setAparato] = useState<AparatoLocal | null | undefined>(undefined);
    useEffect(() => {
        if (!miembro) return;
        let vivo = true;
        void (async () => {
            const a = await aparatoLocal().catch(() => null);
            if (!vivo) return;
            setAparato(a);
            // La puerta dice si la Mac lo emparejó, con qué nivel o si lo retiró (solo informa).
            if (a && a.estado !== "sin-emparejar") {
                const nuevo = await consultarEmparejamiento(clienteAparatos ?? crearClienteAparatos()).catch(() => null);
                if (vivo && nuevo) setAparato(nuevo);
            }
        })();
        return () => { vivo = false; };
    }, [miembro, clienteAparatos]);
    return [aparato, setAparato] as const;
}

/** Nombre corto de cada fuente en el hilo único (el mismo en las tres superficies). */
const ETIQUETA_FUENTE: Record<FuenteCrossMedia, string> = {
    direccion: "Dirección",
    "hermes-avisos": "Hermes",
    peticiones: "Peticiones",
    "avisos-directores": "Avisos",
};

/**
 * El hilo único cross-media (GEN1113 §10): lee de una vez las cuatro fuentes del espejo de la
 * puerta y las funde por `id` y hora. Los puentes A y B son solo de un dueño (§4.2), así que un
 * desarrollador ve únicamente Dirección y Avisos. No escribe: para eso está el hilo de cada
 * fuente, con su chat firmado.
 */
function HiloUnificadoPanel({ cliente, esDueno }: { cliente: ClienteChatsGenesis; esDueno: boolean }) {
    const [mensajes, setMensajes] = useState<MensajeUnificado[]>([]);
    const [cargando, setCargando] = useState(true);
    const [fallo, setFallo] = useState<string | null>(null);
    const [filtro, setFiltro] = useState<FuenteCrossMedia | "todas">("todas");

    const cargar = useCallback(async () => {
        setCargando(true);
        const respuestas = await Promise.all(fuentesLegibles(esDueno).map((f) => cliente.feed({ fuente: claveDeFuente(f) })));
        const listas = respuestas.flatMap((r) => (r.ok ? [r.registros] : []));
        setMensajes(fusionarMensajes(listas));
        setFallo(listas.length === 0 ? "La puerta de datos del A1 no responde: no hay copia que mostrar." : null);
        setCargando(false);
    }, [cliente, esDueno]);

    useEffect(() => { void cargar(); }, [cargar]);

    const visibles = useMemo(
        () => (filtro === "todas" ? mensajes : mensajes.filter((m) => m.fuente === filtro)),
        [mensajes, filtro],
    );

    return (
        <section aria-label="Hilo único de dirección" data-testid="hilo-unico" className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px]">
                <span className="font-medium text-white/60">Fuente:</span>
                <button type="button" aria-pressed={filtro === "todas"} onClick={() => setFiltro("todas")} className={cn("cursor-pointer rounded-md border px-2 py-0.5 transition-colors", filtro === "todas" ? "border-emerald-400/60 bg-emerald-500/20 text-white" : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white")}>Todas</button>
                {fuentesLegibles(esDueno).map((f) => (
                    <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={cn("cursor-pointer rounded-md border px-2 py-0.5 transition-colors", filtro === f ? "border-emerald-400/60 bg-emerald-500/20 text-white" : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white")}>{ETIQUETA_FUENTE[f]}</button>
                ))}
                <button type="button" onClick={() => void cargar()} disabled={cargando} className="ml-auto cursor-pointer rounded-md border border-white/15 px-2 py-0.5 text-white/70 hover:bg-white/10 disabled:opacity-40">Actualizar</button>
            </div>
            {fallo ? <p role="status" data-testid="hilo-unico-fallo" className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[12px] leading-snug text-amber-100">{fallo}</p> : null}
            <div role="log" aria-label="Mensajes del hilo único" className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-xl border border-white/5 bg-black/20 p-2">
                {cargando ? (
                    <p role="status" className="p-2 text-[12px] text-white/50">Leyendo la copia de las cuatro fuentes…</p>
                ) : visibles.length === 0 ? (
                    <p data-testid="hilo-unico-vacio" className="p-2 text-[12px] text-white/50">Sin mensajes en esta fuente.</p>
                ) : (
                    <div className="mt-auto flex flex-col gap-2">
                        {visibles.map((m) => (
                            <article key={m.id} data-testid="mensaje-unificado" className={cn("rounded-xl border p-3 text-xs", m.esDeAlex ? "ml-auto max-w-[92%] border-cyan-400/30 bg-cyan-500/10 sm:max-w-[85%]" : "mr-auto max-w-[92%] border-violet-500/20 bg-zinc-900/70 sm:max-w-[85%]")}>
                                <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                    <span className={cn("font-semibold", m.esDeAlex ? "text-cyan-200" : "text-violet-200")}>{m.esDeAlex ? "Tú" : m.origen}</span>
                                    <span data-testid="fuente-badge" className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[10px] text-white/70">{ETIQUETA_FUENTE[m.fuente]}</span>
                                    {m.tipoUnificado !== "mensaje" ? <span className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-100">{m.tipoUnificado}</span> : null}
                                    <span className="ml-auto text-[10px] text-white/40">{momentoTexto(Date.parse(m.t), Date.now())}</span>
                                </header>
                                <p className="mt-2 whitespace-pre-line break-words text-white/90 [overflow-wrap:anywhere]">{m.texto}</p>
                            </article>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}

export function PestanaGenesis({ cliente, clienteCanon, clienteAparatos }: PestanaGenesisProps) {
    const puerta = useMemo(() => cliente ?? crearClienteChatsGenesis(), [cliente]);
    const [acceso, setAcceso] = useState<AccesoMeta | null>(null);
    const [comprobando, setComprobando] = useState(true);
    const [vueltaAcceso, setVueltaAcceso] = useState(0);
    const [entidades, setEntidades] = useState<EntidadLista[]>([]);
    const [prefs, setPrefs] = useState<PrefsChatsGenesis>(() => leerCopiaLocalChatsGenesis());
    const [prefsLeidas, setPrefsLeidas] = useState(false);
    const [elegida, setElegida] = useState<string | null>(leerSeleccion);
    // GEN1113 §10 · el hilo único: una vista que funde las cuatro fuentes; apagada por defecto.
    const [unificado, setUnificado] = useState(false);
    const primeraEscritura = useRef(false);
    const [avisoPrefs, setAvisoPrefs] = useState<string | null>(null);

    useEffect(() => {
        let vivo = true;
        setComprobando(true);
        void miAccesoMetaGenesis().then((a) => {
            if (!vivo) return;
            setAcceso(a);
            setComprobando(false);
        });
        return () => { vivo = false; };
    }, [vueltaAcceso]);

    useEffect(() => {
        let vivo = true;
        void misEntidades().then((r) => {
            if (vivo && r.ok) setEntidades(r.lista.map((e) => ({ id: e.id, nombre: e.nombre, tipo: e.tipo === "grupo" ? "grupo" : "pagina", rango: e.rango })));
        }).catch(() => { /* sin entidades: el grupo PoliGenesis lo dice */ });
        void leerPrefsChatsGenesis().then((p) => {
            if (!vivo) return;
            setPrefs(p);
            setPrefsLeidas(true);
        });
        return () => { vivo = false; };
    }, []);

    // §3.3: la primera vez que un miembro abre la pestaña se activa su conexión a MetaGenesis (una escritura).
    useEffect(() => {
        if (!prefsLeidas || !acceso?.miembro || prefs.conexiones.metagenesis || primeraEscritura.current) return;
        primeraEscritura.current = true;
        const nuevas = conMetaGenesisInicial(prefs);
        setPrefs(nuevas);
        // GEN1113INT: `guardarPrefsChatsGenesis` lanza si la cuenta no guardó: se dice (queda en la copia
        // local de este aparato y se vuelve a intentar la próxima vez que se abra la pestaña).
        void guardarPrefsChatsGenesis(nuevas).then(
            () => setAvisoPrefs(null),
            () => setAvisoPrefs("No se pudo guardar en tu cuenta la conexión a MetaGenesis; queda en este aparato y se reintenta al volver a abrir Genesis."),
        );
    }, [prefsLeidas, acceso, prefs]);

    const miembro = acceso?.miembro === true;
    const { catalogo, aviso: avisoCatalogo } = useCatalogo(miembro, clienteCanon);
    const [aparato, setAparato] = useAparato(miembro, clienteAparatos);
    const entradas = useMemo(() => entradasDeLista(acceso, entidades, prefs.vinculos, catalogo), [acceso, entidades, prefs.vinculos, catalogo]);
    const porDefecto = acceso?.miembro ? ID_DIRECCION : ID_AGENTE_GENESIS;
    const valor = elegida && entradas.some((e) => e.id === elegida) ? elegida : porDefecto;

    // GEN1217A: al elegir MetaGenesis, abre en ventana nueva y no cambia la selección
    useEffect(() => {
        if (valor === ID_METAGENESIS_CONSOLA && acceso?.miembro) {
            void abrirMetaGenesis("/metagenesis");
            const anterior = leerSeleccion();
            if (anterior && anterior !== ID_METAGENESIS_CONSOLA) {
                setElegida(anterior);
                guardarSeleccion(anterior);
            } else {
                setElegida(porDefecto);
                guardarSeleccion(porDefecto);
            }
        }
    }, [valor, acceso?.miembro, porDefecto]);
    const elegir = useCallback((id: string) => {
        setElegida(id);
        guardarSeleccion(id);
    }, []);

    return (
        <div data-testid="pestana-genesis" className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col gap-3 box-border lg:flex-row">
            <ListaChatsGenesis
                acceso={acceso}
                comprobandoAcceso={comprobando}
                entidades={entidades}
                vinculos={prefs.vinculos}
                valor={valor}
                onElegir={elegir}
                onReintentarAcceso={() => setVueltaAcceso((v) => v + 1)}
                catalogo={catalogo}
                avisoCatalogo={avisoCatalogo}
            />
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 rounded-xl border border-white/10 bg-background/50 p-2 shadow-sm sm:p-3">
                {acceso?.miembro ? (
                    <div
                        role="group"
                        aria-label="Canales especializados de dirección"
                        data-testid="barra-canales-especializados"
                        className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px]"
                    >
                        <span className="font-medium text-white/60">Canales:</span>
                        {canalesEspecializadosOrdenados().map((c) => {
                            if (c.puenteAstraura !== "genesis" && !acceso.dueno) return null;
                            const idDestino =
                                c.puenteAstraura === "genesis"
                                    ? ID_DIRECCION
                                    : `puente:${c.puenteAstraura}`;
                            const activo = valor === idDestino;
                            return (
                                <button
                                    key={c.id}
                                    type="button"
                                    aria-pressed={activo}
                                    onClick={() => elegir(idDestino)}
                                    title={c.descripcion}
                                    className={cn(
                                        "cursor-pointer rounded-md border px-2 py-0.5 transition-colors",
                                        activo
                                            ? "border-violet-400/60 bg-violet-500/20 text-white"
                                            : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white",
                                    )}
                                >
                                    {c.nombreCorto} · {c.botTelegram}
                                </button>
                            );
                        })}
                        <button
                            type="button"
                            aria-pressed={unificado}
                            data-testid="boton-hilo-unico"
                            onClick={() => setUnificado((v) => !v)}
                            className={cn(
                                "cursor-pointer rounded-md border px-2 py-0.5 transition-colors",
                                unificado
                                    ? "border-emerald-400/60 bg-emerald-500/20 text-white"
                                    : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white",
                            )}
                        >
                            Hilo único
                        </button>
                    </div>
                ) : null}
                {avisoPrefs ? (
                    <p role="status" data-testid="aviso-prefs" className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[12px] leading-snug text-amber-100">{avisoPrefs}</p>
                ) : null}
                {unificado && acceso?.miembro ? (
                    <HiloUnificadoPanel cliente={puerta} esDueno={acceso.dueno} />
                ) : (
                    <Panel valor={valor} cliente={puerta} acceso={acceso} comprobando={comprobando} prefs={prefs} prefsLeidas={prefsLeidas} entidades={entidades} onElegir={elegir} catalogo={catalogo} aparato={aparato} onAparato={setAparato} />
                )}
            </div>
        </div>
    );
}

function Panel({ valor, cliente, acceso, comprobando, prefs, prefsLeidas, entidades, onElegir, catalogo, aparato, onAparato }: {
    valor: string;
    cliente: ClienteChatsGenesis;
    acceso: AccesoMeta | null;
    comprobando: boolean;
    prefs: PrefsChatsGenesis;
    prefsLeidas: boolean;
    entidades: EntidadLista[];
    onElegir: (id: string) => void;
    catalogo: CatalogoCanon | null;
    aparato: AparatoLocal | null | undefined;
    onAparato: (a: AparatoLocal | null) => void;
}) {
    if (comprobando && !valor.startsWith("v:") && !valor.startsWith("poli:")) {
        return <p role="status" className="p-3 text-[12px] text-white/50">Comprobando tu acceso a MetaGenesis…</p>;
    }
    if (valor === ID_DIRECCION && acceso?.miembro) {
        const perfilCanal = canalPorPuenteAstraura("genesis");
        return (
            <HiloDireccion
                key="direccion"
                cliente={cliente}
                esDueno={acceso.dueno}
                aparato={aparato}
                catalogo={catalogo}
                onAparato={onAparato}
            />
        );
    }
    if (valor.startsWith("puente:") && acceso?.miembro) {
        const puente = valor.slice(7) as PuenteTelegram;
        return (
            <HiloPuente
                key={valor}
                cliente={cliente}
                puente={puente}
                esDueno={acceso.dueno}
                aparato={aparato}
                catalogo={catalogo}
                onAparato={onAparato}
            />
        );
    }
    if (valor.startsWith("v:")) {
        const v = prefs.vinculos.find((x) => idDeEntradaVinculo(x) === valor);
        if (v) return <PanelVinculo vinculo={v} />;
    }
    if (valor === ID_POLIGENESIS_INICIO) {
        const primera = entidades.find((e) => e.rango >= 2);
        if (primera) {
            return <PoliGenesisPanel entidad={primera} vinculos={prefs.vinculos.filter((x) => x.nivel === "poligenesis" && x.entidad === primera.id && x.en.includes("genesis"))} onElegir={onElegir} onCrearChat={() => {}} />;
        }
        return (
            <section className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2 sm:p-4">
                <header className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]" aria-hidden="true">
                        <Users2 className="size-5 text-fuchsia-300" />
                    </span>
                    <h2 className="text-base font-semibold text-white">PoliGenesis</h2>
                </header>
                <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 text-center px-4">
                    <div className="grid size-16 place-items-center rounded-xl border border-white/10 bg-white/[0.03]" aria-hidden="true">
                        <Users2 className="size-8 text-white/30" />
                    </div>
                    <div className="max-w-sm space-y-2">
                        <h3 className="text-lg font-semibold text-white">No gestionas ningún grupo ni página</h3>
                        <p className="text-[13px] leading-relaxed text-white/60">
                            Hace falta ser la cuenta dueña o tener rol de colaboración o de gestión.
                        </p>
                    </div>
                    <Link href="/hub" className="inline-flex cursor-pointer items-center gap-1 text-emerald-300 hover:underline">
                        Ir al Hub de comunidades <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                    </Link>
                </div>
            </section>
        );
    }
    if (valor.startsWith("poli:")) {
        const e = entidades.find((x) => `poli:${x.id}` === valor);
        if (e) return <PoliGenesisPanel entidad={e} vinculos={prefs.vinculos.filter((x) => x.nivel === "poligenesis" && x.entidad === e.id && x.en.includes("genesis"))} onElegir={onElegir} onCrearChat={() => {}} />;
    }
    return <GenesisPersonal conexion={prefs.conexiones.genesis} leida={prefsLeidas} />;
}

// ── Paneles sin hilo propio en la fase 1 ─────────────────────────────────────

function Tarjeta({ icono: Icono, acento, titulo, children }: { icono: typeof Bot; acento: string; titulo: string; children: ReactNode }) {
    return (
        <section aria-label={titulo} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 sm:p-2">
            <header className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                    <Icono className={cn("size-4", acento)} />
                </span>
                <h2 className="min-w-0 break-words text-sm font-semibold text-white">{titulo}</h2>
            </header>
            {children}
        </section>
    );
}

function Enlace({ href, children }: { href: string; children: ReactNode }) {
    return (
        <Link href={href} onClick={(e) => alClicMetaGenesis(e, href)} className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">
            <ExternalLink className="size-3.5" aria-hidden /> {children}
        </Link>
    );
}

/**
 * GEN1114F: lo que se dice de la conexión es EXACTAMENTE lo de Conexiones de chat (`estadoAgenteGenesis`,
 * la misma función y las mismas preferencias), con un enlace a la tarjeta donde se cambia.
 */
function PanelAgente({ conexion, leida }: { conexion: { activo: boolean; memoria: boolean } | undefined; leida: boolean }) {
    const historia = estadoAgenteGenesis(conexion);
    return (
        <Tarjeta icono={Bot} acento="text-emerald-300" titulo="Agente de Mi Genesis">
            <p className="max-w-prose text-[13px] leading-relaxed text-white/70">
                Propone cambios de tu cuenta como operaciones tipadas: siempre con vista previa, se aplican con dos toques y se pueden deshacer. Nunca ejecuta órdenes ni toca código.
            </p>
            <p className="max-w-prose text-[12px] leading-relaxed text-white/50">Hoy se usa desde Mi Genesis. {TEXTO_FASE_2}</p>
            {leida ? (
                <p data-testid="estado-agente-genesis" className={cn("max-w-prose rounded-lg border px-3 py-2 text-[12px] leading-relaxed", historia.activo ? "border-emerald-400/25 bg-emerald-500/[0.07] text-emerald-100" : "border-white/10 bg-white/[0.03] text-white/70")}>
                    {historia.texto}
                </p>
            ) : (
                <p role="status" className="text-[12px] text-white/45">Leyendo tu conexión en Conexiones de chat…</p>
            )}
            <div className="flex flex-wrap gap-2">
                <Enlace href="/genesis?nivel=mi">Abrir Mi Genesis</Enlace>
                <Enlace href="/agent?tab=conexiones-chat&foco=genesis">{historia.activo ? "Cambiarla en Conexiones de chat" : "Activarlo en Conexiones de chat"}</Enlace>
            </div>
        </Tarjeta>
    );
}

function PanelVinculo({ vinculo: v }: { vinculo: VinculoChat }) {
    const titulo = v.titulo && v.titulo.trim() !== "" ? v.titulo : v.fuente.tipo === "telegram-sincronizado" ? "Chat de Telegram" : "Chat de Astraura";
    const nivel = v.nivel === "metagenesis" ? "MetaGenesis" : v.nivel === "poligenesis" ? "PoliGenesis" : "Genesis (tu cuenta)";
    const href = v.fuente.tipo === "astraura" ? `/agent/chat?id=${encodeURIComponent(v.fuente.convId)}` : "/agent?tab=conexiones-chat&foco=telegram";
    return (
        <Tarjeta icono={MessageSquare} acento="text-emerald-200" titulo={titulo}>
            <p className="max-w-prose text-[13px] leading-relaxed text-white/70">
                Vinculado a {nivel}. {v.en.includes("chats") ? "También está en Chats: es el mismo chat, no una copia." : "Solo está en Genesis; en Chats no aparece."}
            </p>
            <p className="text-[12px] text-white/45">Su conversación se lee y se escribe en el chat de origen.</p>
            <Enlace href={href}>{v.fuente.tipo === "astraura" ? "Abrir el chat" : "Ver la opción Telegram"}</Enlace>
        </Tarjeta>
    );
}

export default PestanaGenesis;
