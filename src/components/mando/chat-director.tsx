"use client";

/**
 * Chat Director de Genesis (Ola 1004)
 * ─────────────────────────────────────────────────────────────────────────────
 * Sección plegable «Dirección · chat del director», justo encima del «Pulso del
 * trabajo». Lee el feed fundido de `/api/mando/director-chat` (cada 10 s solo lo
 * nuevo, con `desde`), lo filtra por pestañas y compone mensajes a la dirección.
 * Un fallo de red se anota en un aviso pequeño: el chat jamás rompe Genesis.
 * El estado plegado se recuerda en `starseed.mando.director.plegado`.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, MessagesSquare } from "lucide-react";

import {
    FILTRO_TODOS,
    aplicarFiltro,
    etiquetaDeFiltro,
    filtrarFeed,
    fusionarFeed,
    opcionesDeFiltro,
    type FiltroFeed,
} from "@/lib/mando/chat-director-feed";
import {
    CANALES,
    MODELO_DIRECTOR_DEFECTO,
    MOTORES_DIRECTOR,
    type CanalId,
    type EstadoEntrega,
    type MensajeDirector,
} from "@/lib/mando/chat-director-tipos";
import {
    MAX_VISTOS_CANAL,
    avisoDosMedios,
    avisoEspejo,
    espejoAMensajes,
    espejoDisponible,
    espejoMacCaida,
    fuenteEspejoParaLectura,
} from "@/lib/mando/canal-por-espejo";
import { crearClienteChatsGenesis, TEXTOS_SIN_RED, type ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import { idConOpcionesAbiertas } from "@/lib/mando/texto-canal";
import { MensajeDelDirector } from "@/components/mando/chat-director-mensaje";
import { CompositorDirector, migrarAPresidente, type ModeloOpcion } from "@/components/mando/chat-director-compositor";
import { BarraEstadoPresidente } from "@/components/mando/barra-estado-presidente";
import { PanelChatEspecializado } from "@/components/mando/panel-chat-especializado";
import { ArchivosCanal } from "@/components/mando/archivos-canal";
import {
    canalesEspecializadosOrdenados,
    perfilDePestana,
    type IdCanalEspecializado,
} from "@/lib/mando/canales-especializados";

const CLAVE_PLEGADO = "starseed.mando.director.plegado";
const CLAVE_MODELO = "starseed.mando.director.modelo";
/** (DIR1111G) El chip activo de cada pestaña, recordado en este aparato. */
const CLAVE_FILTROS = "starseed.mando.director.filtros";
const INTERVALO_NORMAL_MS = 10_000;
const INTERVALO_RESPUESTA_MS = 3_000;
const MARGEN_FINAL_PX = 80;

/** ¿La lista está a ≤ 80 px del fondo? Si Alex subió a leer, no se le arrastra. */
export function estaPegadoAlFinal(nodo: { scrollHeight: number; scrollTop: number; clientHeight: number }): boolean {
    return nodo.scrollHeight - nodo.scrollTop - nodo.clientHeight <= MARGEN_FINAL_PX;
}

const FILTROS: { id: FiltroFeed; etiqueta: string }[] = [
    { id: "todo", etiqueta: "Todo" },
    { id: "direccion", etiqueta: "Dirección" },
    { id: "conversacion", etiqueta: "Conversación" },
    { id: "informes", etiqueta: "Informes" },
    { id: "enjambre", etiqueta: "Enjambre" },
    { id: "usos", etiqueta: "Usos" },
];

interface FeedRespuesta {
    mensajes?: MensajeDirector[];
    entregas?: Record<string, Partial<Record<CanalId, EstadoEntrega>>>;
    detalles?: Record<string, Partial<Record<CanalId, string>>>;
    ultimoModelo?: string;
    latido?: { t: string };
}

type Detalles = Record<string, Partial<Record<CanalId, string>>>;

