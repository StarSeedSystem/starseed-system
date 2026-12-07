"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, ExternalLink, MessageSquare, Users, LayoutList, Maximize2 } from "lucide-react";
import { cn } from "@/lib/utils";

import { miAccesoMetaGenesis } from "@/lib/metagenesis/accesos";
import { misEntidades } from "@/lib/genesis/entidades";
import { crearClienteChatsGenesis, type ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import { crearClienteCanon, leerCopiaCanon, type CatalogoCanon } from "@/lib/chats-genesis/canon";
import { consultarEmparejamiento, crearClienteAparatos, type ClienteAparatos } from "@/lib/chats-genesis/emparejar";
import { aparatoLocal, type AparatoLocal } from "@/lib/chats-genesis/firma-aparato";
import type { PrefsChatsGenesis, PuenteTelegram, VinculoChat } from "@/lib/chats-genesis/tipos";
import { conMetaGenesisInicial, guardarPrefsChatsGenesis, leerCopiaLocalChatsGenesis, leerPrefsChatsGenesis } from "@/lib/chats-genesis/vinculos";
import { estadoAgenteGenesis } from "@/components/messaging/conexiones-genesis";
import { canalesEspecializadosOrdenados, canalPorPuenteAstraura, PERFILES_CANALES, type PerfilCanalEspecializado } from "@/lib/mando/canales-especializados";
import { ANCHO_LG, ANCHO_SM, usePantallaAncha } from "./lista-chats-genesis";

import { CabeceraCanal } from "./cabecera-canal";
import { HiloPantallaCompleta } from "./hilo-pantalla-completa";
import { HiloDireccion } from "./hilo-direccion";
import { HiloPuente } from "./hilo-puente";
import { HiloUnificadoPanel } from "./hilo-unificado";
import { PanelAgente } from "./panel-agente";
import { PanelVinculo } from "./panel-vinculo";
import { PanelEntidad } from "./panel-entidad";
import { ListaChatsGenesis, ID_DIRECCION, ID_AGENTE_GENESIS, type AccesoMeta, type EntidadLista, entradasDeLista } from "./lista-chats-genesis";

const CLAVE_SELECCION = "starseed.genesis.chats.seleccion.v2";

function leerSeleccion(): string | null {
    try { return typeof window === "undefined" ? null : window.localStorage.getItem(CLAVE_SELECCION); } catch { return null; }
}

function guardarSeleccion(id: string): void {
    try { window.localStorage.setItem(CLAVE_SELECCION, id); } catch { /* solo en memoria */ }
}

const CATALOGO_CADA_MS = 10 * 60_000;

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
            const desde = new Date(fallaDesde.current).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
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

function useAparato(miembro: boolean, clienteAparatos?: ClienteAparatos) {
    const [aparato, setAparato] = useState<AparatoLocal | null | undefined>(undefined);
    useEffect(() => {
        if (!miembro) return;
        let vivo = true;
        void (async () => {
            const a = await aparatoLocal().catch(() => null);
            if (!vivo) return;
            setAparato(a);
            if (a && a.estado !== "sin-emparejar") {
                const nuevo = await consultarEmparejamiento(clienteAparatos ?? crearClienteAparatos()).catch(() => null);
                if (vivo && nuevo) setAparato(nuevo);
            }
        })();
        return () => { vivo = false; };
    }, [miembro, clienteAparatos]);
    return [aparato, setAparato] as const;
}

interface PestanaGenesisChatsProps {
    cliente?: ClienteChatsGenesis;
    clienteCanon?: ReturnType<typeof crearClienteCanon>;
    clienteAparatos?: ClienteAparatos;
    acceso?: AccesoMeta | null;
    comprobando?: boolean;
    entidades?: EntidadLista[];
}

export function PestanaGenesisChats({
    cliente,
    clienteCanon,
    clienteAparatos,
    acceso: accesoProp,
    comprobando: comprobandoProp = false,
    entidades: entidadesProp = [],
}: PestanaGenesisChatsProps) {
    const puerta = useMemo(() => cliente ?? crearClienteChatsGenesis(), [cliente]);
    const [acceso, setAcceso] = useState<AccesoMeta | null>(accesoProp ?? null);
    const [comprobando, setComprobando] = useState(comprobandoProp);
    const [vueltaAcceso, setVueltaAcceso] = useState(0);
    const [entidades, setEntidades] = useState<EntidadLista[]>(entidadesProp);
    const [prefs, setPrefs] = useState<PrefsChatsGenesis>(() => leerCopiaLocalChatsGenesis());
    const [prefsLeidas, setPrefsLeidas] = useState(false);
    const [elegida, setElegida] = useState<string | null>(leerSeleccion);
    const [unificado, setUnificado] = useState(false);
    const [pantallaCompleta, setPantallaCompleta] = useState(false);
    const [cabeceraColapsada, setCabeceraColapsada] = useState(true);
    const primeraEscritura = useRef(false);
    const [avisoPrefs, setAvisoPrefs] = useState<string | null>(null);

    useEffect(() => {
        if (accesoProp) {
            setAcceso(accesoProp);
            setComprobando(false);
        } else {
            let vivo = true;
            setComprobando(true);
            void miAccesoMetaGenesis().then((a) => {
                if (!vivo) return;
                setAcceso(a);
                setComprobando(false);
            });
            return () => { vivo = false; };
        }
    }, [accesoProp, vueltaAcceso]);

    useEffect(() => {
        if (entidadesProp.length > 0) {
            setEntidades(entidadesProp);
        } else {
            let vivo = true;
            void misEntidades().then((r) => {
                if (vivo && r.ok) setEntidades(r.lista.map((e) => ({ id: e.id, nombre: e.nombre, tipo: e.tipo === "grupo" ? "grupo" : "pagina", rango: e.rango })));
            }).catch(() => { /* sin entidades */ });
            return () => { vivo = false; };
        }
    }, [entidadesProp]);

    useEffect(() => {
        let vivo = true;
        void leerPrefsChatsGenesis().then((p) => {
            if (!vivo) return;
            setPrefs(p);
            setPrefsLeidas(true);
        });
        return () => { vivo = false; };
    }, []);

    useEffect(() => {
        if (!prefsLeidas || !acceso?.miembro || prefs.conexiones.metagenesis || primeraEscritura.current) return;
        primeraEscritura.current = true;
        const nuevas = conMetaGenesisInicial(prefs);
        setPrefs(nuevas);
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
    const elegir = useCallback((id: string) => {
        setElegida(id);
        guardarSeleccion(id);
        setPantallaCompleta(false);
    }, []);

    const perfilCanal = useMemo(() => {
        if (!miembro) return null;
        if (valor === ID_DIRECCION) return PERFILES_CANALES.principal;
        if (valor.startsWith("puente:")) {
            const puente = valor.slice(7) as PuenteTelegram;
            return canalPorPuenteAstraura(puente) ?? null;
        }
        return null;
    }, [valor, miembro]);

    const fuenteActual = useMemo(() => {
        if (valor === ID_DIRECCION) return "direccion";
        if (valor.startsWith("puente:")) return valor.slice(7);
        return "direccion";
    }, [valor]);

    const anchaLg = usePantallaAncha(ANCHO_LG);
    const anchaSm = usePantallaAncha(ANCHO_SM);

    return (
        <div data-testid="pestana-genesis-chats" className="flex min-h-0 w-full min-w-0 max-w-full flex-1 flex-col gap-3 box-border lg:flex-row">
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
                {miembro && (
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
                )}

                {avisoPrefs && (
                    <p role="status" data-testid="aviso-prefs" className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[12px] leading-snug text-amber-100">{avisoPrefs}</p>
                )}

                {perfilCanal && (
                    <CabeceraCanal
                        perfil={perfilCanal}
                        colapsada={cabeceraColapsada}
                        onToggle={setCabeceraColapsada}
                    />
                )}

                {unificado && miembro ? (
                    <HiloUnificadoPanel cliente={puerta} esDueno={acceso.dueno} />
                ) : (
                    <div className="flex min-h-0 flex-1 flex-col gap-2">
                        <PanelInterno
                            valor={valor}
                            cliente={puerta}
                            acceso={acceso}
                            comprobando={comprobando}
                            prefs={prefs}
                            prefsLeidas={prefsLeidas}
                            entidades={entidades}
                            onElegir={elegir}
                            catalogo={catalogo}
                            aparato={aparato}
                            onAparato={setAparato}
                            pantallaCompleta={pantallaCompleta}
                            setPantallaCompleta={setPantallaCompleta}
                            fuente={fuenteActual}
                            canalId={valor === ID_DIRECCION ? "principal" : valor.startsWith("puente:") ? valor.slice(7) : "direccion"}
                        />
                    </div>
                )}

                <HiloPantallaCompleta
                    cliente={puerta}
                    abierta={pantallaCompleta}
                    onCerrar={() => setPantallaCompleta(false)}
                    catalogo={catalogo}
                    aparato={aparato}
                    esDueno={acceso?.dueno ?? false}
                    canalId={valor === ID_DIRECCION ? "principal" : valor.startsWith("puente:") ? valor.slice(7) : "direccion"}
                    fuente={fuenteActual}
                />
            </div>
        </div>
    );
}

function PanelInterno({
    valor,
    cliente,
    acceso,
    comprobando,
    prefs,
    prefsLeidas,
    entidades,
    onElegir,
    catalogo,
    aparato,
    onAparato,
    pantallaCompleta,
    setPantallaCompleta,
    fuente,
    canalId,
}: {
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
    pantallaCompleta: boolean;
    setPantallaCompleta: (v: boolean) => void;
    fuente: string;
    canalId: string;
}) {
    if (comprobando && !valor.startsWith("v:") && !valor.startsWith("poli:")) {
        return <p role="status" className="p-3 text-[12px] text-white/50">Comprobando tu acceso a MetaGenesis…</p>;
    }
    if (valor === ID_DIRECCION && acceso?.miembro) {
        return (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
                <HiloDireccion
                    key="direccion"
                    cliente={cliente}
                    esDueno={acceso.dueno}
                    aparato={aparato}
                    catalogo={catalogo}
                    onAparato={onAparato}
                />
                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={() => setPantallaCompleta(true)}
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white/70 hover:bg-white/10 hover:text-white"
                        aria-label="Abrir a pantalla completa"
                    >
                        <Maximize2 className="h-4 w-4" aria-hidden />
                        Pantalla completa
                    </button>
                </div>
            </div>
        );
    }
    if (valor.startsWith("puente:") && acceso?.miembro) {
        const puente = valor.slice(7) as PuenteTelegram;
        return (
            <div className="flex min-h-0 flex-1 flex-col gap-2">
                <HiloPuente
                    key={valor}
                    cliente={cliente}
                    puente={puente}
                    esDueno={acceso.dueno}
                    aparato={aparato}
                    catalogo={catalogo}
                    onAparato={onAparato}
                />
                <div className="flex justify-end gap-2 pt-1">
                    <button
                        type="button"
                        onClick={() => setPantallaCompleta(true)}
                        className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-white/70 hover:bg-white/10 hover:text-white"
                        aria-label="Abrir a pantalla completa"
                    >
                        <Maximize2 className="h-4 w-4" aria-hidden />
                        Pantalla completa
                    </button>
                </div>
            </div>
        );
    }
    if (valor.startsWith("v:")) {
        const v = prefs.vinculos.find((x) => x.id === valor);
        if (v) return <PanelVinculo vinculo={v} />;
    }
    if (valor.startsWith("poli:")) {
        const e = entidades.find((x) => `poli:${x.id}` === valor);
        if (e) return <PanelEntidad entidad={e} vinculos={prefs.vinculos.filter((x) => x.nivel === "poligenesis" && x.entidad === e.id && x.en.includes("genesis"))} onElegir={onElegir} />;
    }
    return <PanelAgenteGenesis conexion={prefs.conexiones.genesis} leida={prefsLeidas} />;
}

function PanelAgenteGenesis({ conexion, leida }: { conexion: { activo: boolean; memoria: boolean } | undefined; leida: boolean }) {
    const historia = estadoAgenteGenesis(conexion);
    return (
        <section aria-label="Agente de Mi Genesis" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-1 sm:p-2">
            <header className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.03]">
                    <Bot className="size-4 text-emerald-300" aria-hidden />
                </span>
                <h2 className="min-w-0 break-words text-sm font-semibold text-white">Agente de Mi Genesis</h2>
            </header>
            <p className="max-w-prose text-[13px] leading-relaxed text-white/70">
                Propone cambios de tu cuenta como operaciones tipadas: siempre con vista previa, se aplican con dos toques y se pueden deshacer. Nunca ejecuta órdenes ni toca código.
            </p>
            <p className="max-w-prose text-[12px] leading-relaxed text-white/50">Hoy se usa desde Mi Genesis. Los bots con personalidad llegan en la fase 2.</p>
            {leida ? (
                <p data-testid="estado-agente-genesis" className={cn("max-w-prose rounded-lg border px-3 py-2 text-[12px] leading-relaxed", historia.activo ? "border-emerald-400/25 bg-emerald-500/[0.07] text-emerald-100" : "border-white/10 bg-white/[0.03] text-white/70")}>
                    {historia.texto}
                </p>
            ) : (
                <p role="status" className="text-[12px] text-white/45">Leyendo tu conexión en Conexiones de chat…</p>
            )}
            <div className="flex flex-wrap gap-2">
                <a href="/genesis?nivel=mi" className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">
                    <ExternalLink className="size-3.5" aria-hidden /> Abrir Mi Genesis
                </a>
                <a href="/agent?tab=conexiones-chat&foco=genesis" className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-white/85 transition-colors hover:bg-white/[0.08] hover:text-white">
                    <ExternalLink className="size-3.5" aria-hidden /> {historia.activo ? "Cambiarla en Conexiones de chat" : "Activarlo en Conexiones de chat"}
                </a>
            </div>
        </section>
    );
}

export default PestanaGenesisChats;
