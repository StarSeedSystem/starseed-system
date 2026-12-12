"use client";

import { useCallback, useMemo, useRef, useState, useEffect } from "react";
import { Search, Filter, Settings, Copy, Pin, Flag, MessageSquare, X, ChevronDown, MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import type { RegistroEspejo, ChatVisto, EnvioLocal, Origen } from "./cabecera-espejo";
import type { CatalogoCanon } from "@/lib/chats-genesis/canon";
import type { AparatoLocal } from "@/lib/chats-genesis/firma-aparato";
import type { ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import type { FuenteEspejo, FuenteEntrada } from "@/lib/chats-genesis/tipos";
import { useFeedEspejo, useEnvios, useAhora, CabeceraChat, CabeceraEspejo, haceTexto, AvisoReloj, DESFASE_AVISA_MIN, textoDesfaseReloj } from "./cabecera-espejo";
import { LineaVaA, horaMensaje } from "./hilo-direccion";
import { estadoEspejo } from "@/lib/chats-genesis/estado-espejo";
import { EmparejarAparato } from "./emparejar-aparato";
import { Hoja } from "./hoja";
import { InfoChat } from "./info-chat";
import { MenuListaHoja } from "./menu-lista-hoja";
import { AuroraChatView, type LiveMessage, type LoadedSession, type ActionItem } from "@/components/exocortex/aurora-chat-view";
import type { UseChatTree } from "@/lib/aurora/chat-tree";
import {
    registrosToLiveMessages,
    crearLoadedSession,
    crearActionLog,
    fmtTime,
    dayLabel,
    filtrarPorAutor,
    buscarEnRegistros,
    obtenerAutoresUnicos,
} from "./genesis-chat-adapter";
import { canalPorPuenteAstraura, type PerfilCanalEspecializado, type AccionRapidaCanal } from "@/lib/mando/canales-especializados";
import { lineaVaA } from "./hilo-puente";
import { riesgoDeEntrada } from "@/lib/chats-genesis/firma-aparato";
import { VISTAS } from "./hilo-direccion";
import { filtrarFeed, aplicarFiltro, type FiltroFeed, opcionesDeFiltro, FILTRO_TODOS } from "@/lib/mando/chat-director-feed";
import type { MensajeDirector } from "@/lib/mando/chat-director-tipos";
import { chatDeFuente, chatParaFirmar, nombreDeChat } from "@/lib/chats-genesis/canon";
import { DESTINO_DE_FUENTE } from "@/lib/chats-genesis/alias-gen1113";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useReservaFlotantes } from "./reserva-flotantes";

export interface GenesisChatViewProps {
    cliente: ClienteChatsGenesis;
    fuente: string;
    nombre: string;
    provisional: boolean;
    esDueno: boolean;
    aparato?: AparatoLocal | null;
    catalogo?: CatalogoCanon | null;
    onAparato?: (a: AparatoLocal | null) => void;
    soloLectura?: boolean;
    perfilCanal?: PerfilCanalEspecializado | null;
    onCerrar?: () => void;
    fullscreen?: boolean;
    onToggleFullscreen?: () => void;
}

const FILTRO_AUTORES = ["todos", "tu", "directores", "agentes", "sistema"] as const;
type FiltroAutor = typeof FILTRO_AUTORES[number];

function CabeceraCanalEspecializada({ perfil }: { perfil: PerfilCanalEspecializado }) {
    return (
        <div data-testid="cabecera-especializada" className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-2 text-[11px] text-white/80">
            <span className="font-medium text-emerald-200">{perfil.botTelegram}</span>
            <span className="text-white/65">{perfil.rol}</span>
            <div className="flex w-full flex-wrap gap-1">
                {perfil.herramientas.map((h) => (
                    <span key={h.id} title={h.regla ?? h.nombre} className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[10px] text-white/75 cursor-pointer hover:bg-white/5 hover:text-white">
                        {h.nombre}
                    </span>
                ))}
            </div>
            {perfil.reglasClave.length > 0 && (
                <p className="w-full text-[10px] text-amber-200/85">{perfil.reglasClave[0]}</p>
            )}
        </div>
    );
}

function AccionesRapidasCanal({ perfil, onAccion }: { perfil: PerfilCanalEspecializado; onAccion: (plantilla: string) => void }) {
    if (perfil.accionesRapidas.length === 0) return null;
    return (
        <div data-testid="acciones-rapidas-canal" className="flex shrink-0 flex-wrap gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px]">
            <span className="font-medium text-emerald-200">Acciones:</span>
            {perfil.accionesRapidas.map((a) => (
                <button
                    key={a.id}
                    type="button"
                    onClick={() => onAccion(a.plantilla)}
                    title={a.descripcion}
                    className="cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                >
                    {a.etiqueta}
                </button>
            ))}
        </div>
    );
}

function ChatSettingsMenu({
    onSearch,
    onFilterAutor,
    onPin,
    onCopy,
    onFlag,
    filtroAutor,
    query,
}: {
    onSearch: (q: string) => void;
    onFilterAutor: (a: FiltroAutor) => void;
    onPin: () => void;
    onCopy: () => void;
    onFlag: () => void;
    filtroAutor: FiltroAutor;
    query: string;
}) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 text-white/60 hover:text-white hover:bg-white/10">
                    <Settings className="h-4 w-4" aria-hidden />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56 bg-black/90 backdrop-blur-xl border border-white/10">
                <DropdownMenuLabel className="text-xs font-mono text-white/40">Búsqueda y filtros</DropdownMenuLabel>
                <div className="p-2">
                    <input
                        type="text"
                        placeholder="Buscar en el hilo…"
                        value={query}
                        onChange={(e) => onSearch(e.target.value)}
                        className="w-full rounded bg-white/5 border border-white/10 px-2 py-1.5 text-[13px] text-white placeholder:text-white/40 focus:border-cyan-400/50 focus:outline-none"
                    />
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-mono text-white/40">Filtrar por autor</DropdownMenuLabel>
                {FILTRO_AUTORES.map((a) => (
                    <DropdownMenuItem
                        key={a}
                        onSelect={() => onFilterAutor(a)}
                        className={cn("cursor-pointer", filtroAutor === a && "bg-cyan-500/20")}
                    >
                        {a === "todos" ? "Todos" : a === "tu" ? "Tus mensajes" : a === "directores" ? "Directores" : a === "agentes" ? "Agentes" : "Sistema"}
                    </DropdownMenuItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-mono text-white/40">Acciones</DropdownMenuLabel>
                <DropdownMenuItem onSelect={onPin}><Pin className="h-3.5 w-3.5 mr-2" /> Fijar mensaje</DropdownMenuItem>
                <DropdownMenuItem onSelect={onCopy}><Copy className="h-3.5 w-3.5 mr-2" /> Copiar texto</DropdownMenuItem>
                <DropdownMenuItem onSelect={onFlag}><Flag className="h-3.5 w-3.5 mr-2" /> Marcar</DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function SearchBar({ query, onChange, onClear }: { query: string; onChange: (q: string) => void; onClear: () => void }) {
    return (
        <div className="relative flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-white/40" aria-hidden />
            <input
                type="text"
                placeholder="Buscar en el hilo…"
                value={query}
                onChange={(e) => onChange(e.target.value)}
                className="flex-1 min-w-0 bg-transparent text-[13px] text-white placeholder:text-white/40 focus:outline-none"
            />
            {query && (
                <button type="button" onClick={onClear} className="shrink-0 cursor-pointer text-white/40 hover:text-white">
                    <X className="h-3.5 w-3.5" aria-hidden />
                </button>
            )}
        </div>
    );
}

function FiltroAutorBadge({ filtro, onChange }: { filtro: FiltroAutor; onChange: (f: FiltroAutor) => void }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 gap-1.5 bg-white/[0.03] border-white/10 text-white/70 hover:bg-white/5">
                    <Filter className="h-3.5 w-3.5" />
                    <span className="text-[12px]">{filtro === "todos" ? "Todos" : filtro === "tu" ? "Tú" : filtro === "directores" ? "Directores" : filtro === "agentes" ? "Agentes" : "Sistema"}</span>
                    <ChevronDown className="h-3.5 w-3.5" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40 bg-black/90 backdrop-blur-xl border border-white/10">
                {FILTRO_AUTORES.map((a) => (
                    <DropdownMenuItem key={a} onSelect={() => onChange(a)} className={cn("cursor-pointer", filtro === a && "bg-cyan-500/20")}>
                        {a === "todos" ? "Todos" : a === "tu" ? "Tú" : a === "directores" ? "Directores" : a === "agentes" ? "Agentes" : "Sistema"}
                    </DropdownMenuItem>
                ))}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

function HeaderAccionesCanal({ perfil, onAccionRapida }: { perfil: PerfilCanalEspecializado; onAccionRapida: (plantilla: string) => void }) {
    if (!perfil || perfil.accionesRapidas.length === 0) return null;
    return (
        <div className="flex shrink-0 flex-wrap gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px]">
            <span className="font-medium text-emerald-200">Acciones rápidas:</span>
            {perfil.accionesRapidas.map((a) => (
                <button
                    key={a.id}
                    type="button"
                    onClick={() => onAccionRapida(a.plantilla)}
                    title={a.descripcion}
                    className="cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-white/80 hover:bg-white/10 hover:text-white transition-colors"
                >
                    {a.etiqueta}
                </button>
            ))}
        </div>
    );
}

const emptyChatContext = {
    id: "",
    title: "",
    parentId: undefined,
    createdAt: 0,
    updatedAt: 0,
    summary: undefined,
    archived: undefined,
};

function createEmptyTree(): UseChatTree {
    return {
        contexts: [],
        roots: [],
        archived: [],
        activeId: null,
        contextById: () => undefined,
        childrenOf: () => [],
        create: () => "",
        rename: () => {},
        archive: () => {},
        branchFrom: () => "",
        setSummary: () => {},
        setActive: () => {},
        tagMessage: () => {},
        timestampsOf: () => [],
        depthOf: () => 0,
    };
}

export function GenesisChatView({
    cliente,
    fuente,
    nombre,
    provisional,
    esDueno,
    aparato,
    catalogo = null,
    onAparato,
    soloLectura = false,
    perfilCanal = null,
    onCerrar,
    fullscreen = false,
    onToggleFullscreen,
}: GenesisChatViewProps) {
    const [info, setInfo] = useState(false);
    const [query, setQuery] = useState("");
    const [filtroAutor, setFiltroAutor] = useState<FiltroAutor>("todos");
    const [panelRef, setPanelRef] = useState<HTMLDivElement | null>(null);
    // (SUP1212F) La reserva pide un RefObject; el panel se guarda en estado (ref de llamada).
    const panelRefObj = useMemo(() => ({ current: panelRef }), [panelRef]);
    const reserva = useReservaFlotantes(panelRefObj);

    const esDireccion = fuente === "direccion";
    const [vista, setVista] = useState<FiltroFeed>(esDireccion ? "todo" : "todo");
    const [chip, setChip] = useState<string>(FILTRO_TODOS);

    const feed = useFeedEspejo(cliente, fuente as FuenteEspejo);
    const canalesMac = fuente === "puente:peticiones" ? ["audiovisual", "contactos"] : [];
    const feedMac = useFeedEspejo(cliente, canalesMac.length ? "direccion" : null);
    const registrosBase = useMemo(
        () =>
            canalesMac.length
                ? (feed.registros.concat(
                      feedMac.registros.filter((r) =>
                            canalesMac.includes((r as { canalEspecializado?: string }).canalEspecializado ?? ""),
                      ),
                  ) as RegistroEspejo[])
                : feed.registros,
        [canalesMac, feed.registros, feedMac.registros],
    );
    const latido = feed.latido ?? (canalesMac.length && feedMac.latido ? feedMac.latido : null);
    const ahora = useAhora(1000);
    const emparejado = aparato?.estado === "emparejado" ? aparato : null;
    const { envios, enviar, quitar } = useEnvios(cliente, emparejado ? emparejado.codigo.split("-")[0] : null);
    const origen = fuente === "puente:peticiones" ? "a1" : fuente === "direccion" ? "mac" : "mac";
    const origenLatido = canalesMac.length && !feed.latido && feedMac.latido ? "mac" : origen;

    const firmable = chatParaFirmar(catalogo, fuente as FuenteEspejo);
    const respaldo = nombreDeChat(catalogo, fuente as FuenteEspejo);
    const chatVisto: ChatVisto | null = firmable ? { id: firmable.id, nombre: firmable.nombre } : null;

    const handleEnviar = useCallback(async (texto: string) => {
        await enviar({ fuente: fuente as FuenteEntrada, accion: "texto", texto }, texto, chatVisto!);
    }, [enviar, fuente, chatVisto]);

    const handleEnviarOrden = useCallback(async (orden: string, args: string[]) => {
        await enviar({ fuente: fuente as FuenteEntrada, accion: "orden", orden: { nombre: orden, args } }, `/${orden} ${args.join(" ")}`, chatVisto!);
    }, [enviar, fuente, chatVisto]);

    const registrosFiltradosPorVista = useMemo(() => {
        if (!esDireccion) return registrosBase;
        // (SUP1212F) filtrarFeed devuelve un subconjunto de los mismos objetos: siguen siendo RegistroEspejo.
        return filtrarFeed(registrosBase, vista) as unknown as RegistroEspejo[];
    }, [esDireccion, registrosBase, vista]);

    const mensajesFiltrados = useMemo(() => {
        let resultado = registrosFiltradosPorVista;
        if (filtroAutor !== "todos") {
            resultado = filtrarPorAutor(resultado, filtroAutor);
        }
        if (query.trim()) {
            resultado = buscarEnRegistros(resultado, query);
        }
        if (esDireccion && chip !== FILTRO_TODOS) {
            // (SUP1212F) OpcionFiltro no trae función de filtro (id, etiqueta y cuenta): el filtro de un chip es
            // aplicarFiltro, que también devuelve los mismos objetos.
            resultado = aplicarFiltro(resultado as unknown as MensajeDirector[], chip, Date.now()) as unknown as RegistroEspejo[];
        }
        return resultado;
    }, [registrosFiltradosPorVista, filtroAutor, query, esDireccion, vista, chip]);

    const liveMessages = useMemo(() => registrosToLiveMessages(mensajesFiltrados, catalogo, emparejado?.nombre ?? null), [mensajesFiltrados, catalogo, emparejado?.nombre]);
    const actionLog = useMemo(() => crearActionLog(envios), [envios]);

    const tree = useMemo(() => createEmptyTree(), []);

    const vistasVisibles = esDireccion ? VISTAS : [];
    const etiquetaVista = vistasVisibles.find((v) => v.id === vista)?.etiqueta ?? vista;
    const opcionesChip = esDireccion && chip !== FILTRO_TODOS
        ? opcionesDeFiltro(vista, registrosFiltradosPorVista as unknown as MensajeDirector[], Date.now(), chip)
        : [];

    return (
        <section aria-label={nombre} data-testid="genesis-chat-view" className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
            <CabeceraChat nombre={nombre} provisional={provisional} onInfo={() => setInfo(true)} />
            <CabeceraEspejo latido={latido} fallo={feed.fallo} cargado={feed.cargado} origen={origenLatido} queEs="puente" ahora={ahora} onReintentar={feed.releer} />
            {perfilCanal && (
                <CabeceraCanalEspecializada perfil={perfilCanal} />
            )}
            {perfilCanal && (
                <AccionesRapidasCanal perfil={perfilCanal} onAccion={(plantilla) => handleEnviar(plantilla)} />
            )}
            {esDireccion && vistasVisibles.length > 0 && (
                <div role="tablist" aria-label="Vistas de dirección" className="flex flex-wrap gap-1.5">
                    {vistasVisibles.map((v) => (
                        <button
                            key={v.id}
                            type="button"
                            role="tab"
                            aria-selected={vista === v.id}
                            onClick={() => { setVista(v.id); setChip(FILTRO_TODOS); }}
                            className={cn(
                                "cursor-pointer rounded-full border px-3 py-1 text-xs transition-colors",
                                vista === v.id
                                    ? "border-violet-400/60 bg-violet-600/25 text-violet-100"
                                    : "border-white/10 text-white/55 hover:text-white/85",
                            )}
                        >
                            {v.etiqueta}
                        </button>
                    ))}
                </div>
            )}
            {esDireccion && opcionesChip.length > 0 && (
                <div role="group" aria-label={`Filtros de ${etiquetaVista}`} className="flex flex-wrap gap-1">
                    <button
                        type="button"
                        aria-pressed={chip === FILTRO_TODOS}
                        onClick={() => setChip(FILTRO_TODOS)}
                        className={cn(
                            "cursor-pointer rounded-md border px-2 py-1 text-[11px] transition-colors",
                            chip === FILTRO_TODOS
                                ? "border-amber-400/60 bg-amber-500/15 text-amber-100"
                                : "border-white/10 text-white/50 hover:text-white/85",
                        )}
                    >
                        Todos
                    </button>
                    {opcionesChip.map((o) => (
                        <button
                            key={o.id}
                            type="button"
                            aria-pressed={chip === o.id}
                            onClick={() => setChip(o.id)}
                            className={cn(
                                "cursor-pointer rounded-md border px-2 py-1 text-[11px] transition-colors",
                                chip === o.id
                                    ? "border-amber-400/60 bg-amber-500/15 text-amber-100"
                                    : "border-white/10 text-white/50 hover:text-white/85",
                            )}
                        >
                            {o.etiqueta} <span className="text-white/35">{o.cuenta}</span>
                        </button>
                    ))}
                </div>
            )}
            <div className="relative flex min-h-0 flex-1 flex-col">
                <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5">
                    <SearchBar query={query} onChange={setQuery} onClear={() => setQuery("")} />
                    <FiltroAutorBadge filtro={filtroAutor} onChange={setFiltroAutor} />
                    {fullscreen && onToggleFullscreen && (
                        <button
                            type="button"
                            onClick={onToggleFullscreen}
                            aria-label={fullscreen ? "Salir de pantalla completa" : "Abrir en pantalla completa"}
                            className="ml-auto grid size-9 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/60 transition-colors duration-200 hover:bg-white/10 hover:text-white"
                        >
                            {fullscreen ? <X className="size-4" /> : <MessageSquare className="size-4" />}
                        </button>
                    )}
                    {onCerrar && !fullscreen && (
                        <button
                            type="button"
                            onClick={onCerrar}
                            aria-label="Cerrar"
                            className="ml-auto grid size-9 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/60 transition-colors duration-200 hover:bg-white/10 hover:text-white"
                        >
                            <X className="size-4" />
                        </button>
                    )}
                    <ChatSettingsMenu
                        onSearch={setQuery}
                        onFilterAutor={setFiltroAutor}
                        onPin={() => {}}
                        onCopy={() => {}}
                        onFlag={() => {}}
                        filtroAutor={filtroAutor}
                        query={query}
                    />
                </div>
                <div ref={setPanelRef} style={{ paddingRight: reserva }} className="shrink-0 pb-[env(safe-area-inset-bottom)]">
                    {aparato === undefined ? (
                        <p role="status" className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] text-white/55">Comprobando la clave de este aparato…</p>
                    ) : !emparejado ? (
                        <EmparejarAparato alCambiar={onAparato} />
                    ) : soloLectura ? (
                        <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-snug text-white/55">Solo lectura.</p>
                    ) : !chatVisto ? (
                        <p data-testid="sin-chat-firmable" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 text-[12px] leading-snug text-amber-100">
                            Aún no se puede escribir aquí: la Mac no ha publicado el nombre real de este chat.
                        </p>
                    ) : (
                        <AuroraChatView
                            auroraName={nombre}
                            twoColumn={fullscreen}
                            treeAlwaysOpen={fullscreen}
                            visibleConvo={liveMessages}
                            loadedSession={null}
                            actionLog={actionLog}
                            draft=""
                            setDraft={() => {}}
                            onSubmitDraft={async () => {}}
                            onExitLoadedSession={undefined}
                            onPause={() => {}}
                            onResume={() => {}}
                            onSkipBack={() => {}}
                            onSkipForward={() => {}}
                            onInterrupt={() => {}}
                            tree={tree}
                            onOpenContext={() => {}}
                            fmtTime={fmtTime}
                            dayLabel={dayLabel}
                            onClose={onCerrar}
                            onBranchFromMessage={undefined}
                            onRetryMessage={undefined}
                            pendingAttachments={[]}
                        />
                    )}
                </div>

                <Hoja titulo="Información del chat" abierta={info} onCerrar={() => setInfo(false)} completa>
                    <InfoChat chat={chatDeFuente(catalogo ?? null, fuente as FuenteEspejo)} claveGen1113={fuente} esDueno={esDueno} />
                </Hoja>
            </div>
        </section>
    );
}

function CompositorGenesis({
    chat,
    fuente,
    esDueno,
    nivel,
    onEnviar,
    onEnviarOrden,
}: {
    chat: ChatVisto;
    fuente: string;
    esDueno: boolean;
    nivel: "texto" | "completo";
    onEnviar: (texto: string) => Promise<void>;
    onEnviarOrden: (orden: string, args: string[]) => Promise<void>;
}) {
    const [texto, setTexto] = useState("");
    const [aviso, setAviso] = useState<string | null>(null);
    const [enviando, setEnviando] = useState(false);
    const [hojaOrdenes, setHojaOrdenes] = useState(false);
    const areaRef = useRef<HTMLTextAreaElement | null>(null);

    const esPuente = fuente.startsWith("puente:");
    const esPeticiones = fuente === "puente:peticiones";
    const esAvisosDirectores = fuente === "puente:avisos-directores";
    const esDireccion = fuente === "direccion";

    const mandar = async () => {
        const cuerpo = texto.trim();
        if (!cuerpo || enviando) return;
        setEnviando(true);
        setAviso(null);
        try {
            if (cuerpo.startsWith("/")) {
                const [orden, ...args] = cuerpo.slice(1).split(/\s+/);
                await onEnviarOrden(orden, args);
            } else {
                await onEnviar(cuerpo);
            }
            setTexto("");
            if (areaRef.current) areaRef.current.style.height = "";
        } catch (e) {
            setAviso(e instanceof Error ? e.message : "Error al enviar");
        } finally {
            setEnviando(false);
        }
    };

    if (esAvisosDirectores) {
        return (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-snug text-white/55">Canal de avisos: solo lectura.</p>
        );
    }

    if (esPeticiones && nivel !== "completo") {
        return (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-snug text-white/60">Escribir a Peticiones llega cuando el A1 tenga la versión nueva y este aparato esté emparejado como completo.</p>
        );
    }

    if (nivel === "texto") {
        return (
            <div data-testid="compositor-genesis" className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 backdrop-blur-sm">
                <AvisoReloj desfaseMs={0} />
                {aviso && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11.5px] text-rose-100">{aviso}</p>}
                <p className="px-1 text-[11px] leading-snug text-white/45">Desde este aparato solo puedes escribir texto en el hilo y pedir el estado. Para hablar con Hermes, aprobar tareas o pedir trabajo, emparéjalo como completo en la Mac.</p>
                <div role="group" aria-label="Órdenes de lectura" className="flex flex-wrap gap-1.5">
                    {["estado", "ayuda", "olas", "cola", "puertas", "agentes"].map((o) => (
                        <button
                            key={o}
                            type="button"
                            disabled={enviando}
                            onClick={() => void onEnviarOrden(o, [])}
                            className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/30 bg-zinc-900 px-3 text-xs text-sky-200 hover:border-sky-400 disabled:opacity-40"
                        >
                            <span className="size-3.5" aria-hidden>⌨</span> /{o}
                        </button>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div data-testid="compositor-genesis" className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 backdrop-blur-sm">
            <AvisoReloj desfaseMs={0} />
            {aviso && <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11.5px] text-rose-100">{aviso}</p>}
            <Textarea
                ref={areaRef}
                rows={1}
                value={texto}
                onChange={(e) => {
                    setTexto(e.target.value);
                    e.target.style.height = "auto";
                    e.target.style.height = `${Math.min(176, Math.max(44, e.target.scrollHeight))}px`;
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        if (!enviando) void mandar();
                    }
                }}
                placeholder={esDireccion ? "Escribe a la dirección…" : "Escribe o usa una orden: /estado"}
                className="max-h-44 min-h-[44px] w-full resize-none rounded-xl border border-white/10 bg-background/50 px-3.5 py-2.5 text-[15px] leading-6 text-white placeholder:text-white/40 focus:border-cyan-400/50 focus:outline-none focus:ring-2 focus:ring-cyan-500/30"
            />
            <div className="flex min-w-0 items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => setHojaOrdenes(true)} className="h-10 shrink-0 gap-1.5 border-sky-500/30 bg-zinc-900 text-sky-200 hover:border-sky-400">
                    <span className="size-3.5" aria-hidden>⌨</span> Órdenes
                </Button>
                {esDireccion && (
                    <>
                        <select
                            value="presidente"
                            onChange={() => {}}
                            className="h-10 min-w-0 flex-1 truncate rounded-lg border border-violet-500/30 bg-zinc-900 px-2.5 text-xs text-violet-200"
                        >
                            <option value="presidente">Director presidente</option>
                        </select>
                        <Button variant="outline" size="sm" className="h-10 shrink-0 border-violet-500/30 bg-zinc-900 text-violet-200 hover:border-violet-400">Canales (1)</Button>
                    </>
                )}
                <Button
                    onClick={mandar}
                    disabled={enviando || !texto.trim()}
                    className="ml-auto h-10 w-12 shrink-0 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40"
                >
                    <span className="size-4">→</span>
                </Button>
            </div>
            <Hoja titulo="Órdenes disponibles" abierta={hojaOrdenes} onCerrar={() => setHojaOrdenes(false)}>
                <ul className="flex flex-col gap-0.5">
                    {["estado", "ayuda", "olas", "cola", "puertas", "agentes", "aprobar", "rechazar", "soltar", "reasignar", "decir", "a"].map((o) => (
                        <li key={o}>
                            <button
                                type="button"
                                onClick={() => {
                                    setHojaOrdenes(false);
                                    setTexto(`/${o} `);
                                    queueMicrotask(() => areaRef.current?.focus());
                                }}
                                className="flex w-full cursor-pointer flex-col items-start gap-1 rounded-xl px-3 py-2.5 text-left hover:bg-white/[0.05]"
                            >
                                <code className="max-w-full break-words rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px] text-sky-200">/{o}</code>
                                <span className="min-w-0 text-[12px] leading-snug text-white/65">Ejecuta /{o}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            </Hoja>
        </div>
    );
}

export default GenesisChatView;