/** (DIR1111G) Lee el chip guardado de cada pestaña; cualquier fallo devuelve {}. */
export function filtrosGuardados(): Partial<Record<FiltroFeed, string>> {
    try {
        if (typeof window === "undefined") return {};
        const crudo = JSON.parse(window.localStorage.getItem(CLAVE_FILTROS) || "{}") as unknown;
        if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) return {};
        const salida: Partial<Record<FiltroFeed, string>> = {};
        for (const [k, v] of Object.entries(crudo as Record<string, unknown>)) {
            if (typeof v === "string" && FILTROS.some((f) => f.id === k)) salida[k as FiltroFeed] = v;
        }
        return salida;
    } catch {
        return {};
    }
}

function guardarFiltros(f: Partial<Record<FiltroFeed, string>>): void {
    try {
        window.localStorage.setItem(CLAVE_FILTROS, JSON.stringify(f));
    } catch { /* sin almacenamiento: se recuerda solo en memoria */ }
}

/** ¿La entrega está en la cola del presidente (nadie puede contestar ahora)? */
function enCola(detalle: string | undefined): boolean {
    return typeof detalle === "string" && detalle.startsWith("En cola");
}

interface EnvioLocal {
    mensaje: MensajeDirector;
    iniciadoEnMs: number;
    estado: "enviando" | "fallo";
}

function esRespuestaInmediata(canal: string): canal is CanalId {
    return CANALES.some((opcion) => opcion.id === canal && opcion.respuesta === "inmediata");
}

function entregaEsperaRespuesta(estado: EstadoEntrega | undefined): boolean {
    return estado === "pendiente" || estado === "entregado";
}

function feedConfirmaEnvio(local: EnvioLocal, nuevos: readonly MensajeDirector[]): boolean {
    return nuevos.some((mensaje) => mensaje.rol === "alex"
        && mensaje.texto === local.mensaje.texto
        && Date.parse(mensaje.t) >= local.iniciadoEnMs);
}

function plegadoInicial(): boolean {
    try {
        return typeof window !== "undefined"
            && window.localStorage.getItem(CLAVE_PLEGADO) === "1";
    } catch {
        return false;
    }
}

/** Último modelo elegido por Alex en el compositor, si quedó guardado y no está vacío. */
const CLAVE_MIGRACION_HERMES = "starseed.mando.director.hermes-1029";

function modeloGuardado(): string {
    try {
        if (typeof window === "undefined") return "";
        migrarAPresidente(window.localStorage);
        const guardado = window.localStorage.getItem(CLAVE_MODELO)?.trim() ?? "";
        // (2026-10-29, DIR1029A) Una sola vez: quien tenía Claude guardado pasa a Hermes; después manda lo suyo.
        if (guardado.startsWith("claude-") && !window.localStorage.getItem(CLAVE_MIGRACION_HERMES)) {
            window.localStorage.setItem(CLAVE_MIGRACION_HERMES, "1");
            window.localStorage.setItem(CLAVE_MODELO, MODELO_DIRECTOR_DEFECTO);
            return MODELO_DIRECTOR_DEFECTO;
        }
        return guardado;
    } catch {
        return "";
    }
}

/** Canal pedido por `?canal=` en la URL; un valor que no sea de un canal real se ignora. */
export function canalDeLaUrl(search: string): IdCanalEspecializado | null {
    const v = new URLSearchParams(search).get("canal");
    const real = canalesEspecializadosOrdenados().find((c) => c.id === v);
    return real ? real.id : null;
}

export interface ChatDirectorProps {
    onAbrirAjustes?: () => void;
}

