"use client";

/**
 * Control entre mis neuronas · la banda visible y el permiso de ESTE aparato (ORD1114P · contrato
 * control-remoto-entre-neuronas §2.4 y permisos-y-control-del-dispositivo §5).
 *
 * `BandaControl` (montada en el layout): mientras otra neurona opera esta, una banda fija dice quién y
 * con qué nivel; un toque la termina y apaga el permiso. En la Mac enseña además el modo de pruebas de llamadas armado.
 * `ControlEntreNeuronasPanel` (en Permisos de antenas): el interruptor, apagado de fábrica, el nivel, los
 * aparatos aceptados y los que piden serlo, con su código para compararlo con el del otro aparato.
 *
 * La banda vive en la web: el indicador y la parada que no dependen de la página son trabajo nativo
 * (Rust/Kotlin) pendiente. Nada aquí pide ni concede permisos del sistema.
 */

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import type { LimiteSesion, PermisoControl, SesionActiva } from "@/lib/control-remoto/sesion";
import { registroGlobal, type SesionSaliente } from "@/lib/control-remoto/registro-sesiones";
import { leerVentanasActivas, suscribirVentanasActivas, type VentanaControlViva } from "@/lib/control-remoto/ventanas-activas";
import type { EstadoApp } from "@/lib/banco-llamadas/actor";
import type { MetricasCalidad } from "@/lib/control-remoto/calidad";
import { ENLACES_CONTROL, textoEnlace } from "@/lib/nativa/permisos-enlaces";
import { pasosQueFaltan } from "@/lib/banco-llamadas/pasos";
import {
    COSAS_QUE_FALTAN,
    abrirAjusteNativo,
    aceptarControladorNativo,
    capacidadesNativas,
    controladoresAceptadosNativos,
    estadoIndicadorNativo,
    prepararIndicadorNativo,
    quitarControladorNativo,
    type AjusteQueFalta,
    type CapacidadesNativas,
    type CosaQueFalta,
    type EstadoIndicador,
} from "@/lib/control-remoto/nativo";
import { BOTON_FALTA, PALABRAS_FALTA, palabrasMotivo, palabrasTopeLimite, textoOpcionLimite } from "@/lib/control-remoto/palabras";
import { AJUSTES_CONTROL_DEFECTO, leerAjustesControl, type AjustesControl } from "@/lib/control-remoto/ajustes-aparato";
import { quienControla, type QuienControla } from "@/lib/control-remoto/quien-controla";
import { origenGlobal } from "@/lib/control-remoto/pantalla-origen";
import { AjustesIndicadorControl, EVENTO_AJUSTES_CONTROL, type SesionIndicador } from "./ajustes-indicador";
import { PuntoColor, PuntoControl } from "./punto-control";
import { MandosPanel } from "./mandos-panel"; // CRU1214F
import { PLANTILLAS } from "@/lib/control-remoto/mando-catalogo";
import type { Via } from "@/lib/control-remoto/mando-modelo";
import { colorDe } from "@/lib/neurons/color-publico";
import { colorPublicoDeNeurona } from "@/lib/neurons/color-publico-ajuste";
import { AparatoDeNeurona, aparatosDe, neuronasParaElegir, type NeuronaParaElegir } from "@/lib/neurons/aparatos-de-neurona";
// CTL1128 · piezas de organizar: secciones desplegables y acomodables, listas ordenables, filas de ajuste y tarjetas uniformes.
import { SeccionesAcomodables, type SeccionAcomodable } from "@/components/organizar/secciones-acomodables";
import { ListaOrdenable } from "@/components/organizar/lista-ordenable";
import { FilaAjuste, Interruptor } from "@/components/organizar/fila-ajuste";
import { BotonAccion, EtiquetaEstado, TarjetaAparato, type AccionTarjeta } from "@/components/organizar/tarjeta-aparato";
import { agruparRepetidos, textoVisto } from "@/lib/organizar/listas";

// UNI1115M: el anfitrión (ventana, sesión, vídeo) se carga solo al abrir una ventana; el panel no lo arrastra.
const abrirVentanaControl = (neurona: string, nombre: string) => void import("./anfitrion-control").then((m) => m.abrirVentanaControl(neurona, nombre));
const abrirPaginaControl = (neurona: string, nombre: string) => void import("./anfitrion-control").then((m) => m.abrirPaginaControl(neurona, nombre));
const terminarControlDe = (neurona: string) => import("./anfitrion-control").then((m) => m.terminarControlDe(neurona));
const terminarTodosControles = () => import("./anfitrion-control").then((m) => m.terminarTodosControles());
const VACIO_SALIENTES: readonly SesionSaliente[] = [];
const VACIO_VENTANAS: readonly VentanaControlViva[] = [];
const suscribirSalientesVacio = () => () => undefined;

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function useCambios(): number {
    const [n, setN] = useState(0);
    useEffect(() => {
        const f = () => setN((x) => x + 1);
        if (typeof window === "undefined" || typeof window.addEventListener !== "function") return; // entornos sin eventos (pruebas)
        window.addEventListener("starseed:control-neuronas-cambio", f);
        const t = setInterval(f, 10_000); // CTL1119A: latido de la neurona que controla; la sesión cae a los 45 s sin latidos
        return () => {
            window.removeEventListener("starseed:control-neuronas-cambio", f);
            clearInterval(t);
        };
    }, []);
    return n;
}

function hhmm(t: number): string {
    return new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// ── CTL1119A · límite de tiempo elegido al ACEPTAR (parte 2 de 2) ──────────────────────────────

export type OpcionLimite = "sin-limite" | "15-min" | "1-hora" | "hasta";

export const OPCIONES_LIMITE: ReadonlyArray<{ valor: OpcionLimite; texto: string }> = [
    { valor: "sin-limite", texto: textoOpcionLimite("sin-limite") },
    { valor: "15-min", texto: textoOpcionLimite("15-min") },
    { valor: "1-hora", texto: textoOpcionLimite("1-hora") },
    { valor: "hasta", texto: textoOpcionLimite("hasta") },
];

export type ResultadoLimite = { ok: true; fin: number | null } | { ok: false; motivo: string };

/** PURA. En propia manda la persona; en ajena o pública el tope del filtro del dueño nunca se supera. */
export function opcionesPara(propia: boolean, topeMin: number | null): OpcionLimite[] {
    if (propia || topeMin === null) return ["sin-limite", "15-min", "1-hora", "hasta"];
    const permitidas: OpcionLimite[] = ["15-min"];
    if (topeMin >= 60) permitidas.push("1-hora");
    permitidas.push("hasta");
    return permitidas;
}

/** PURA. En neuronas ajenas o públicas el defecto es el límite corto, nunca «sin límite». */
export function opcionInicial(propia: boolean, topeMin: number | null): OpcionLimite {
    return propia ? "sin-limite" : "15-min";
}

/** PURA. Convierte la elección en hora de fin, o explica por qué no es válida. */
export function finElegido(opcion: OpcionLimite, hora: string, ahora: number, topeMin: number | null, propia: boolean): ResultadoLimite {
    if (opcion === "sin-limite") {
        if (!propia && topeMin !== null) return { ok: false, motivo: "El dueño no permite dejar el control sin límite." };
        return { ok: true, fin: null };
    }
    let fin: number;
    if (opcion === "15-min") fin = ahora + 15 * 60_000;
    else if (opcion === "1-hora") fin = ahora + 60 * 60_000;
    else {
        const partes = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hora.trim());
        if (!partes) return { ok: false, motivo: "Escribe la hora como HH:MM." };
        fin = new Date(ahora).setHours(Number(partes[1]), Number(partes[2]), 0, 0);
        if (fin <= ahora) fin += 24 * 60 * 60_000;
    }
    if (!propia && topeMin !== null && fin - ahora > topeMin * 60_000) {
        // CTL1119A: el tope del dueño RECORTA lo elegido; nunca se guarda un límite mayor del que permite.
        fin = ahora + topeMin * 60_000;
    }
    return { ok: true, fin };
}

/** PURA. La elección de la persona en la forma que guarda la aceptación (`Controlador.limite`). */
export function limiteDeOpcion(opcion: OpcionLimite, hora: string): LimiteSesion {
    if (opcion === "sin-limite") return { tipo: "sin-limite" };
    if (opcion === "15-min") return { tipo: "minutos", minutos: 15 };
    if (opcion === "1-hora") return { tipo: "minutos", minutos: 60 };
    return { tipo: "hasta", hora };
}

/** PURA. Texto del punto de color mientras quede límite; «sin límite» no muestra nada. */
export function textoRestante(fin: number | null | undefined, ahora: number): string | null {
    if (fin === null || fin === undefined) return null;
    const minutos = Math.max(0, Math.ceil((fin - ahora) / 60_000));
    if (minutos === 0) return "Límite alcanzado";
    if (minutos < 60) return `Quedan ${minutos} min`;
    return `Hasta las ${hhmm(fin)} · quedan ${Math.floor(minutos / 60)} h`;
}

interface DatosDelDueño {
    cuenta?: string;
    publico?: boolean;
    visibilidad?: string;
    limiteMaxMin?: number;
    filtro?: { maxMin?: number };
}

/** PURA. Tope que puso el dueño del aparato ajeno; `null` significa que él permite sin límite. */
export function topeMinimos(datos: DatosDelDueño, miCuenta: string | null): number | null {
    if (!miCuenta || datos.cuenta === miCuenta) return null;
    const declarado = datos.filtro?.maxMin ?? datos.limiteMaxMin;
    if (typeof declarado === "number" && Number.isFinite(declarado)) return Math.max(1, Math.min(1440, Math.floor(declarado)));
    return datos.publico === true || datos.visibilidad === "publica" || datos.visibilidad === "público" ? 15 : null;
}

const CLAVE_LIMITES_CONTROL = "starseed.control-limites.v1";

function leerFinesGuardados(): Record<string, number> {
    try {
        const crudo = window.localStorage.getItem(CLAVE_LIMITES_CONTROL);
        if (!crudo) return {};
        const datos: unknown = JSON.parse(crudo);
        if (!datos || typeof datos !== "object" || Array.isArray(datos)) return {};
        const salida: Record<string, number> = {};
        for (const [huella, fin] of Object.entries(datos)) {
            if (/^[0-9a-f]{16,128}$/i.test(huella) && typeof fin === "number" && Number.isFinite(fin)) salida[huella] = fin;
        }
        return salida;
    } catch {
        return {};
    }
}

function guardarFin(huella: string, fin: number | null): void {
    try {
        const fines = leerFinesGuardados();
        if (fin === null) delete fines[huella];
        else fines[huella] = fin;
        window.localStorage.setItem(CLAVE_LIMITES_CONTROL, JSON.stringify(fines));
    } catch {
        /* sin almacenamiento (pruebas): el límite vive mientras dure el montaje */
    }
}