export function ChatDirector({ onAbrirAjustes }: ChatDirectorProps = {}) {
    const [canalActivo, setCanalActivo] = useState<IdCanalEspecializado>("principal");
    useEffect(() => {
        const pedido = canalDeLaUrl(window.location.search);
        if (pedido) setCanalActivo(pedido);
    }, []);
    const [borradorAtajo, setBorradorAtajo] = useState<{ id: number; texto: string } | null>(null);
    const [plegado, setPlegado] = useState<boolean>(plegadoInicial);
    const [filtro, setFiltro] = useState<FiltroFeed>("todo");
    const [chips, setChips] = useState<Partial<Record<FiltroFeed, string>>>(filtrosGuardados);
    const [detalles, setDetalles] = useState<Detalles>({});
    const [mensajes, setMensajes] = useState<MensajeDirector[]>([]);
    // Copia del A1: solo se pinta cuando la Mac no responde (canal principal).
    const [espejoMensajes, setEspejoMensajes] = useState<MensajeDirector[]>([]);
    // null = aún no se sabe; true/false = lo último que contestó la Mac.
    const [macRespondio, setMacRespondio] = useState<boolean | null>(null);
    const [ultimoLatidoMac, setUltimoLatidoMac] = useState<string | null>(null);
    const [ultimoLatidoA1, setUltimoLatidoA1] = useState<string | null>(null);
    const [entregas, setEntregas] = useState<Record<string, Partial<Record<CanalId, EstadoEntrega>>>>({});
    const [ultimoModelo, setUltimoModelo] = useState("");
    const [modelos, setModelos] = useState<ModeloOpcion[]>([]);
    const [aviso, setAviso] = useState<string | null>(null);
    // El compositor no se monta hasta la primera lectura: su modelo inicial es el
    // último usado, y ese dato llega con el feed (montarlo antes fijaría el de defecto).
    const [cargado, setCargado] = useState(false);
    const [enviando, setEnviando] = useState(false);
    const [envioLocal, setEnvioLocal] = useState<EnvioLocal | null>(null);
    const [nuevos, setNuevos] = useState(0);
    const listaRef = useRef<HTMLDivElement | null>(null);
    const contenidoRef = useRef<HTMLDivElement | null>(null);
    const pegadoAlFinalRef = useRef(true);
    const vistosRef = useRef<Set<string>>(new Set());
    const primeraCargaRef = useRef(true);
    // El último `t` vive en una referencia: si `cargar` dependiera de `mensajes`, cada lectura
    // crearía un `cargar` nuevo, el efecto lo relanzaría con lectura completa y el chat
    // martillearía /api/mando/director-chat en bucle (revisión de CDL1004, 2026-10-04).
    const ultimoTRef = useRef<string | undefined>(undefined);
    // Cliente del espejo (se crea una vez) y lo último medido, para no depender del estado.
    const clienteEspejoRef = useRef<ClienteChatsGenesis | null>(null);
    if (!clienteEspejoRef.current) clienteEspejoRef.current = crearClienteChatsGenesis();
    const mensajesRef = useRef<MensajeDirector[]>([]);
    const latidoMacRef = useRef<string | null>(null);
    const latidoA1Ref = useRef<string | null>(null);
    mensajesRef.current = mensajes;
    latidoMacRef.current = ultimoLatidoMac;
    latidoA1Ref.current = ultimoLatidoA1;

    /** Baja al último mensaje sin animación y da la lista por «pegada al final». */
    const bajarAlFinal = useCallback(() => {
        pegadoAlFinalRef.current = true;
        setNuevos(0);
        const nodo = listaRef.current;
        if (nodo) nodo.scrollTop = nodo.scrollHeight;
    }, []);

    const cargar = useCallback(async (soloNuevos: boolean) => {
        try {
            const ultimo = ultimoTRef.current;
            const params = new URLSearchParams({ limite: "150" });
            if (soloNuevos && ultimo) params.set("desde", ultimo);
            const res = await fetch(`/api/mando/director-chat?${params.toString()}`, { cache: "no-store" });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const datos = (await res.json()) as FeedRespuesta;
            const recibidos = Array.isArray(datos.mensajes) ? datos.mensajes : [];
            setMensajes((previos) => (soloNuevos ? fusionarFeed(previos, recibidos) : fusionarFeed(recibidos)).slice(-MAX_VISTOS_CANAL));
            setEnvioLocal((local) => local && feedConfirmaEnvio(local, recibidos) ? null : local);
            if (datos.entregas) setEntregas(datos.entregas);
            if (datos.detalles) setDetalles(datos.detalles);
            if (typeof datos.ultimoModelo === "string") setUltimoModelo(datos.ultimoModelo);
            setCargado(true);
            setAviso(null);
            // La Mac contestó: se deja de enseñar la copia del A1 y se guarda su latido.
            setMacRespondio(true);
            setEspejoMensajes([]);
            if (datos.latido?.t) setUltimoLatidoMac(datos.latido.t);
        } catch {
            setMacRespondio(false);
            // Mac caída: el canal principal se lee del espejo del A1.
            if (canalActivo === "principal" && espejoDisponible()) {
                try {
                    const fuente = fuenteEspejoParaLectura("principal");
                    const resp = await clienteEspejoRef.current!.feed({ fuente, limite: 150 });
                    if (resp.ok) {
                        const convertidos = espejoAMensajes(
                            resp.registros,
                            mensajesRef.current,
                        ).slice(-MAX_VISTOS_CANAL);
                        setEspejoMensajes(convertidos);
                        if (resp.latido?.t) {
                            latidoA1Ref.current = resp.latido.t;
                            setUltimoLatidoA1(resp.latido.t);
                        }
                        setAviso(avisoEspejo(latidoMacRef.current ?? resp.latido?.t ?? null));
                    } else {
                        setAviso(avisoDosMedios(latidoMacRef.current, latidoA1Ref.current));
                    }
                } catch {
                    setAviso(avisoDosMedios(latidoMacRef.current, latidoA1Ref.current));
                }
            } else {
                setAviso("No se pudo leer el chat; se reintenta en unos segundos.");
            }
        }
    }, [canalActivo]);

    useEffect(() => {
        ultimoTRef.current = mensajes[mensajes.length - 1]?.t;
    }, [mensajes]);

    useEffect(() => {
        void cargar(false);
    }, [cargar]);

    const esperaRespuestaInmediata = useMemo(() => mensajes.some((mensaje) => {
        if (mensaje.rol !== "alex") return false;
        return Object.entries(entregas[mensaje.id] ?? {}).some(([canal, estado]) =>
            esRespuestaInmediata(canal) && entregaEsperaRespuesta(estado)
            // En cola del presidente no hay nada que leer cada 3 s: se vuelve al ritmo normal.
            && !enCola(detalles[mensaje.id]?.[canal as CanalId]));
    }), [detalles, entregas, mensajes]);

    useEffect(() => {
        const intervalo = esperaRespuestaInmediata ? INTERVALO_RESPUESTA_MS : INTERVALO_NORMAL_MS;
        const id = window.setInterval(() => void cargar(true), intervalo);
        return () => window.clearInterval(id);
    }, [cargar, esperaRespuestaInmediata]);

    useEffect(() => {
        let vivo = true;
        fetch("/api/mando/modelos", { cache: "no-store" })
            .then((r) => (r.ok ? (r.json() as Promise<{ modelos?: { id: string; nombre?: string; proveedor: string; salud?: string; gratis?: boolean }[] }>) : null))
            .then((d) => {
                if (!vivo || !d?.modelos) return;
                const fijos = new Set<string>(MOTORES_DIRECTOR.map((m) => m.id));
                setModelos(d.modelos
                    .filter((m) => typeof m.id === "string" && !fijos.has(m.id))
                    .map((m) => ({ id: m.id, nombre: m.nombre ?? m.id, grupo: m.proveedor, salud: m.salud, gratis: m.gratis })));
            })
            .catch(() => { /* el catálogo es opcional: se quedan los motores de dirección */ });
        return () => { vivo = false; };
    }, []);

    const publicar = useCallback(async (cuerpo: Record<string, unknown>) => {
        try {
            const res = await fetch("/api/mando/director-chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(cuerpo),
            });
            if (!res.ok) setAviso("La dirección no pudo contestar ahora mismo; queda anotado.");
            else setAviso(null);
        } catch {
            setAviso("Sin conexión con el chat; se reintenta solo.");
        } finally {
            void cargar(true);
        }
    }, [cargar]);

    const enviarMensaje = useCallback(async (
        datos: { texto: string; modelo: string; canales: CanalId[] },
        previo?: EnvioLocal,
    ) => {
        const iniciadoEnMs = Date.now();
        const local: EnvioLocal = {
            mensaje: previo?.mensaje ?? {
                id: `local-${iniciadoEnMs}`,
                t: new Date(iniciadoEnMs).toISOString(),
                de: "alex",
                rol: "alex",
                tipo: "mensaje",
                texto: datos.texto,
                canal: "mando",
                modelo: datos.modelo,
                canales: datos.canales,
            },
            iniciadoEnMs,
            estado: "enviando",
        };
        setEnvioLocal(local);
        setEnviando(true);
        try {
            const res = await fetch("/api/mando/director-chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accion: "decir", ...datos }),
            });
            if (!res.ok) throw new Error("envío rechazado");
            setAviso(null);
        } catch {
            let enviadoPorEspejo = false;
            if (canalActivo === "principal" && espejoDisponible()) {
                try {
                    const resp = await clienteEspejoRef.current!.enviar(
                        {
                            fuente: "direccion",
                            accion: "decir",
                            texto: datos.texto,
                            modelo: datos.modelo,
                            canales: datos.canales,
                        },
                        { id: "direccion", nombre: "Principal" },
                    );
                    if (resp.ok) {
                        enviadoPorEspejo = true;
                        setAviso(null);
                    } else if (resp.codigo && resp.codigo in TEXTOS_SIN_RED) {
                        setAviso(TEXTOS_SIN_RED[resp.codigo]);
                    } else {
                        setAviso(resp.error || "No se pudo enviar por el espejo.");
                    }
                } catch {
                    setAviso("Ni la Mac ni el A1 responden; el borrador se conserva.");
                }
            } else {
                setAviso("El mensaje no se envió; puedes reintentarlo.");
            }
            if (!enviadoPorEspejo) {
                setBorradorAtajo({ id: Date.now(), texto: datos.texto });
                setEnvioLocal((actual) => actual?.mensaje.id === local.mensaje.id
                    ? { ...actual, estado: "fallo" }
                    : actual);
            }
        } finally {
            setEnviando(false);
            void cargar(true);
        }
    }, [cargar, canalActivo]);

    // Mensajes que se pintan: los de la Mac y, si no responde, los del espejo del A1.
    const todosLosMensajes = useMemo(() => {
        if (canalActivo !== "principal" || espejoMensajes.length === 0) return mensajes;
        return fusionarFeed(mensajes, espejoMensajes).slice(-MAX_VISTOS_CANAL);
    }, [canalActivo, mensajes, espejoMensajes]);
    const conOpciones = useMemo(() => idConOpcionesAbiertas(todosLosMensajes), [todosLosMensajes]);
    const dePestana = useMemo(() => filtrarFeed(todosLosMensajes, filtro), [todosLosMensajes, filtro]);
    const chipActivo = chips[filtro] ?? FILTRO_TODOS;
    // La hora se toma con cada cambio del feed (cada 10 s como mucho): basta para «Última hora» y «Hoy».
    const ahoraMs = useMemo(() => Date.now(), [todosLosMensajes]); // eslint-disable-line react-hooks/exhaustive-deps
    const opciones = useMemo(
        () => opcionesDeFiltro(filtro, dePestana, ahoraMs, chipActivo),
        [filtro, dePestana, ahoraMs, chipActivo],
    );
    const visibles = useMemo(() => aplicarFiltro(dePestana, chipActivo, ahoraMs), [dePestana, chipActivo, ahoraMs]);
    const elegirChip = useCallback((id: string) => {
        setChips((previos) => {
            const nuevos = { ...previos, [filtro]: id };
            if (id === FILTRO_TODOS) delete nuevos[filtro];
            guardarFiltros(nuevos);
            return nuevos;
        });
    }, [filtro]);
    const ultimoVisible = visibles.length > 0 ? visibles[visibles.length - 1] : null;
    // La identidad del último mensaje y el largo de su texto, no la longitud de la lista:
    // con el recorte a MAX_VISTOS_CANAL, cada mensaje nuevo saca otro y `length` nunca cambia.
    const ultimoId = ultimoVisible?.id ?? ultimoVisible?.t ?? "";
    const ultimoLargo = ultimoVisible?.texto.length ?? 0;

    // El «Responder con» de cada mensaje arranca con lo último que usó Alex:
    // su elección guardada, si no el último modelo del feed, si no el de defecto.
    const modeloPreferido = modeloGuardado()
        || (ultimoModelo.trim() !== "" ? ultimoModelo : "")
        || MODELO_DIRECTOR_DEFECTO;
    const modelosConMotores = useMemo(() => [
        ...MOTORES_DIRECTOR.map((m) => ({ id: m.id, nombre: m.nombre })),
        ...modelos,
    ], [modelos]);
    const nombrePensando = envioLocal?.mensaje.modelo
        ? modelosConMotores.find((modelo) => modelo.id === envioLocal.mensaje.modelo)?.nombre
            ?? envioLocal.mensaje.modelo
        : "La dirección";

    const alDesplazar = useCallback(() => {
        const nodo = listaRef.current;
        if (!nodo) return;
        const pegado = estaPegadoAlFinal(nodo);
        pegadoAlFinalRef.current = pegado;
        if (pegado) setNuevos(0);
    }, []);

    // Sigue al último aunque la lista esté recortada o el mensaje crezca por partes.
    useEffect(() => {
        const nodo = listaRef.current;
        if (!nodo) return;
        if (!pegadoAlFinalRef.current) return;
        nodo.scrollTop = nodo.scrollHeight;
        setNuevos(0);
    }, [ultimoId, ultimoLargo]);

    // Cuenta los mensajes que llegan mientras Alex lee más arriba (sin duplicar los ya vistos).
    useEffect(() => {
        let llegados = 0;
        for (const mensaje of todosLosMensajes) {
            const clave = mensaje.id || mensaje.t;
            if (vistosRef.current.has(clave)) continue;
            vistosRef.current.add(clave);
            llegados += 1;
        }
        if (primeraCargaRef.current) {
            primeraCargaRef.current = false;
            return;
        }
        if (llegados > 0 && !pegadoAlFinalRef.current) {
            setNuevos((previos) => previos + llegados);
        }
    }, [todosLosMensajes]);

    // Al desplegar (o al cargar la primera vez) siempre se abre por el último mensaje.
    useEffect(() => {
        if (!plegado) bajarAlFinal();
    }, [plegado, cargado, bajarAlFinal]);

    // Cuando Alex envía, su mensaje no puede quedarse fuera de vista.
    useEffect(() => {
        if (enviando || envioLocal) bajarAlFinal();
    }, [enviando, envioLocal, bajarAlFinal]);

    // Un mensaje que crece (texto por partes, imagen, bloque desplegado) también arrastra
    // el fondo, pero solo si Alex ya estaba pegado al final.
    useEffect(() => {
        if (plegado) return;
        const contenido = contenidoRef.current;
        if (!contenido || typeof ResizeObserver === "undefined") return;
        const observador = new ResizeObserver(() => {
            if (!pegadoAlFinalRef.current) return;
            const nodo = listaRef.current;
            if (nodo) nodo.scrollTop = nodo.scrollHeight;
        });
        observador.observe(contenido);
        return () => observador.disconnect();
    }, [plegado]);

    const alternar = () => {
        setPlegado((p) => {
            try {
                window.localStorage.setItem(CLAVE_PLEGADO, p ? "0" : "1");
            } catch { /* sin almacenamiento: se recuerda solo en memoria */ }
            return !p;
        });
    };

    return (
        <section
            role="region"
            aria-label="Dirección · chat del director"
            className="mc-cristal w-full p-3 text-left"
        >
            <button
                type="button"
                onClick={alternar}
                aria-expanded={!plegado}
                className="flex w-full cursor-pointer items-center gap-2 text-left"
            >
                {plegado
                    ? <ChevronRight className="h-4 w-4 text-violet-300" aria-hidden />
                    : <ChevronDown className="h-4 w-4 text-violet-300" aria-hidden />}
                <MessagesSquare className="h-4 w-4 text-violet-200" aria-hidden />
                <h2 className="text-sm font-semibold text-white/80">Dirección · chat del director</h2>
                {espejoMacCaida(macRespondio) && espejoDisponible() && (
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                        ESPEJO A1
                    </span>
                )}
            </button>
            {plegado ? null : (
                <div className="mt-3 flex flex-col gap-2.5">
                    <div
                        role="group"
                        aria-label="Canales de dirección"
                        className="flex flex-wrap items-center gap-1.5"
                    >
                        {canalesEspecializadosOrdenados().map((canal) => (
                            <button
                                key={canal.id}
                                type="button"
                                aria-pressed={canalActivo === canal.id}
                                onClick={() => setCanalActivo(canal.id)}
                                title={canal.descripcion}
                                className={`cursor-pointer rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                                    canalActivo === canal.id
                                        ? "border-violet-400/60 bg-violet-600/25 text-white"
                                        : "border-white/10 text-white/60 hover:bg-white/5 hover:text-white"
                                }`}
                            >
                                {canal.nombreCorto}
                                <span className="ml-1 text-[10px] text-white/45">{canal.botTelegram}</span>
                            </button>
                        ))}
                    </div>
                    <BarraEstadoPresidente
                        alAbrirAjustes={onAbrirAjustes}
                        alRecargarChat={() => void cargar(false)}
                    />
                    {canalActivo === "principal" ? (
                        <>
                            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filtrar el chat">
                                {FILTROS.map((f) => (
                                    <button
                                        key={f.id}
                                        type="button"
                                        role="tab"
                                        aria-selected={filtro === f.id}
                                        onClick={() => setFiltro(f.id)}
                                        className={`cursor-pointer rounded-full border px-2.5 py-1 text-[11px] ${filtro === f.id
                                            ? "border-violet-400/60 bg-violet-600/25 text-violet-100"
                                            : "border-white/10 text-white/50 hover:text-white/80"}`}
                                    >
                                        {f.etiqueta}
                                    </button>
                                ))}
                            </div>
                            <div
                                data-testid="contexto-pestana-chat-director"
                                className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10px] text-white/70"
                            >
                                <span className="font-medium text-violet-200">
                                    {perfilDePestana(filtro).titulo}:
                                </span>
                                <span>{perfilDePestana(filtro).enfoque}</span>
                                {perfilDePestana(filtro).herramientas.map((h) => (
                                    <span
                                        key={h}
                                        className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-white/75"
                                    >
                                        {h}
                                    </span>
                                ))}
                                {perfilDePestana(filtro).atajos.map((atajo) => (
                                    <button
                                        key={atajo.etiqueta}
                                        type="button"
                                        onClick={() =>
                                            setBorradorAtajo({ id: Date.now(), texto: atajo.plantilla })
                                        }
                                        className="cursor-pointer rounded border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-violet-100 hover:bg-violet-500/25"
                                    >
                                        {atajo.etiqueta}
                                    </button>
                                ))}
                            </div>
                    {opciones.length > 1 ? (
                        <div className="flex flex-wrap gap-1" role="group" aria-label={`Filtros de ${FILTROS.find((f) => f.id === filtro)?.etiqueta ?? filtro}`}>
                            {opciones.map((o) => (
                                <button
                                    key={o.id}
                                    type="button"
                                    aria-pressed={chipActivo === o.id}
                                    onClick={() => elegirChip(o.id)}
                                    className={`cursor-pointer rounded-md border px-2 py-0.5 text-[10px] transition-colors duration-150 ${chipActivo === o.id
                                        ? "border-amber-400/60 bg-amber-500/15 text-amber-100"
                                        : "border-white/10 text-white/45 hover:text-white/80"}`}
                                >
                                    {o.etiqueta} <span className="text-white/35">{o.cuenta}</span>
                                </button>
                            ))}
                        </div>
                    ) : null}
                    {aviso ? (
                        <p role="status" className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                            {aviso}
                        </p>
                    ) : null}
                    <div className="relative">
                        <div
                            ref={listaRef}
                            role="log"
                            aria-label="Mensajes del director"
                            onScroll={alDesplazar}
                            className="flex max-h-[min(340px,40vh)] flex-col overflow-y-auto"
                        >
                            <div ref={contenidoRef} className="flex flex-col gap-2">
                                {visibles.length === 0 && chipActivo !== FILTRO_TODOS ? (
                                    <p data-testid="filtro-vacio" className="flex flex-wrap items-center gap-2 text-[11px] text-white/50">
                                        Nada con «{etiquetaDeFiltro(chipActivo)}» en {FILTROS.find((f) => f.id === filtro)?.etiqueta ?? filtro}
                                        {dePestana.length > 0 ? ` (hay ${dePestana.length} sin el filtro)` : ""}.
                                        <button
                                            type="button"
                                            onClick={() => elegirChip(FILTRO_TODOS)}
                                            className="cursor-pointer rounded-md border border-amber-400/50 px-2 py-0.5 text-amber-100 hover:bg-amber-500/15"
                                        >
                                            Quitar el filtro
                                        </button>
                                    </p>
                                ) : visibles.length === 0 ? (
                                    <p className="text-[11px] text-white/40">
                                        {todosLosMensajes.length === 0
                                            ? "Nadie ha hablado todavía; empieza abajo."
                                            : filtro === "direccion"
                                                ? `Ningún director ha hablado en los últimos ${todosLosMensajes.length} mensajes del chat; escribe abajo al Director presidente.`
                                                : `Nada en esta pestaña entre los últimos ${todosLosMensajes.length} mensajes.`}
                                    </p>
                                ) : (
                                    visibles.map((m) => (
                                        <MensajeDelDirector
                                            key={m.id}
                                            mensaje={m}
                                            entregas={entregas[m.id]}
                                            detalles={detalles[m.id]}
                                            modelos={modelosConMotores}
                                            modeloPorDefecto={modeloPreferido}
                                            onResponder={(id, modelo) => void publicar({ accion: "responder", respondeA: id, modelo })}
                                            onReenviar={(id, canales) => void publicar({ accion: "reenviar", reenviar: id, canales })}
                                            ocupado={enviando}
                                            onElegir={m.id === conOpciones ? (texto) => void enviarMensaje({
                                                texto,
                                                modelo: MODELO_DIRECTOR_DEFECTO,
                                                canales: ["director-presidente"],
                                            }) : undefined}
                                        />
                                    ))
                                )}
                            </div>
                        </div>
                        {nuevos > 0 ? (
                            <button
                                type="button"
                                onClick={bajarAlFinal}
                                aria-label={`Bajar al último mensaje (${nuevos} nuevos)`}
                                className="absolute bottom-2 right-2 cursor-pointer rounded-full border border-violet-400/60 bg-violet-600/90 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg"
                            >
                                ↓ {nuevos} nuevos
                            </button>
                        ) : null}
                    </div>
                    {cargado ? (
                        <CompositorDirector
                            modelos={modelos}
                            ultimoModelo={ultimoModelo}
                            enviando={enviando}
                            borradorExterno={borradorAtajo}
                            onEnviar={({ texto, modelo, canales }) => {
                                bajarAlFinal();
                                void enviarMensaje({ texto, modelo, canales });
                            }}
                        />
                    ) : (
                        <p className="text-[11px] text-white/40">Leyendo el chat…</p>
                    )}
                    <ArchivosCanal
                        canal="principal"
                        onPedirCambio={(texto) => setBorradorAtajo({ id: Date.now(), texto })}
                    />
                        </>
                    ) : (
                        <PanelChatEspecializado canal={canalActivo} modo="integrado" />
                    )}
                </div>
            )}
        </section>
    );
}