/** (CAL1115I) La plataforma de ESTE aparato, para que lo que falta se diga con las palabras de su sistema. */
export function plataformaLocal(ua?: string): "Android" | "macOS" | "otra" {
    const t = ua ?? (typeof navigator !== "undefined" ? navigator.userAgent || "" : "");
    if (/android/i.test(t)) return "Android";
    if (/mac os x|macintosh/i.test(t) && !/iphone|ipod|ipad/i.test(t)) return "macOS";
    return "otra";
}

/** (CAL1115I) Lo que falta, con la plataforma donde se enseña: el diálogo de Android solo se nombra en Android. */
export function textoFalta(c: CosaQueFalta, plataforma: string): { falta: string; boton: string } {
    if (c === "interruptor") {
        const donde = plataforma === "Android" ? "el diálogo de Android" : plataforma === "macOS" ? "el aviso de macOS" : "el aviso del sistema";
        return { falta: `Falta tu «Sí» en ${donde} para dejar que otras neuronas controlen este aparato.`, boton: "Activar el permiso en este aparato" };
    }
    if (c === "notificaciones") {
        return { falta: "Las notificaciones de StarSeed están sin permitir: sin ellas no hay aviso fijo con «Terminar».", boton: "Permitir notificaciones" };
    }
    const android = plataforma === "Android";
    return {
        falta: android
            ? "«Mostrar sobre otras apps» está sin permitir: sin él no hay borde rojo ni pastilla «Terminar»."
            : "El permiso para dibujar sobre otras ventanas está sin dar: sin él no hay borde rojo ni pastilla «Terminar».",
        boton: android ? "Abrir Ajustes de «Mostrar sobre otras apps»" : "Abrir los ajustes de este permiso",
    };
}

/** (CAL1115I) Quién controla a quién, en palabras, para los tres sitios del panel. */
/** CTL1118B / CTL1118G: con el control apagado nadie opera este aparato aunque figure aceptado; «Quitar permiso» lo apaga, «Terminar» no. */
export const TEXTO_CONTROL_APAGADO = "El control está apagado en este aparato: nadie puede operarlo, aunque esté aceptado, hasta que lo enciendas. «Quitar permiso» lo apaga; «Terminar» solo corta la sesión y lo deja encendido.";
/** CTL1118G: «Terminar» solo cortó la sesión. */
export const TEXTO_TERMINADO = "Sesión terminada. El permiso sigue encendido y quien controlaba sigue aceptado: solo una persona, desde el otro aparato, puede volver a abrirla. Si quieres cortar el acceso, pulsa «Quitar permiso».";
/** CTL1118G: «Quitar permiso» cerró la sesión y apagó el permiso de este aparato. */
export const TEXTO_PERMISO_QUITADO = "Control apagado en este aparato: la sesión se cerró y nadie puede operarlo, aunque esté aceptado, hasta que lo enciendas.";

export const quienOpera = {
    esteAparatoPide: (otro: string, codigo: string | null) =>
        `Vas a operar ${otro} desde este aparato; en ${otro} tienen que aceptar el código ${codigo ?? "de este aparato"}.`,
    // CTL1117J · S2: la verdad de lo que concede aceptar: con «Control total» es todo el aparato, apps incluidas.
    otroPide: (otro: string, alcance: "total" | "protegido" = "total") =>
        alcance === "total"
            ? `${otro} quiere operar ESTE aparato; si aceptas, podrá ver la pantalla y operar todo el aparato, apps incluidas (también los ajustes y los permisos).`
            : `${otro} quiere operar ESTE aparato; si aceptas, podrá ver la pantalla y tocarla, pero no las ventanas de permisos, instalador ni ajustes («Protegido»).`,
    puedeOperarEste: (otro: string) => `Puede operar este aparato: ${otro}`,
    esteAparatoPuede: (otro: string) => `Este aparato puede operar: ${otro}`,
};

function esCosa(x: string): x is CosaQueFalta {
    return (COSAS_QUE_FALTAN as readonly string[]).includes(x);
}

function haceCuanto(ms: number): string {
    const s = Math.round(ms / 1000);
    return s < 90 ? `hace ${s} s` : `hace ${Math.round(s / 60)} min`;
}

/**
 * (IND1115F) Lo que falta en ESTE aparato para enseñar el indicador, con un botón por cada cosa, y por qué se negó la
 * última sesión. Solo dice lo que Rust sabe (y desde cuándo): si no falta nada y nada se negó, no sale.
 */
export function FaltasIndicador({ estado, onPedir, plataforma }: { estado: EstadoIndicador | null; onPedir: (que: CosaQueFalta) => void; plataforma?: string }) {
    if (!estado) return null;
    const plat = plataforma ?? plataformaLocal();
    const conocidas = estado.falta.filter(esCosa);
    const otras = estado.falta.filter((x) => !esCosa(x));
    const r = estado.ultimoRechazo;
    if (!conocidas.length && !otras.length && !r) return null;
    return (
        <section aria-label="Lo que falta en este aparato" className="rounded-xl border border-amber-400/35 bg-amber-400/[0.06] px-3 py-2 text-[12px] text-white/80 sm:px-4" data-testid="faltas-indicador">
            {(conocidas.length > 0 || otras.length > 0) && <p className="pt-1.5 text-[13px] font-semibold text-amber-100">Para que otra neurona pueda controlar este aparato falta:</p>}
            <ul className="divide-y divide-amber-400/15">
                {conocidas.map((c) => (
                    <li key={c} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2.5" data-testid={`falta-${c}`}>
                        <span className="min-w-0 flex-1 basis-56 leading-snug">{textoFalta(c, plat).falta}</span>
                        <button
                            type="button"
                            onClick={() => onPedir(c)}
                            className="min-h-9 cursor-pointer whitespace-normal rounded-lg bg-amber-400/90 px-3 py-1.5 text-[12px] font-semibold text-black transition-colors hover:bg-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-200 max-sm:w-full [@media(pointer:coarse)]:min-h-11"
                        >
                            {textoFalta(c, plat).boton}
                        </button>
                    </li>
                ))}
                {otras.map((x) => (
                    <li key={x} className="py-2.5 leading-snug">
                        {x}
                    </li>
                ))}
            </ul>
            {r && (
                <p className="border-t border-amber-400/15 py-2 text-white/60" data-testid="ultimo-rechazo">
                    Última sesión negada {haceCuanto(r.haceMs)} por falta de indicador · paso: {r.paso || "-"}
                    {r.error ? ` · ${r.error}` : ""}
                    {r.falta.length ? ` · faltaba: ${r.falta.join(", ")}` : ""}
                </p>
            )}
        </section>
    );
}


/**
 * (UNI1115M) Pantalla y entrada en ESTE aparato (tableta Android): lo que falta para que otra neurona la vea y la toque,
 * con un botón por cada cosa (`control_abrir_ajuste`: abre la pantalla de Ajustes o el diálogo nativo; lo hace la
 * PERSONA), el interruptor «Ver la pantalla sin preguntar en cada sesión», quién está aceptado para tocar y si la
 * pantalla o la entrada se usan ahora mismo. Sin app nativa o sin soporte no sale. Nada aquí concede nada.
 */
export function PantallaYEntradaEsteAparato({ caps, aceptados, pantallaEnUso, entradaEnUso, onAjuste }: {
    caps: CapacidadesNativas | null;
    aceptados: { huella: string; nombre: string; codigo: string }[] | null;
    pantallaEnUso: boolean;
    entradaEnUso: boolean;
    onAjuste: (cual: AjusteQueFalta) => void;
}) {
    if (!caps) return null;
    const faltas = caps.falta.filter((f): f is AjusteQueFalta => f in PALABRAS_FALTA && f !== "consentimiento-pantalla");
    const otras = caps.falta.filter((f) => !(f in PALABRAS_FALTA));
    const enUso = pantallaEnUso || entradaEnUso;
    return (
        <section aria-label="Ver y tocar este aparato desde otra neurona" className="rounded-xl border border-sky-400/25 bg-sky-400/[0.04] px-3 text-[12px] text-white/80 sm:px-4" data-testid="pantalla-entrada-aparato">
            <p className="pt-3 text-[13px] font-semibold text-sky-100">Ver y tocar este aparato desde otra neurona</p>
            <div className="divide-y divide-white/10">
                {faltas.map((f) => (
                    <FilaAjuste
                        key={f}
                        testId={`falta-ajuste-${f}`}
                        rotulo={PALABRAS_FALTA[f]}
                        // (FAC1116) Qué pantalla se abre y qué pulsar allí, en las palabras de Android.
                        descripcion={<span data-testid={`pasos-${f}`}>{textoEnlace(ENLACES_CONTROL[f as keyof typeof ENLACES_CONTROL])}</span>}
                        control={
                            // CTL1118L: lo que falta en un Linux (sesión X11) no se arregla en un panel de Ajustes: sin botón.
                            BOTON_FALTA[f] ? (
                                <button
                                    type="button"
                                    onClick={() => onAjuste(f)}
                                    className="min-h-9 cursor-pointer whitespace-normal rounded-lg bg-sky-400/90 px-3 py-1.5 text-[12px] font-semibold text-black transition-colors hover:bg-sky-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-200 [@media(pointer:coarse)]:min-h-11"
                                >
                                    {BOTON_FALTA[f]}
                                </button>
                            ) : null
                        }
                    />
                ))}
                {otras.map((f) => (
                    <p key={f} className="py-3 leading-snug">
                        {palabrasMotivo(f)}
                    </p>
                ))}
                <FilaAjuste
                    rotulo="Ver la pantalla sin preguntar en cada sesión"
                    descripcion="Se cambia en un diálogo de este aparato: solo tú puedes decir «Sí»."
                    interruptor={{ marcado: caps.pantalla.sinPreguntar, onCambio: () => onAjuste("consentimiento-pantalla") }}
                />
                <FilaAjuste
                    rotulo="Uso de la pantalla y la entrada"
                    descripcion={
                        <span data-testid="aceptados-entrada">
                            {aceptados && aceptados.length > 0
                                ? `Aceptadas para tocar este aparato: ${aceptados.map((a) => `${a.nombre} (código ${a.codigo})`).join(", ")}.`
                                : "Ninguna neurona está aceptada para tocar este aparato. Al aceptar una de arriba, este aparato te enseñará su código en un diálogo."}
                        </span>
                    }
                    control={
                        <span data-testid="uso-pantalla-entrada" className={enUso ? "rounded-full bg-rose-500/20 px-2.5 py-1 font-medium text-[#ff8a9c]" : "rounded-full bg-white/5 px-2.5 py-1 text-white/60"}>
                            Ahora mismo: {pantallaEnUso ? "otra neurona está viendo la pantalla" : "nadie ve la pantalla"} · {entradaEnUso ? "otra neurona puede tocarla" : "nadie la toca"}.
                        </span>
                    }
                />
            </div>
        </section>
    );
}

export function BandaControl() {
    const router = useRouter();
    const n = useCambios();
    const [sesion, setSesion] = useState<SesionActiva | null>(null);
    const [permiso, setPermiso] = useState<PermisoControl | null>(null);
    const [ajustes, setAjustes] = useState<AjustesControl>(AJUSTES_CONTROL_DEFECTO);
    // CTL1117I: ¿hay indicador nativo (app Android con control de pantalla)? Misma detección que apaga los ajustes del panel. null = aún no se sabe.
    const [hayNativo, setHayNativo] = useState<boolean | null>(null);
    const [banco, setBanco] = useState<{ con: string; hasta: number; restantes: number } | null>(null);
    const [fines, setFines] = useState<Record<string, number>>({});

    useEffect(() => {
        setFines(leerFinesGuardados());
    }, [n]);

    useEffect(() => {
        const t = setTimeout(() => {
            void import("@/lib/control-remoto/canal").then((c) => c.iniciarCanalControl()).catch(() => undefined);
            // LAB1220F · el oyente de órdenes de prueba universales (firmadas por la cuenta), con el mundo real del banco.
            void import("@/lib/banco-llamadas/orden-universal-real").then((u) => u.arrancarOrdenUniversalReal()).catch(() => undefined);
            // PSP1224A · si una prueba dejó la VPN encendida al recargarse la página, se apaga.
            void import("@/lib/banco-llamadas/vpn-banco").then((v) => v.restaurarVpnPendiente()).catch(() => undefined);
            // LAB1220G · la tanda de madrugada de la matriz de pruebas (apagada por defecto; sin ronda abierta conocida no corre).
            void import("@/lib/banco-llamadas/pruebas-malla-real").then((p) => p.iniciarTareaProgramada()).catch(() => undefined);
        }, 3000);
        const abrir = (e: Event) => {
            const ruta = (e as CustomEvent<{ ruta?: string }>).detail?.ruta;
            if (typeof ruta === "string" && /^\/[a-z0-9_\-/]{0,120}$/.test(ruta) && !ruta.includes("//") && !ruta.includes("..")) router.push(ruta);
        };
        window.addEventListener("starseed:control-abrir-ruta", abrir);
        return () => {
            clearTimeout(t);
            window.removeEventListener("starseed:control-abrir-ruta", abrir);
        };
    }, [router]);

    useEffect(() => {
        void import("@/lib/control-remoto/canal").then((c) => {
            setSesion(c.puertaControl()?.sesionActiva() ?? null);
            try {
                setPermiso(c.leerPermisoLocal());
            } catch {
                setPermiso(null);
            }
        });
        void import("@/lib/banco-llamadas/app").then((b) => setBanco(b.estadoBanco()));
    }, [n]);

    // CTL1117I: el indicador (punto u oculto) es de este aparato; se vuelve a leer cuando el panel de ajustes lo cambia.
    useEffect(() => {
        let vivo = true;
        const leer = () => void leerAjustesControl().then((a) => vivo && setAjustes(a));
        leer();
        window.addEventListener(EVENTO_AJUSTES_CONTROL, leer);
        return () => {
            vivo = false;
            window.removeEventListener(EVENTO_AJUSTES_CONTROL, leer);
        };
    }, []);

    useEffect(() => {
        let vivo = true;
        void capacidadesNativas().then((c) => vivo && setHayNativo(c !== null));
        return () => {
            vivo = false;
        };
    }, []);

    // CTL1118G: «Terminar» solo corta la sesión (el permiso sigue); «Quitar permiso» corta y además apaga el permiso de ESTE aparato.
    const terminar = useCallback(() => {
        void import("@/lib/control-remoto/canal").then((c) => c.puertaControl()?.terminar());
    }, []);
    const quitarPermiso = useCallback(() => {
        void import("@/lib/control-remoto/canal").then((c) => c.puertaControl()?.quitarPermiso());
    }, []);
    const apagarBanco = useCallback(() => {
        void import("@/lib/banco-llamadas/app").then((b) => b.apagarBanco("apagar"));
    }, []);

    // CTL1117I: ya no hay banda roja. Con `indicador=punto`, un punto en la esquina con el color de quien controla (y su panelito);
    // con `oculto` no se dibuja nada: quién controla y «Terminar» siguen en el panel de ajustes de control.
    const quienBase = quienControla(sesion, permiso);
    // CTL1119B: obtener métricas de calidad del lado del aparato
    const [calidadAparato, setCalidadAparato] = useState<MetricasCalidad | undefined>(undefined);
    useEffect(() => {
        if (!quienBase) {
            setCalidadAparato(undefined);
            return;
        }
        const o = origenGlobal();
        const int = setInterval(() => {
            setCalidadAparato(o.calidad() ?? undefined);
        }, 500);
        return () => clearInterval(int);
    }, [quienBase?.neurona]);
    const quien = quienBase ? { ...quienBase, calidad: calidadAparato } : null;
    // CTL1119A: si al aceptar se puso límite, el punto de color lo dice mientras quede tiempo.
    const finSesion = sesion ? (sesion as SesionActiva & { fin?: number | null }).fin ?? fines[sesion.de] ?? null : null;
    const resto = sesion ? textoRestante(finSesion, Date.now()) : null;
    // Con indicador nativo (se ve en todo el aparato) la web NO pinta el suyo: solo uno. El panel de ajustes sigue diciendo quién controla.
    const verPunto = !!quien && ajustes.indicador === "punto" && hayNativo === false;
    if (!verPunto && !banco) return null;
    return (
        <>
            {verPunto && quien && <PuntoControl quien={quien} onTerminar={terminar} onQuitarPermiso={quitarPermiso} />}
            {verPunto && quien && resto && (
                <span
                    data-testid="punto-limite-restante"
                    className="pointer-events-none fixed right-9 top-1 z-[2147482999] max-w-[calc(100vw-80px)] truncate rounded-full border border-white/15 bg-[#10131a]/95 px-2 py-0.5 text-right text-[12px] text-white/85"
                >
                    {resto}
                </span>
            )}
            {banco && (
                <div className="pointer-events-none fixed inset-x-0 top-0 z-[2147483000] flex flex-col items-center gap-1 p-2" data-testid="banda-control">
                    <div role="status" className="pointer-events-auto flex max-w-[calc(100vw-32px)] flex-wrap items-center gap-3 rounded-xl border-2 border-[#FFBF00] bg-[#1a1404]/95 px-4 py-2 text-sm text-white shadow-lg">
                        <span className="font-semibold text-[#FFBF00]">Modo de pruebas de llamadas</span>
                        <span>
                            llama a {banco.con.slice(0, 8)} · hasta las {hhmm(banco.hasta)} · quedan {banco.restantes}
                        </span>
                        <button onClick={apagarBanco} className="min-h-9 cursor-pointer rounded-lg bg-[#FFBF00] px-3 py-1 font-medium text-black transition-colors hover:bg-[#d9a200]">
                            Apagar
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}

const VIAS_MANDOS: Via[] = ["wifi-local", "malla"]; // CRU1214F

export function ControlEntreNeuronasPanel() {
    const n = useCambios();
    const [mandoActivo, setMandoActivo] = useState<string | null>(PLANTILLAS[0]?.id ?? null); // CRU1214F
    const [permiso, setPermiso] = useState<PermisoControl | null>(null);
    const [codigos, setCodigos] = useState<Record<string, string>>({});
    const [miCodigo, setMiCodigo] = useState<string | null>(null);
    const [destino, setDestino] = useState("");
    const [aviso, setAviso] = useState<string | null>(null);
    const [banco, setBanco] = useState<{ con: string; hasta: number; restantes: number } | null>(null);
    // BAN1115D: las neuronas de la cuenta (para elegir sin teclear el id) y lo que la app informa de sí misma
    const [neuronas, setNeuronas] = useState<Array<{ id: string; nombre: string; plataforma: string; online: boolean; visto?: number; variosAparatos?: boolean; aparatos?: AparatoDeNeurona[] }>>([]);
    const [informe, setInforme] = useState<EstadoApp | null>(null);
    const [indicador, setIndicador] = useState<EstadoIndicador | null>(null);
    // UNI1115M: pantalla y entrada de ESTE aparato (solo la app nativa de Android responde) y la espera de «Pedir controlarla»
    const [capsNat, setCapsNat] = useState<CapacidadesNativas | null>(null);
    const [aceptadosNat, setAceptadosNat] = useState<{ huella: string; nombre: string; codigo: string }[] | null>(null);
    const [uso, setUso] = useState({ pantalla: false, entrada: false });
    const [sesionAct, setSesionAct] = useState<SesionActiva | null>(null); // CTL1117I: quién controla ahora (aunque el punto esté oculto)
    const [sesionesEntrantes, setSesionesEntrantes] = useState<SesionActiva[]>([]);
    const [esperando, setEsperando] = useState<string | null>(null);
    const [alcance, setAlcance] = useState<"total" | "protegido">("total"); // CTL1117J · S2
    const [elegidas, setElegidas] = useState<Record<string, OpcionLimite>>({}); // CTL1119A
    const [horas, setHoras] = useState<Record<string, string>>({}); // CTL1119A
    const [miCuenta, setMiCuenta] = useState<string | null>(null); // CTL1119A
    const [aparatoSeleccionado, setAparatoSeleccionado] = useState<{ huella: string; nombre: string; so?: string; visto?: number } | null>(null);
    const salientesReg = useSyncExternalStore(
        typeof registroGlobal?.suscribir === "function" ? (cb) => registroGlobal.suscribir(cb) : suscribirSalientesVacio,
        typeof registroGlobal?.sesionesSalientes === "function" ? () => registroGlobal.sesionesSalientes() : () => VACIO_SALIENTES,
        () => VACIO_SALIENTES,
    );
    const ventanasVivas = useSyncExternalStore(
        suscribirVentanasActivas,
        leerVentanasActivas,
        () => VACIO_VENTANAS,
    );
    useEffect(() => {
        let vivo = true;
        const leer = () => void leerAjustesControl().then((a) => vivo && setAlcance(a.alcance));
        leer();
        // CTL1117J: hay montajes (y pruebas) con una `window` sin eventos; sin ellos se lee una vez y basta.
        const conEventos = typeof window !== "undefined" && typeof window.addEventListener === "function";
        if (conEventos) window.addEventListener(EVENTO_AJUSTES_CONTROL, leer);
        return () => {
            vivo = false;
            if (conEventos) window.removeEventListener(EVENTO_AJUSTES_CONTROL, leer);
        };
    }, []);
    const leerPantallaEntrada = useCallback(() => {
        void capacidadesNativas().then(setCapsNat);
        void controladoresAceptadosNativos().then(setAceptadosNat);
        void (async () => {
            const c = await import("@/lib/control-remoto/canal");
            const o = await import("@/lib/control-remoto/pantalla-origen");
            const puerta = c.puertaControl() as (ReturnType<typeof c.puertaControl> & { sesionesActivas?: () => SesionActiva[] }) | null;
            const listaSesiones =
                typeof puerta?.sesionesActivas === "function"
                    ? puerta.sesionesActivas()
                    : (() => {
                          const s = puerta?.sesionActiva();
                          return s ? [s] : [];
                      })();
            const ses = listaSesiones[0] ?? null;
            setUso({ pantalla: o.origenGlobal().enMarcha(), entrada: listaSesiones.some((s) => s.nivel === "controlar") });
            setSesionesEntrantes(listaSesiones);
            setSesionAct(ses);
        })().catch(() => undefined);
    }, []);
    const pedirAjuste = useCallback(
        async (cual: AjusteQueFalta) => {
            const r = await abrirAjusteNativo(cual);
            if (!r.ok && r.motivo) setAviso(palabrasMotivo(r.motivo) ?? `No se pudo abrir: ${r.motivo}`);
            // La persona contesta en Ajustes o en el diálogo: se vuelve a leer mientras tanto y al volver.
            for (const ms of [1500, 5000, 12000]) setTimeout(leerPantallaEntrada, ms);
        },
        [leerPantallaEntrada],
    );
    // «Pedir controlarla desde aquí» que termina en una sesión abierta: la ventana de control se abre sola.
    const reloj = useRef<ReturnType<typeof setInterval> | null>(null);
    useEffect(() => {
        if (!esperando) return;
        const objetivo = esperando;
        const t0 = Date.now();
        reloj.current = setInterval(() => {
            void import("@/lib/banco-llamadas/app").then((b) => {
                b.informarBanco(objetivo);
                const i = b.ultimoInforme();
                if (i?.sesion?.estado === "aceptada" && i.objetivo?.toLowerCase() === objetivo.toLowerCase()) {
                    abrirVentanaControl(objetivo, nombreRef.current(objetivo));
                    setEsperando(null);
                    setAviso(null); // CTL1124F: ya te aceptó; el «no te aceptó» viejo no se queda en pantalla
                } else if (i?.sesion?.estado === "rechazada" && i.objetivo?.toLowerCase() === objetivo.toLowerCase()) {
                    setAviso(`${nombreRef.current(objetivo)} no te aceptó${i.sesion.motivo ? `: ${palabrasMotivo(i.sesion.motivo) ?? i.sesion.motivo}` : "."}`);
                    setEsperando(null);
                } else if (Date.now() - t0 > 5 * 60_000) {
                    setAviso(`${nombreRef.current(objetivo)} no contestó en 5 minutos. Cuando acepte, pulsa «Abrir ventana de control».`);
                    setEsperando(null);
                }
            });
        }, 6000);
        return () => {
            if (reloj.current) clearInterval(reloj.current);
            reloj.current = null;
        };
    }, [esperando]);

    // IND1115F: lo que Rust sabe del indicador de este aparato (nada fuera de la app nativa).
    const leerIndicador = useCallback(() => void estadoIndicadorNativo().then(setIndicador), []);
    useEffect(() => {
        leerIndicador();
    }, [n, leerIndicador]);
    const pedirFalta = useCallback(
        async (que: CosaQueFalta) => {
            await prepararIndicadorNativo(que);
            // La persona contesta en el diálogo del sistema o en Ajustes: se vuelve a leer mientras tanto y al volver.
            for (const ms of [1500, 5000, 12000]) setTimeout(leerIndicador, ms);
        },
        [leerIndicador],
    );

    useEffect(() => {
        void (async () => {
            try {
                const nn = await import("@/lib/neurons/neurons");
                const yo = nn.thisDeviceId();
                const lista = await nn.listNeurons();
                const fichas: readonly { id: string; name?: string; capabilities?: unknown }[] = lista
                    .filter((x) => x.id !== yo && !x.isThisDevice)
                    .map((x) => ({ id: x.id, name: x.name, capabilities: x.capabilities }));
                // CTL1128: conexión y última vez de verdad (antes todas salían «conectada»).
                const vida = new Map(lista.map((x) => [x.id, x] as const));
                setNeuronas(
                    neuronasParaElegir(fichas, yo).map((n) => {
                        const fila = vida.get(n.id);
                        const visto = Math.max(Date.parse(fila?.last_seen_at ?? "") || 0, ...n.aparatos.map((a) => a.visto || 0));
                        const plat = (fila?.capabilities as unknown as { platform?: unknown } | undefined)?.platform;
                        return {
                        id: n.id,
                        nombre: n.nombre,
                        plataforma: n.aparatos.length > 0 ? n.aparatos[0].so || n.aparatos[0].medio || "" : typeof plat === "string" ? plat : "",
                        online: fila?.online === true,
                        visto: visto > 0 ? visto : undefined,
                        variosAparatos: n.variosAparatos,
                        aparatos: n.aparatos,
                        };
                    }),
                );
            } catch {
                setNeuronas([]); // sin lista: queda el campo del id
            }
        })();
    }, [n]);

    useEffect(() => {
        void import("@/lib/banco-llamadas/app").then((b) => setInforme(b.ultimoInforme()));
    }, [n]);

    // CTL1124F: si la otra neurona ya te aceptó, el texto viejo «X no te aceptó…» desaparece.
    useEffect(() => {
        if (informe?.sesion?.estado === "aceptada") setAviso((a) => (a && /no te aceptó/i.test(a) ? null : a));
    }, [informe?.sesion?.estado, informe?.objetivo]);

    useEffect(() => {
        void (async () => {
            const c = await import("@/lib/control-remoto/canal");
            const p = c.leerPermisoLocal();
            setPermiso(p);
            const f = await import("@/lib/chats-genesis/firma-aparato");
            const yo = await f.aparatoLocal().catch(() => null);
            setMiCodigo(yo?.codigo ?? null);
            const cs: Record<string, string> = {};
            for (const x of [...p.controladores, ...p.pendientes]) cs[x.huella] = await f.codigoDe(x.huella, x.cuenta).catch(() => "?");
            setCodigos(cs);
            const b = await import("@/lib/banco-llamadas/app");
            setBanco(b.estadoBanco());
            leerPantallaEntrada(); // UNI1115M: después de lo de arriba, no a la vez (dos importaciones dinámicas de canal a la vez)
        })();
    }, [n, leerPantallaEntrada]);

    // CTL1119A: la cuenta propia decide si el límite lo elige libremente la persona o manda el filtro del dueño.
    useEffect(() => {
        void import("@/lib/consumo/usuario").then((u) => u.uidActual()).then(setMiCuenta).catch(() => setMiCuenta(null));
    }, []);

    const nombreDe = useCallback(
        (id: string) => neuronas.find((x) => x.id.toLowerCase() === id.toLowerCase())?.nombre ?? "esa neurona",
        [neuronas],
    );

    const nombreRef = useRef(nombreDe);
    nombreRef.current = nombreDe;

    const cambiar = useCallback(async (f: (p: PermisoControl) => PermisoControl) => {
        const c = await import("@/lib/control-remoto/canal");
        const antes = c.leerPermisoLocal();
        const nuevo = f(antes);
        c.guardarPermisoLocal(nuevo);
        // CTL1118B: «revocar» solo cuando la persona APAGA (antes se repetía en cada guardado con el control ya apagado).
        if (antes.encendido && !nuevo.encendido) c.puertaControl()?.revocar("apagado-por-el-dueno");
    }, []);

    const aceptar = useCallback(
        async (huella: string, encender = false, opcion: OpcionLimite = "sin-limite", hora = "", topeMin: number | null = null, propia = true) => {
            const limite = finElegido(opcion, hora, Date.now(), topeMin, propia);
            if (!limite.ok) {
                setAviso(limite.motivo);
                return;
            }
            guardarFin(huella, limite.fin);
            const s = await import("@/lib/control-remoto/sesion");
            const c = await import("@/lib/control-remoto/canal");
            const antes = c.leerPermisoLocal();
            const quien = antes.pendientes.find((x) => x.huella === huella);
            // CTL1119A: el límite ELEGIDO se guarda en la aceptación (de ahí sale el fin de cada sesión); en una neurona
            // ajena o pública manda el filtro del dueño y `limiteNormalizado` lo recorta sin superarlo nunca.
            const filtro = propia
                ? undefined
                : {
                      porDefecto: { tipo: "minutos", minutos: Math.min(15, topeMin ?? 15) } as LimiteSesion,
                      maximo: (topeMin === null ? { tipo: "sin-limite" } : { tipo: "minutos", minutos: topeMin }) as LimiteSesion,
                  };
            const opciones = { ambito: propia ? ("propia" as const) : ("otra-cuenta" as const), limite: limiteDeOpcion(opcion, hora), filtro, ahora: Date.now() };
            // CTL1118B: con el control apagado el botón dice «Aceptar y encender el control»: la persona hace las dos cosas a sabiendas.
            await cambiar((p) => ({ ...s.aceptarPendiente(p, huella, opciones), ...(encender ? { encendido: true } : {}) }));
            setElegidas((m) => {
                const r = { ...m };
                delete r[huella];
                return r;
            });
            setHoras((m) => {
                const r = { ...m };
                delete r[huella];
                return r;
            });
            // UNI1115M · costura g: para tocar este aparato (nivel «controlar») lo NATIVO enseña su diálogo con el código y solo
            // el «Sí» de la persona acepta; la página solo lo pide. Sin ese «Sí», las órdenes de entrada se rechazan.
            if (quien && antes.nivel === "controlar") {
                const r = await aceptarControladorNativo(quien.spki, quien.cuenta, quien.nombre);
                if (r.ok) setAviso(`Mira este aparato: te enseña el código ${r.codigo ?? ""} de ${quien.nombre}. Si coincide con el que ves allí, di «Sí» para dejarle tocar la pantalla.`);
                else if (r.motivo && r.motivo !== "sin-soporte") setAviso(`Quedó aceptada para ver, pero no para tocar: ${palabrasMotivo(r.motivo) ?? r.motivo}`);
                for (const ms of [1500, 6000, 15000]) setTimeout(leerPantallaEntrada, ms);
            }
        },
        [cambiar, leerPantallaEntrada],
    );
    const quitar = useCallback(
        async (huella: string) => {
            const s = await import("@/lib/control-remoto/sesion");
            const c = await import("@/lib/control-remoto/canal");
            const nivel = c.leerPermisoLocal().nivel;
            await cambiar((p) => s.quitarControlador(p, huella));
            // PENB4: la lista aceptada para TOCAR la escribe solo Kotlin; aquí se le pide quitarlo (mismo criterio que `aceptar`:
            // nivel «controlar», o ya figura en la lista nativa, que solo trae el comienzo de la huella).
            const nat = await controladoresAceptadosNativos();
            if (nivel !== "controlar" && !nat?.some((a) => a.huella !== "" && huella.startsWith(a.huella))) return;
            const r = await quitarControladorNativo(huella);
            if (r.ok) setAviso("Quitado");
            else if (r.motivo !== "sin-soporte") setAviso(`Se quitó aquí, pero este aparato aún lo tiene aceptado para tocar: ${palabrasMotivo(r.motivo) ?? "sin respuesta"}`);
            leerPantallaEntrada();
        },
        [cambiar, leerPantallaEntrada],
    );

    const elegir = useCallback(async (id: string) => {
        setDestino(id);
        setAparatoSeleccionado(null);
        if (RE_UUID.test(id)) void import("@/lib/banco-llamadas/app").then((b) => b.informarBanco(id)); // solo mira si ya te aceptó
    }, []);

    const ofrecer = useCallback(async () => {
        if (!RE_UUID.test(destino.trim())) {
            setAviso("Escribe el id completo de la neurona (lo ves en Mensajes › Neuronas).");
            return;
        }
        const [c, { nombreNeuronaPropia }] = await Promise.all([
            import("@/lib/control-remoto/canal"),
            import("@/lib/control-remoto/nombre-propio"),
        ]);
        const nombreCompleto = aparatoSeleccionado
            ? `${nombreNeuronaPropia()} (${aparatoSeleccionado.nombre})`
            : nombreNeuronaPropia();
        const r = await c.presentarmeA(destino.trim().toLowerCase(), nombreCompleto, aparatoSeleccionado?.huella);
        if (r.ok) {
            setTimeout(() => void import("@/lib/banco-llamadas/app").then((b) => b.informarBanco(destino.trim())), 6000); // mira si ya te aceptó
            setEsperando(destino.trim().toLowerCase()); // UNI1115M: cuando acepte, la ventana de control se abre sola
            setAviso(
                `Pedido enviado a ${aparatoSeleccionado ? `el aparato ${aparatoSeleccionado.nombre}` : nombreDe(destino.trim())}. ${quienOpera.esteAparatoPide(nombreDe(destino.trim()), miCodigo)}${(r.resultado as { apagado?: unknown } | undefined)?.apagado === true ? ` ${nombreDe(destino.trim())} tiene el control apagado: allí, además de aceptar, hay que encenderlo (el botón de aceptar lo hace).` : ""}`
            );
            return;
        }

        // CTL1119E: si el motivo es "sin-aparato", ofrecer crear la clave y reintentar
        if (r.motivo === "sin-aparato") {
            setAviso("Este aparato no tiene clave propia. Creando clave y pidiendo control…");
            try {
                const f = await import("@/lib/chats-genesis/firma-aparato");
                const yo = await f.aparatoLocal().catch(() => null);
                const nombreAparato = yo?.nombre ?? nombreNeuronaPropia();
                const cuenta = await (async () => {
                    try {
                        const { uidActual } = await import("@/lib/consumo/usuario");
                        return await uidActual();
                    } catch {
                        return "";
                    }
                })();
                if (!cuenta) {
                    setAviso("No hay sesión activa: inicia sesión antes de crear la clave.");
                    return;
                }
                const { crearClaveYPedirControl } = await import("@/lib/control-remoto/canal");
                const resultado = await crearClaveYPedirControl(destino.trim().toLowerCase(), nombreDe(destino.trim()), nombreAparato, cuenta);
                if (resultado.respuesta.ok) {
                    setTimeout(() => void import("@/lib/banco-llamadas/app").then((b) => b.informarBanco(destino.trim())), 6000);
                    setEsperando(destino.trim().toLowerCase());
                    setAviso(
                        `Clave creada y pedido enviado a ${aparatoSeleccionado ? `el aparato ${aparatoSeleccionado.nombre}` : nombreDe(destino.trim())}. ${quienOpera.esteAparatoPide(nombreDe(destino.trim()), miCodigo)}${(resultado.respuesta.resultado as { apagado?: unknown } | undefined)?.apagado === true ? ` ${nombreDe(destino.trim())} tiene el control apagado: allí, además de aceptar, hay que encenderlo (el botón de aceptar lo hace).` : ""}`
                    );
                } else {
                    setAviso(`Clave creada pero no se pudo pedir: ${resultado.respuesta.motivo}.`);
                }
            } catch (e) {
                setAviso(`Error al crear la clave: ${e instanceof Error ? e.message : String(e)}`);
            }
            return;
        }
        
        setAviso(`No se pudo pedir: ${r.motivo}.`);
    }, [destino, miCodigo, nombreDe, aparatoSeleccionado]); // CTL1128: el aparato elegido también (antes se pedía con el de antes)

    // CTL1128: también desde el menú «Más» de una tarjeta, con su id.
    const armar = useCallback(
        async (id?: string) => {
            const objetivo = (id ?? destino).trim();
            if (id) setDestino(id);
            const b = await import("@/lib/banco-llamadas/app");
            if (!b.armarBanco(objetivo, 4, 40)) setAviso("Escribe el id completo de la neurona.");
            else setBanco(b.estadoBanco());
        },
        [destino],
    );
    const apagar = useCallback(async () => {
        const b = await import("@/lib/banco-llamadas/app");
        b.apagarBanco("apagar");
        setBanco(b.estadoBanco());
    }, []);

    const terminarSesionEntrante = useCallback(
        async (token?: string) => {
            const c = await import("@/lib/control-remoto/canal");
            const puerta = c.puertaControl() as (ReturnType<typeof c.puertaControl> & { terminarToken?: (t: string) => boolean }) | null;
            const cortoUno = token && typeof puerta?.terminarToken === "function" ? puerta.terminarToken(token) : false;
            if (!cortoUno) puerta?.terminar();
            setAviso(TEXTO_TERMINADO);
            leerPantallaEntrada();
        },
        [leerPantallaEntrada],
    );

    const quitarPermisoEntrante = useCallback(async () => {
        const c = await import("@/lib/control-remoto/canal");
        c.puertaControl()?.quitarPermiso();
        setSesionesEntrantes([]);
        setSesionAct(null);
        setAviso(TEXTO_PERMISO_QUITADO);
        leerPantallaEntrada();
    }, [leerPantallaEntrada]);

    const terminarSaliente = useCallback(
        (id: string) => {
            void terminarControlDe(id)
                .then(() => setAviso("Sesión de control terminada (el permiso sigue activo)."))
                .finally(leerPantallaEntrada);
        },
        [leerPantallaEntrada],
    );

    const terminarTodasSalientes = useCallback(() => {
        void terminarTodosControles()
            .then(() => setAviso("Se terminaron todas las sesiones salientes (el permiso sigue activo)."))
            .finally(leerPantallaEntrada);
    }, [leerPantallaEntrada]);

    const salientesActivas = useMemo(() => {
        const porId = new Map<string, { neurona: string; nombre: string; ventanaAbierta: boolean; token: string | null }>();
        for (const v of ventanasVivas) {
            porId.set(v.neurona.toLowerCase(), { neurona: v.neurona, nombre: v.nombre, ventanaAbierta: true, token: null });
        }
        for (const s of salientesReg) {
            const k = s.para.toLowerCase();
            const prev = porId.get(k);
            porId.set(k, {
                neurona: prev?.neurona ?? s.para,
                nombre: prev?.nombre ?? nombreDe(s.para),
                ventanaAbierta: prev?.ventanaAbierta ?? false,
                token: s.token,
            });
        }
        return [...porId.values()];
    }, [ventanasVivas, salientesReg, nombreDe]);

    const sesionesIndicador = useMemo((): SesionIndicador[] => {
        if (!permiso) return [];
        const salida: SesionIndicador[] = [];
        for (const s of sesionesEntrantes) {
            const q = quienControla(s, permiso);
            if (q) salida.push({ ...q, token: s.token });
        }
        return salida;
    }, [sesionesEntrantes, permiso]);

    // CTL1119A: todas las decisiones del límite se calculan aquí, antes de pintar; el botón solo aplica lo elegido.
    const limiteDePendiente = (x: PermisoControl["pendientes"][number]) => {
        const ajena = !miCuenta || x.cuenta !== miCuenta;
        const topeMin = topeMinimos(x as DatosDelDueño, miCuenta);
        const permitidas = opcionesPara(!ajena, topeMin);
        const inicial = opcionInicial(!ajena, topeMin);
        const elegida = permitidas.includes(elegidas[x.huella] ?? inicial) ? (elegidas[x.huella] ?? inicial) : inicial;
        return { ajena, topeMin, permitidas, elegida };
    };

    // ── CTL1128 · lo que pintan las listas, tarjetas y secciones (hooks antes de cualquier `return`) ─────────────
    const [copiado, setCopiado] = useState(false);
    const copiarTexto = useCallback(async (texto: string, que: "codigo" | "id") => {
        try {
            await navigator.clipboard.writeText(texto);
            if (que === "codigo") {
                setCopiado(true);
                setTimeout(() => setCopiado(false), 2000);
            } else setAviso("Id copiado.");
        } catch {
            setAviso(que === "codigo" ? `No se pudo copiar. El código es ${texto}.` : `No se pudo copiar. El id es ${texto}.`);
        }
    }, []);

    const elementosControladores = useMemo(
        () =>
            (permiso?.controladores ?? []).map((x) => {
                const d = Date.parse(x.desde);
                return {
                    id: x.huella,
                    nombre: x.nombre,
                    visto: Number.isFinite(d) ? d : undefined,
                    estado: sesionesEntrantes.some((s) => s.de === x.huella) ? 0 : 1,
                    buscar: codigos[x.huella] ?? "",
                };
            }),
        [permiso, sesionesEntrantes, codigos],
    );
    const elementosNeuronas = useMemo(
        () => neuronas.map((x) => ({ id: x.id, nombre: x.nombre, sistema: x.plataforma, visto: x.visto, estado: x.online ? 0 : 2, buscar: x.id })),
        [neuronas],
    );

    /** «Pedir control» en una tarjeta: elige la neurona y, si tiene varios aparatos, el más reciente; aún no envía nada. */
    const prepararPedido = useCallback(
        (id: string) => {
            void elegir(id).then(() => {
                const n = neuronas.find((x) => x.id.toLowerCase() === id.toLowerCase());
                const reciente = n?.aparatos && n.aparatos.length > 1 ? [...n.aparatos].sort((a, b) => (b.visto ?? 0) - (a.visto ?? 0))[0] : null;
                if (reciente) setAparatoSeleccionado({ huella: reciente.id, nombre: reciente.nombre, so: reciente.so, visto: reciente.visto });
            });
        },
        [elegir, neuronas],
    );
    const cancelarPedido = useCallback(() => {
        setDestino("");
        setAparatoSeleccionado(null);
    }, []);

    if (!permiso) return null;
    const haySesionesActivas = sesionesEntrantes.length > 0 || salientesActivas.length > 0;
    const destinoLimpio = destino.trim();
    const destinoValido = RE_UUID.test(destinoLimpio);
    const destinoConocido = neuronas.some((x) => x.id.toLowerCase() === destinoLimpio.toLowerCase());
    const objetivoAceptado = informe?.sesion?.estado === "aceptada" && informe.objetivo ? informe.objetivo : null;
    const resumenQuien =
        sesionesEntrantes.length === 0
            ? "Nadie controla este aparato ahora."
            : `${sesionesEntrantes.map((s) => quienControla(s, permiso)?.nombre ?? s.nombre).join(", ")} ${sesionesEntrantes.length === 1 ? "lo controla" : "lo controlan"} ahora.`;

    // Los pasos y la frase «Vas a operar…» se pintan en UN sitio: la tarjeta elegida, la sección del id o la de pruebas.
    const pintarPasos = () => (
        <ul className="space-y-1 text-[12px]" data-testid="pasos-banco">
            {pasosQueFaltan({ informe, destino: destinoLimpio, codigo: miCodigo }).map((p) => (
                <li key={p.clave} className={p.hecho ? "text-emerald-300/85" : "text-amber-200"}>
                    {p.hecho ? "✓ " : "• "}
                    {p.texto}
                </li>
            ))}
        </ul>
    );
    const explicacionPedido = destinoValido ? (
        <p className="text-[12px] leading-snug text-sky-200" data-testid="este-aparato-pide">
            {quienOpera.esteAparatoPide(nombreDe(destinoLimpio), miCodigo)}
        </p>
    ) : null;

    const claseBoton = "min-h-9 cursor-pointer whitespace-normal rounded-lg px-3 py-1.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-11";
    const botonRojo = `${claseBoton} bg-[#DC143C] text-white hover:bg-[#b01030]`;
    const botonSuave = `${claseBoton} bg-white/10 text-white/85 hover:bg-white/20`;
    const botonVerde = `${claseBoton} bg-emerald-600/80 text-white hover:bg-emerald-600`;

    // ── Secciones acomodables ──────────────────────────────────────────────────────────────────────────────────
    const seccionEsteAparato = (
        <div className="space-y-4">
            <div className="divide-y divide-white/10">
                <FilaAjuste
                    rotulo="Qué pueden hacer las neuronas aceptadas"
                    descripcion="«Ver» solo lee el estado de este aparato; «Controlar» además le da órdenes a la app (llamar, contestar, colgar, micrófono, cámara, abrir una sección) y, con la pantalla, tocarla."
                    control={
                        <select
                            aria-label="Nivel"
                            value={permiso.nivel}
                            onChange={(e) => {
                                // CTL1118B: el valor se lee YA; `cambiar` espera una importación y para entonces React ya devolvió el <select> a su valor de antes (el nivel no cambiaba nunca).
                                const nivel = e.target.value === "ver" ? "ver" : "controlar";
                                void cambiar((p) => ({ ...p, nivel }));
                            }}
                            className="min-h-10 cursor-pointer rounded-lg border border-white/15 bg-black/40 px-2.5 text-[13px] text-white focus:border-sky-400/70 focus:outline-none [@media(pointer:coarse)]:min-h-11"
                        >
                            <option value="ver">Ver (solo leer el estado)</option>
                            <option value="controlar">Controlar (órdenes de la app)</option>
                        </select>
                    }
                />
            </div>
            <PantallaYEntradaEsteAparato caps={capsNat} aceptados={aceptadosNat} pantallaEnUso={uso.pantalla} entradaEnUso={uso.entrada} onAjuste={(c) => void pedirAjuste(c)} />
            <AjustesIndicadorControl
                disponible={capsNat !== null}
                quien={quienControla(sesionAct, permiso)}
                sesiones={sesionesIndicador}
                onTerminar={() => void terminarSesionEntrante()}
                onTerminarUna={(token) => void terminarSesionEntrante(token)}
                onQuitarPermiso={() => void quitarPermisoEntrante()}
            />
            <details className="group rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[12px] text-white/60">
                <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 font-medium text-white/80 [@media(pointer:coarse)]:min-h-11">
                    Cómo funciona el control entre neuronas
                    <span aria-hidden className="text-white/40 transition-transform group-open:rotate-180 motion-reduce:transition-none">▾</span>
                </summary>
                <div className="space-y-2 pb-1 pt-1 leading-relaxed">
                    <p>
                        Deja que otra neurona de tu cuenta, que tú aceptes aquí, opere este aparato: llamar, contestar, colgar, micrófono y cámara, abrir una sección y leer su estado; con el nivel «controlar» y la pantalla,
                        {alcance === "total" ? " también ver la pantalla y operar el aparato entero, apps, ajustes y permisos incluidos (Control total)." : " también ver la pantalla y tocarla, salvo las ventanas protegidas: permisos, instalador y ajustes (Protegido)."} Mientras alguien la opera tendrás un aviso a la vista y, si quieres, un punto de su color en la esquina; desde cualquiera de los dos puedes terminar la sesión (el permiso sigue) o quitar el permiso. Cada orden queda en el registro de llamadas.
                    </p>
                    <p data-testid="ctl1119-limite-ayuda">
                        La sesión se mantiene con latidos de 10 segundos: ver la pantalla cuenta como actividad y, si faltan 45 segundos, se reabre sola
                        dentro de la misma aceptación mientras el permiso siga encendido. Al aceptar puedes poner un límite; en neuronas de otras cuentas
                        o públicas el valor por defecto y el máximo los pone el dueño y nunca se superan. El punto de color dice el tiempo que queda.
                    </p>
                </div>
            </details>
        </div>
    );

    const seccionQuienPuede = (
        <ListaOrdenable
            elementos={elementosControladores}
            criterios={["nombre", "visto", "estado"]}
            textosCriterio={{ visto: "Fecha de aceptación", estado: "En vivo primero" }}
            etiqueta="Neuronas que pueden controlar este aparato"
            clave="starseed.control-neuronas.orden-aceptadas.v1"
            testId="lista-quien-puede"
            vacio={
                <>
                    Ninguna neurona puede controlar este aparato. Cuando otra te lo pida, la verás arriba, en «Piden controlar este aparato», para aceptarla o
                    rechazarla.
                </>
            }
            pintar={(e) => {
                const x = permiso.controladores.find((c) => c.huella === e.id);
                if (!x) return null;
                const activaCtl = sesionesEntrantes.find((s) => s.de === x.huella) ?? null;
                return (
                    <div className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] text-white/75">
                        <PuntoColor color={colorDe(x.neurona, x.color)} />
                        <div className="min-w-0 flex-1 basis-40">
                            <p className="truncate text-[13px] font-medium text-white/90">
                                <span className="sr-only">{quienOpera.puedeOperarEste(x.nombre)}</span>
                                <span aria-hidden>{x.nombre}</span>
                            </p>
                            <p className="text-white/50">
                                Código <span className="font-mono text-white/70">{codigos[x.huella] ?? "…"}</span> · aceptada el {x.desde.slice(0, 10)}
                            </p>
                        </div>
                        {activaCtl && (
                            <>
                                <EtiquetaEstado texto="En vivo" tono="vivo" />
                                <button
                                    type="button"
                                    data-testid={`fila-terminar-sesion-${x.huella.slice(0, 8)}`}
                                    onClick={() => void terminarSesionEntrante(activaCtl.token)}
                                    className={botonRojo}
                                >
                                    Terminar sesión
                                </button>
                            </>
                        )}
                        <BotonAccion
                            accion={{
                                id: "quitar",
                                texto: "Quitar",
                                onSelect: () => void quitar(x.huella),
                                confirmar: `¿Quitar a ${x.nombre}? Ya no podrá operar este aparato hasta que la vuelvas a aceptar.`,
                                textoConfirmar: "Sí, quitar",
                            }}
                        />
                    </div>
                );
            }}
        />
    );

    const seccionMisNeuronas = (
        <div className="space-y-3">
            {objetivoAceptado &&
                (() => {
                    const objetivoId = objetivoAceptado;
                    const salienteActiva = salientesActivas.some((a) => a.neurona.toLowerCase() === objetivoId.toLowerCase());
                    return (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/[0.06] px-3 py-2.5" data-testid="este-aparato-puede">
                            <p className="min-w-0 flex-1 basis-48 text-[12px] font-medium text-emerald-200">{quienOpera.esteAparatoPuede(nombreDe(objetivoId))}</p>
                            {/* UNI1115M: la ventana de control de esa neurona, flotante (sigue al cambiar de sección) o en una pestaña propia */}
                            <button type="button" onClick={() => abrirVentanaControl(objetivoId, nombreDe(objetivoId))} className={botonVerde}>
                                Abrir ventana de control
                            </button>
                            <button type="button" onClick={() => abrirPaginaControl(objetivoId, nombreDe(objetivoId))} className={botonSuave}>
                                Abrir en una pestaña
                            </button>
                            {salienteActiva && (
                                <button type="button" data-testid="panel-terminar-control-saliente" onClick={() => terminarSaliente(objetivoId)} className={botonRojo}>
                                    Terminar control
                                </button>
                            )}
                        </div>
                    );
                })()}
            {esperando && (
                <p className="rounded-lg border border-sky-400/30 bg-sky-400/[0.06] px-3 py-2.5 text-[12px] text-sky-200" data-testid="esperando-aceptacion">
                    Esperando a que {nombreDe(esperando)} te acepte (compara el código {miCodigo ?? "de este aparato"}). Cuando lo haga, la ventana de control se abrirá sola.
                </p>
            )}
            <ListaOrdenable
                elementos={elementosNeuronas}
                como="rejilla"
                agrupar
                etiqueta="Neuronas de tu cuenta"
                clave="starseed.control-neuronas.orden-neuronas.v1"
                testId="neuronas-elegir"
                vacio={
                    <>
                        Aún no hay otras neuronas en tu cuenta. Abre StarSeed OS con tu cuenta en otro aparato y aparecerá aquí; o escribe su id en «Otra neurona por
                        id».
                    </>
                }
                pintar={(e) => {
                    const x = neuronas.find((n) => n.id === e.id);
                    if (!x) return null;
                    const elegida = destinoLimpio.toLowerCase() === x.id.toLowerCase();
                    const saliente = salientesActivas.find((a) => a.neurona.toLowerCase() === x.id.toLowerCase()) ?? null;
                    const aceptada = !!objetivoAceptado && objetivoAceptado.toLowerCase() === x.id.toLowerCase();
                    const estado = saliente
                        ? { texto: "Controlando desde aquí", tono: "vivo" as const }
                        : esperando?.toLowerCase() === x.id.toLowerCase()
                          ? { texto: "Esperando respuesta", tono: "aviso" as const }
                          : aceptada
                            ? { texto: "Te aceptó", tono: "bien" as const }
                            : x.online
                              ? { texto: "Conectada", tono: "bien" as const }
                              : { texto: "Sin conexión", tono: "apagado" as const };
                    const acciones: AccionTarjeta[] = saliente
                        ? [
                              ...(!saliente.ventanaAbierta ? [{ id: "abrir", texto: "Abrir ventana", variante: "primaria" as const, onSelect: () => abrirVentanaControl(x.id, x.nombre) }] : []),
                              { id: "terminar", texto: "Terminar control", peligrosa: true, testId: `terminar-saliente-tarjeta-${x.id.slice(0, 8)}`, onSelect: () => terminarSaliente(x.id) },
                          ]
                        : [
                              {
                                  id: "pedir",
                                  texto: elegida ? "Elegida" : "Pedir control",
                                  etiqueta: `Pedir controlar ${x.nombre} desde aquí`,
                                  variante: "primaria",
                                  pulsada: elegida,
                                  onSelect: () => (elegida ? cancelarPedido() : prepararPedido(x.id)),
                              },
                              ...(aceptada ? [{ id: "abrir", texto: "Abrir ventana", etiqueta: `Abrir ventana de control de ${x.nombre}`, onSelect: () => abrirVentanaControl(x.id, x.nombre) }] : []),
                          ];
                    const mas: AccionTarjeta[] = [
                        ...(aceptada ? [{ id: "pestana", texto: "Abrir en una pestaña", onSelect: () => abrirPaginaControl(x.id, x.nombre) }] : []),
                        { id: "copiar", texto: "Copiar el id de la neurona", onSelect: () => void copiarTexto(x.id, "id") },
                        banco && banco.con.toLowerCase() === x.id.toLowerCase()
                            ? { id: "banco", texto: "Apagar el modo de pruebas de llamadas", onSelect: () => void apagar() }
                            : {
                                  id: "banco",
                                  texto: "Modo de pruebas de llamadas hacia esta neurona",
                                  confirmar: `¿Hacer llamadas de prueba a ${x.nombre} durante 4 h (40 como máximo)?`,
                                  textoConfirmar: "Sí, empezar",
                                  deshabilitada: !!banco,
                                  onSelect: () => void armar(x.id),
                              },
                    ];
                    const nAparatos = x.aparatos?.length ?? 0;
                    return (
                        <TarjetaAparato
                            color={colorPublicoDeNeurona(x.id)}
                            nombre={x.nombre}
                            sistema={x.plataforma}
                            estado={estado}
                            visto={x.visto}
                            seleccionada={elegida}
                            subtitulo={nAparatos > 1 ? `${nAparatos} aparatos en esta neurona` : undefined}
                            acciones={acciones}
                            masAcciones={mas}
                            testId={`tarjeta-neurona-${x.id.slice(0, 8)}`}
                            detalle={
                                elegida ? (
                                    <div className="space-y-2.5 rounded-lg border border-[#FFBF00]/40 bg-[#FFBF00]/[0.06] p-2.5">
                                        {x.aparatos && x.aparatos.length > 1 && (
                                            <ElegirAparato
                                                aparatos={x.aparatos}
                                                elegido={aparatoSeleccionado?.huella ?? null}
                                                onElegir={(a) => setAparatoSeleccionado({ huella: a.id, nombre: a.nombre, so: a.so, visto: a.visto })}
                                            />
                                        )}
                                        {explicacionPedido}
                                        {pintarPasos()}
                                        <div className="flex flex-wrap gap-2">
                                            <button type="button" onClick={() => void ofrecer()} className={botonVerde}>
                                                Enviar la petición
                                            </button>
                                            <button type="button" onClick={cancelarPedido} className={botonSuave}>
                                                Cancelar
                                            </button>
                                        </div>
                                    </div>
                                ) : nAparatos > 1 ? (
                                    <ResumenAparatos aparatos={x.aparatos ?? []} />
                                ) : undefined
                            }
                        />
                    );
                }}
            />
        </div>
    );

    const idEntrada = "control-neuronas-id-otra";
    const seccionOtraNeurona = (
        <form
            className="space-y-2"
            onSubmit={(e) => {
                e.preventDefault();
                void ofrecer();
            }}
        >
            <label htmlFor={idEntrada} className="block text-[12px] text-white/65">
                Id de la neurona (lo ves en Mensajes › Neuronas o en «Copiar el id» de su tarjeta)
            </label>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
                <input
                    id={idEntrada}
                    value={destino}
                    onChange={(e) => void elegir(e.target.value)}
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={destinoLimpio !== "" && !destinoValido}
                    aria-describedby={destinoLimpio !== "" && !destinoValido ? `${idEntrada}-error` : undefined}
                    className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 font-mono text-[13px] text-white placeholder:text-white/25 focus:border-sky-400/70 focus:outline-none aria-[invalid=true]:border-amber-400/70"
                />
                <button type="submit" disabled={!destinoValido} className={`${claseBoton} min-h-11 bg-sky-500/85 font-semibold text-black hover:bg-sky-400`}>
                    Pedir controlarla desde aquí
                </button>
            </div>
            {destinoLimpio !== "" && !destinoValido && (
                <p id={`${idEntrada}-error`} className="text-[12px] text-amber-200">
                    Un id tiene 36 caracteres en cinco grupos separados por guiones (8-4-4-4-12). Revisa que esté completo.
                </p>
            )}
            {!destinoConocido && explicacionPedido}
            {!destinoConocido && destinoLimpio !== "" && pintarPasos()}
        </form>
    );

    const seccionPruebas = (
        <div className="space-y-2">
            <p className="text-[12px] leading-snug text-white/55">
                Hace llamadas de prueba automáticas hacia una neurona durante 4 horas (40 como máximo) para medir la voz y el vídeo. Elige la neurona en «Mis neuronas y
                aparatos» o escribe su id.
            </p>
            <div className="divide-y divide-white/10">
                {banco ? (
                    <FilaAjuste
                        rotulo="Modo de pruebas de llamadas activo"
                        descripcion={`Llama a ${nombreDe(banco.con)} (${banco.con.slice(0, 8)}) · hasta las ${hhmm(banco.hasta)} · quedan ${banco.restantes}`}
                        control={
                            <button type="button" onClick={() => void apagar()} className={`${claseBoton} bg-[#FFBF00] text-black hover:bg-[#d9a200]`}>
                                Apagar el modo de pruebas de llamadas
                            </button>
                        }
                    />
                ) : (
                    <FilaAjuste
                        rotulo="Neurona elegida"
                        descripcion={destinoValido ? nombreDe(destinoLimpio) : "Ninguna todavía."}
                        control={
                            <button type="button" onClick={() => void armar()} className={`${claseBoton} border border-[#FFBF00]/50 text-[#FFBF00] hover:bg-[#FFBF00]/10`}>
                                Modo de pruebas de llamadas hacia esa neurona (4 h, 40 llamadas)
                            </button>
                        }
                    />
                )}
            </div>
            {banco && destinoLimpio === "" && pintarPasos()}
        </div>
    );

    const seccionMandos = (
        <MandosPanel
            mandos={[...PLANTILLAS]}
            activoId={mandoActivo}
            onElegir={setMandoActivo}
            onPulsar={() => { /* el envío por cada vía lo gestiona otro módulo */ }}
            viasDisponibles={VIAS_MANDOS}
            vibrar
        />
    );

    const secciones: SeccionAcomodable[] = [
        { id: "este-aparato", titulo: "Este aparato", descripcion: "Nivel, pantalla, indicador y hasta dónde llega el control.", contenido: seccionEsteAparato },
        {
            id: "quien-puede",
            titulo: "Quién puede controlar este aparato",
            descripcion: "Neuronas aceptadas, con su código y desde cuándo.",
            contador: permiso.controladores.length,
            contenido: seccionQuienPuede,
        },
        {
            id: "mis-neuronas",
            titulo: "Mis neuronas y aparatos",
            descripcion: "Elige una para controlarla desde aquí.",
            contador: neuronas.length,
            contenido: seccionMisNeuronas,
        },
        { id: "mandos", titulo: "Mandos", descripcion: "Mandos universales para tele, luces, impresoras y más.", abiertaPorDefecto: false, contenido: seccionMandos },
        { id: "otra-neurona", titulo: "Otra neurona por id", descripcion: "Para una neurona que no sale en tu lista.", contenido: seccionOtraNeurona },
        { id: "pruebas", titulo: "Pruebas de llamadas", descripcion: "Llamadas automáticas de prueba hacia una neurona.", abiertaPorDefecto: false, contenido: seccionPruebas },
    ];

    return (
        <div id="control-entre-neuronas" className="mx-auto mb-6 w-full max-w-4xl space-y-4" data-testid="control-entre-neuronas">
            {/* Cabecera resumen: el permiso (interruptor real), quién controla ahora y el código de este aparato. */}
            <section aria-labelledby="control-neuronas-titulo" className="rounded-2xl border border-[#DC143C]/30 bg-gradient-to-b from-[#DC143C]/[0.07] to-transparent px-4 pb-2 pt-4 sm:px-5">
                <h3 id="control-neuronas-titulo" className="text-[16px] font-semibold text-white/95">
                    Control entre mis neuronas
                </h3>
                <p className="mt-0.5 text-[12px] text-white/55">Tus otras neuronas pueden ver y operar este aparato solo si tú lo enciendes y las aceptas.</p>
                <div className="divide-y divide-white/10">
                    <FilaAjuste
                        rotulo="Permitir el control en este aparato"
                        descripcion="Apagado de fábrica. Al apagarlo se corta cualquier sesión y nadie puede operarlo, aunque esté aceptado."
                        control={
                            <Interruptor
                                marcado={permiso.encendido}
                                onCambio={() => void cambiar((p) => ({ ...p, encendido: !p.encendido }))}
                                etiqueta={permiso.encendido ? "Encendido en este aparato" : "Apagado en este aparato"}
                                textoEstado={permiso.encendido ? "Encendido" : "Apagado"}
                            />
                        }
                    />
                    <div className="grid gap-x-4 gap-y-3 py-3 sm:grid-cols-2">
                        <div className="min-w-0">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-white/40">Ahora</p>
                            <p className="mt-0.5 text-[13px] text-white/85" data-testid="resumen-quien-controla">
                                {resumenQuien}
                            </p>
                        </div>
                        <div className="min-w-0">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-white/40">Código de este aparato</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[13px] text-white/90" data-testid="codigo-este-aparato">
                                    {miCodigo ?? "Sin clave propia (se crea al pedir control)"}
                                </span>
                                {miCodigo && (
                                    <button type="button" onClick={() => void copiarTexto(miCodigo, "codigo")} className={`${claseBoton} min-h-8 px-2.5 py-1 bg-white/10 text-white/80 hover:bg-white/20`}>
                                        {copiado ? "Copiado" : "Copiar"}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {!permiso.encendido && (permiso.controladores.length > 0 || permiso.pendientes.length > 0) && (
                <div role="status" data-testid="control-apagado-aviso" className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-[12px] text-amber-100">
                    <span className="min-w-0 flex-1 basis-56 leading-snug">{TEXTO_CONTROL_APAGADO}</span>
                    <button type="button" onClick={() => void cambiar((p) => ({ ...p, encendido: true }))} className={`${claseBoton} bg-amber-400/90 font-semibold text-black hover:bg-amber-300`}>
                        Encender el control
                    </button>
                </div>
            )}

            <FaltasIndicador estado={indicador} onPedir={(q) => void pedirFalta(q)} />

            {haySesionesActivas && (
                <section
                    data-testid="sesiones-activas-ahora"
                    aria-label="Sesiones de control activas ahora"
                    className="space-y-3 rounded-xl border border-[#DC143C]/50 bg-[#DC143C]/10 px-4 py-3 text-[12px] text-white"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold text-rose-100">Sesiones activas ahora</p>
                        <span className="text-[11px] text-white/65">Terminar una sesión solo desconecta; el permiso entre neuronas sigue activo.</span>
                    </div>
                    {sesionesEntrantes.length > 0 && (
                        <div className="space-y-2">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-white/60">Controlando ESTE aparato</p>
                            {sesionesEntrantes.map((s) => {
                                const q = quienControla(s, permiso);
                                const nombreCtl = q?.nombre ?? s.nombre;
                                const colorCtl = q?.color ?? colorDe(s.de);
                                return (
                                    <div key={s.token} className="flex min-h-12 flex-wrap items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3 py-2">
                                        <PuntoColor color={colorCtl} />
                                        <span className="min-w-0 flex-1 text-white/90">
                                            {nombreCtl} · nivel {s.nivel} · desde {hhmm(s.inicio)}
                                        </span>
                                        <button type="button" data-testid={`terminar-sesion-entrante-${s.token}`} onClick={() => void terminarSesionEntrante(s.token)} className={botonRojo}>
                                            Terminar sesión
                                        </button>
                                    </div>
                                );
                            })}
                            <div className="flex flex-wrap items-center gap-2">
                                {sesionesEntrantes.length > 1 && (
                                    <button type="button" onClick={() => void terminarSesionEntrante()} className={botonRojo}>
                                        Terminar todas (entrantes)
                                    </button>
                                )}
                                <button type="button" onClick={() => void quitarPermisoEntrante()} className={`${botonSuave} border border-white/20`}>
                                    Quitar permiso
                                </button>
                            </div>
                        </div>
                    )}
                    {salientesActivas.length > 0 && (
                        <div className="space-y-2">
                            <p className="text-[11px] font-medium uppercase tracking-wide text-white/60">Controlando desde aquí</p>
                            {salientesActivas.map((item) => (
                                <div key={item.neurona} className="flex min-h-12 flex-wrap items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3 py-2">
                                    <PuntoColor color={colorPublicoDeNeurona(item.neurona)} />
                                    <span className="min-w-0 flex-1 text-white/90">{item.nombre} · Controlando desde aquí</span>
                                    {!item.ventanaAbierta && (
                                        <button type="button" onClick={() => abrirVentanaControl(item.neurona, item.nombre)} className={botonSuave}>
                                            Abrir ventana
                                        </button>
                                    )}
                                    <button type="button" data-testid={`terminar-sesion-saliente-${item.neurona}`} onClick={() => terminarSaliente(item.neurona)} className={botonRojo}>
                                        Terminar control
                                    </button>
                                </div>
                            ))}
                            {salientesActivas.length > 1 && (
                                <button type="button" onClick={terminarTodasSalientes} className={botonRojo}>
                                    Terminar todos los controles
                                </button>
                            )}
                        </div>
                    )}
                </section>
            )}

            {permiso.pendientes.length > 0 && (
                <section aria-labelledby="control-neuronas-piden" className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-400/[0.05] px-4 py-3" data-testid="solicitudes-control">
                    <h4 id="control-neuronas-piden" className="flex items-center gap-2 text-[13px] font-semibold text-amber-100">
                        Piden controlar este aparato
                        <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] tabular-nums">{permiso.pendientes.length}</span>
                    </h4>
                    {permiso.pendientes.map((x) => {
                        const { ajena, topeMin, permitidas, elegida } = limiteDePendiente(x);
                        return (
                            <article key={x.huella} aria-label={`Petición de ${x.nombre}`} className="space-y-3 rounded-lg border border-white/10 bg-black/25 p-3 text-[12px] text-white/80">
                                <header className="flex items-center gap-2">
                                    <PuntoColor color={colorDe(x.neurona, x.color)} />
                                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-white/95">{x.nombre}</span>
                                    <EtiquetaEstado texto="Pide permiso" tono="aviso" />
                                </header>
                                <p className="leading-snug">
                                    {quienOpera.otroPide(x.nombre, alcance)} Código {codigos[x.huella] ?? "…"} (compáralo con el que enseña ese aparato)
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <label className="flex flex-wrap items-center gap-2 text-white/70">
                                        Límite de tiempo
                                        <select
                                            aria-label={`Límite de tiempo para ${x.nombre}`}
                                            data-testid={`limite-tiempo-${x.huella.slice(0, 8)}`}
                                            value={elegida}
                                            onChange={(e) => setElegidas((m) => ({ ...m, [x.huella]: e.target.value as OpcionLimite }))}
                                            className="min-h-10 cursor-pointer rounded-lg border border-white/15 bg-black/40 px-2.5 text-[13px] text-white [@media(pointer:coarse)]:min-h-11"
                                        >
                                            {OPCIONES_LIMITE.filter((o) => permitidas.includes(o.valor)).map((o) => (
                                                <option key={o.valor} value={o.valor}>
                                                    {o.texto}
                                                </option>
                                            ))}
                                        </select>
                                        {elegida === "hasta" && (
                                            <input
                                                type="time"
                                                aria-label={`Hasta las ${x.nombre}`}
                                                data-testid={`limite-hasta-${x.huella.slice(0, 8)}`}
                                                value={horas[x.huella] ?? ""}
                                                onChange={(e) => setHoras((m) => ({ ...m, [x.huella]: e.target.value }))}
                                                className="min-h-10 cursor-pointer rounded-lg border border-white/15 bg-black/40 px-2.5 text-white [@media(pointer:coarse)]:min-h-11"
                                            />
                                        )}
                                    </label>
                                    {ajena && (
                                        <span className="text-white/55" data-testid={`limite-tope-${x.huella.slice(0, 8)}`}>
                                            {palabrasTopeLimite(topeMin)}
                                        </span>
                                    )}
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    <button type="button" onClick={() => void aceptar(x.huella, !permiso.encendido, elegida, horas[x.huella] ?? "", topeMin, !ajena)} className={botonVerde}>
                                        {permiso.encendido ? "Aceptar" : "Aceptar y encender el control"}
                                    </button>
                                    <button type="button" onClick={() => void quitar(x.huella)} className={botonSuave}>
                                        Rechazar
                                    </button>
                                </div>
                            </article>
                        );
                    })}
                </section>
            )}

            <SeccionesAcomodables clave="starseed.control-neuronas.secciones.v1" etiqueta="Secciones de control entre mis neuronas" secciones={secciones} nivel={4} />

            {aviso && (
                <div role="status" className="sticky bottom-3 z-20 flex items-start gap-3 rounded-xl border border-sky-400/40 bg-[#0b1220]/95 px-4 py-3 text-[13px] text-sky-100 shadow-lg backdrop-blur">
                    <p className="min-w-0 flex-1 leading-snug">{aviso}</p>
                    <button type="button" aria-label="Cerrar aviso" onClick={() => setAviso(null)} className="-my-1 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sky-200/80 hover:bg-white/10 hover:text-white">
                        ✕
                    </button>
                </div>
            )}
        </div>
    );
}

/** CTL1128 · resumen de los aparatos de una neurona en su tarjeta: los repetidos (mismo nombre) se cuentan, no se repiten. */
function ResumenAparatos({ aparatos }: { aparatos: readonly AparatoDeNeurona[] }) {
    const grupos = agruparRepetidos(aparatos.map((a) => ({ id: a.id, nombre: a.nombre || a.so || "sin nombre", visto: a.visto, sistema: a.so })));
    return (
        <ul className="space-y-1">
            {grupos.map((g) => (
                <li key={g.clave} className="flex items-center gap-2 text-white/65">
                    <PuntoColor color={colorPublicoDeNeurona(g.principal.id)} />
                    <span className="min-w-0 flex-1 truncate">
                        {g.principal.nombre}
                        {g.principal.sistema ? ` · ${g.principal.sistema}` : ""}
                    </span>
                    <span className="shrink-0 text-white/40">{textoVisto(g.principal.visto)}</span>
                    {g.repetidos.length > 0 && <span className="shrink-0 rounded-full bg-white/10 px-1.5 text-[10px] text-white/60">+{g.repetidos.length}</span>}
                </li>
            ))}
        </ul>
    );
}

/** CTL1128 · a qué aparato de la neurona se pide el control: el más reciente de cada nombre delante; los repetidos, plegados. */
function ElegirAparato({ aparatos, elegido, onElegir }: { aparatos: readonly AparatoDeNeurona[]; elegido: string | null; onElegir: (a: AparatoDeNeurona) => void }) {
    const [verRepetidos, setVerRepetidos] = useState(false);
    const porId = new Map(aparatos.map((a) => [a.id, a]));
    const grupos = agruparRepetidos(aparatos.map((a) => ({ id: a.id, nombre: a.nombre || a.so || "sin nombre", visto: a.visto, sistema: a.so })));
    const repetidos = grupos.reduce((n, g) => n + g.repetidos.length, 0);
    const visibles = grupos.flatMap((g) => (verRepetidos ? [g.principal, ...g.repetidos] : [g.principal]));
    return (
        <div className="space-y-1.5">
            <p id="control-neuronas-aparato" className="text-[12px] font-medium text-white/80">
                ¿A qué aparato?
            </p>
            <div role="radiogroup" aria-labelledby="control-neuronas-aparato" className="flex flex-wrap gap-1.5">
                {visibles.map((e) => {
                    const a = porId.get(e.id);
                    if (!a) return null;
                    const marcado = elegido === a.id;
                    return (
                        <button
                            key={a.id}
                            type="button"
                            role="radio"
                            aria-checked={marcado}
                            onClick={() => onElegir(a)}
                            className={`flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[12px] transition-colors [@media(pointer:coarse)]:min-h-11 ${marcado ? "border-[#FFBF00] bg-[#FFBF00]/15 text-white" : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10"}`}
                        >
                            <PuntoColor color={colorPublicoDeNeurona(a.id)} />
                            <span className="font-medium">{e.nombre}</span>
                            <span className="text-white/50">· {a.so || "sin SO"} · {textoVisto(a.visto)}</span>
                        </button>
                    );
                })}
            </div>
            {repetidos > 0 && (
                <button type="button" aria-expanded={verRepetidos} onClick={() => setVerRepetidos((v) => !v)} className="min-h-9 cursor-pointer rounded-md px-1 text-[12px] text-white/55 hover:text-white">
                    {verRepetidos ? "Ocultar repetidos" : `${repetidos} más con el mismo nombre`}
                </button>
            )}
        </div>
    );
}

export default BandaControl;
