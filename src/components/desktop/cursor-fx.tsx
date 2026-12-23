'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Cursor FX (cursor personalizado + animaciones de clic)
// ----------------------------------------------------------------
// <CursorFxHost/>          → aplica el cursor elegido (CSS data-uri) y
//                            pinta las animaciones de clic en una capa
//                            fixed pointer-events-none.
// <CursorSettingsPanel/>   → panel de configuración (glass) reutilizable.
//
// Config persistida en localStorage 'starseed.cursorfx.v1' (SSR-safe,
// useSyncExternalStore). Respeta prefers-reduced-motion: si el usuario
// pide menos movimiento, NO se pintan animaciones de clic.
// Los ids coinciden con desktop-listings.ts (publicables en la Librería).
// Los diseños del Mausbot (src/lib/mausbot/disenos.ts) se aplican aquí: los de
// fábrica pintan su degradado Trinity por cuerpo, y los propios (SVG saneado con
// sanearSvg antes de pintarse) se eligen, se guardan y se borran desde el panel.
// La opción «mausbot» pinta el diseño ACTIVO del Mausbot (config starseed.mausbot.v1):
// cuerpo + degradado, sin cara, con la punta en el anchor del cuerpo (contrato §4).
// PRECEDENCIA DEL PUNTERO (fija en architecture/mausbot-astraura.md §4):
//   1. Mausbot encendido (modo cursor): el host del Mausbot gana a todo lo demás.
//   2. cursorfx: esta hoja de estilo con `!important` (elección explícita del usuario
//      aquí) gana al estilo en línea de Apariencia, así que pisa a `customCursorSvg`.
//   3. customCursorSvg de appearance-context: queda solo para lo no configurado aquí.
// CUR1221A: el cursor StarSeed («starseed-ojo», el símbolo sin el círculo del día)
// y el parpadeo del ojo al hacer clic («parpadeo») son los predeterminados. Con
// ratón se dibuja vivo (cursor-starseed-vivo.tsx) y el puntero nativo se oculta;
// en pantallas táctiles o con movimiento reducido queda el mismo dibujo, quieto,
// como cursor CSS. La versión 2 de la config migra a quien tenía los de fábrica.
// ════════════════════════════════════════════════════════════════

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MousePointer2, MousePointerClick, Accessibility } from "lucide-react";
import { cn } from "@/lib/utils";
import { CUERPOS_MAUSBOT, IDS_CUERPO_MAUSBOT, type CuerpoId } from "@/lib/mausbot/cuerpos";
import { DISENO_POR_DEFECTO, disenoPorId, type DisenoMausbot } from "@/lib/mausbot/disenos";
import { EVENTO_CURSORES_PROPIOS, cssDePropio, cursorPropioPorId, idDePropio, uriDePropio } from "@/lib/desktop/cursores/propios";
import { DISENO_MAUSBOT_FABRICA, EVENTO_MAUSBOT, resolverMausbot } from "@/lib/mausbot/config";
import { sanearSvg, svgADataUrl } from "@/lib/dock/iconos/sanear-svg";
import { MausbotAjustes } from "@/components/mausbot/mausbot-ajustes";
import { CursorDisenosPanel } from "./cursor-disenos-panel";
import { CursorStarseedVivo } from "./cursor-starseed-vivo";
import { cssCursorEstatico, uriCursorEstatico } from "@/lib/desktop/cursor-starseed";
import {
    destinoClicCentral,
    idEsteAparato,
    resolverAjustesCursor,
    type AccionClicCentral,
    type CursorResuelto,
} from "@/lib/desktop/cursor-ajustes";
import { useAlmacenAjustesCursor } from "@/lib/desktop/cursor-ajustes-gancho";
import { usePathname, useRouter } from "next/navigation";
import { CURSOR_LISTINGS, GESTURE_ANIMATION_LISTINGS, PREFIJO_CURSOR_MAUSBOT } from "./desktop-listings";
import {
    CLICK_FX_TTL_MS,
    CONTAINER_STYLE,
    RIPPLE_RING_DELAYS_MS,
    SPARK_DURATION_MS,
    SPARK_STAGGER_MS,
    cleanupTimeoutMs,
    cssDuration,
    type ClickFxKind,
} from "@/lib/desktop/cursor-fx-timing";

// ── Config + store mínimo ────────────────────────────────────────
type CursorMausbotOption = `${typeof PREFIJO_CURSOR_MAUSBOT}${CuerpoId}`;
/** Un diseño propio del Mausbot elegido como cursor (`mausbot-diseno-<id>`). */
type CursorDisenoOption = `mausbot-diseno-${string}`;
const PREFIJO_DISENO = "mausbot-diseno-" as const;
/** Un cursor propio (archivo, Biblioteca, Astraura…; CUR1221C): `propio-<id>`. */
type CursorPropioOption = `propio-${string}`;
export type CursorOption = "starseed-ojo" | "system" | "starseed-triangle" | "orb" | "mausbot" | CursorMausbotOption | CursorDisenoOption | CursorPropioOption;
export type ClickFxOption = "none" | "parpadeo" | "liquid-ripple" | "star-burst" | "neon-bubble";

/**
 * El analizador de la opción de cursor guardada o recibida (contrato mausbot-astraura §4):
 * acepta «system», «starseed-triangle», «orb», «mausbot» (el diseño activo del Mausbot),
 * los cuerpos prefijados («mausbot-<cuerpo>») y los diseños propios; todo lo demás cae
 * al puntero del sistema. Pura, exportada para pruebas.
 */
export function cursorOpcionValida(valor: unknown): CursorOption {
    if (valor === "starseed-ojo" || valor === "system" || valor === "starseed-triangle" || valor === "orb" || valor === "mausbot"
        || esCursorMausbot(valor) || esCursorDiseno(valor) || idDePropio(valor) !== null) {
        return valor as CursorOption;
    }
    return "system";
}

/** Un cuerpo del Mausbot elegido como cursor; cualquier otra cosa cae al puntero del sistema. */
function esCursorMausbot(valor: unknown): valor is CursorMausbotOption {
    return typeof valor === "string"
        && valor.startsWith(PREFIJO_CURSOR_MAUSBOT)
        && (IDS_CUERPO_MAUSBOT as readonly string[]).includes(valor.slice(PREFIJO_CURSOR_MAUSBOT.length));
}

function esCursorDiseno(valor: unknown): valor is CursorDisenoOption {
    return typeof valor === "string" && valor.startsWith(PREFIJO_DISENO) && valor.length > PREFIJO_DISENO.length;
}

/** El id del diseño propio dentro de una opción `mausbot-diseno-<id>` ya validada. */
const idDisenoDeCursor = (cursor: CursorDisenoOption): string => cursor.slice(PREFIJO_DISENO.length);

export interface CursorFxConfig {
    cursor: CursorOption;
    click: ClickFxOption;
}

export function sonAnimacionesClicHabilitadas(config?: CursorFxConfig): boolean {
    const cfg = config ?? readConfig();
    return cfg.click !== "none";
}

const LS_KEY = "starseed.cursorfx.v1";
const FX_EVENT = "starseed:cursorfx";
export const DEFAULT_CONFIG: CursorFxConfig = { cursor: "starseed-ojo", click: "parpadeo" };
/** Versión de la config guardada; la 2 trae el cursor StarSeed de fábrica (CUR1221A). */
export const CURSORFX_VERSION = 2;

const CLICKS_VALIDOS: readonly ClickFxOption[] = ["none", "parpadeo", "liquid-ripple", "star-burst", "neon-bubble"];

/**
 * Lee una config guardada (o que llega de otra neurona) y la migra: lo que se guardó
 * antes de la versión 2 con los valores de fábrica de entonces (puntero del sistema,
 * onda líquida) pasa al cursor StarSeed y al parpadeo; lo que alguien eligió a mano
 * se respeta. Pura, exportada para pruebas.
 */
export function migrarCursorFx(p: Partial<CursorFxConfig> & { v?: unknown }): CursorFxConfig {
    const vieja = p.v !== CURSORFX_VERSION;
    const cursor: CursorOption = vieja && (p.cursor === undefined || p.cursor === "system")
        ? DEFAULT_CONFIG.cursor
        : cursorOpcionValida(p.cursor ?? DEFAULT_CONFIG.cursor);
    const click: ClickFxOption = vieja && (p.click === undefined || p.click === "liquid-ripple")
        ? DEFAULT_CONFIG.click
        : CLICKS_VALIDOS.includes(p.click as ClickFxOption) ? (p.click as ClickFxOption) : DEFAULT_CONFIG.click;
    return { cursor, click };
}

/**
 * La config que se aplica en ESTA neurona: la de la cuenta, salvo el cursor o el
 * clic que esta neurona fije en su capa (cursor-ajustes, CUR1221B). Pura.
 */
export function cursorFxEfectivo(cuenta: CursorFxConfig, neurona: Pick<CursorResuelto, "cursor" | "click">): CursorFxConfig {
    const cursor = neurona.cursor ? cursorOpcionValida(neurona.cursor) : cuenta.cursor;
    const click = neurona.click && CLICKS_VALIDOS.includes(neurona.click as ClickFxOption)
        ? (neurona.click as ClickFxOption)
        : cuenta.click;
    // Un cursor de neurona irreconocible cae al de la cuenta, no al del sistema.
    return { cursor: neurona.cursor && cursor === "system" && neurona.cursor !== "system" ? cuenta.cursor : cursor, click };
}

/** El id de este aparato tras montar (en el servidor no hay). */
export function useIdEsteAparato(): string | null {
    const [id, setId] = useState<string | null>(null);
    useEffect(() => { setId(idEsteAparato()); }, []);
    return id;
}

function isClient(): boolean {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

let cfgCache: { raw: string; value: CursorFxConfig } = { raw: "", value: DEFAULT_CONFIG };

function readConfig(): CursorFxConfig {
    if (!isClient()) return DEFAULT_CONFIG;
    let raw = "";
    try {
        raw = localStorage.getItem(LS_KEY) ?? "";
    } catch {
        raw = "";
    }
    if (raw === cfgCache.raw) return cfgCache.value;
    let value = DEFAULT_CONFIG;
    if (raw) {
        try {
            value = migrarCursorFx(JSON.parse(raw) as Partial<CursorFxConfig> & { v?: unknown });
        } catch {
            value = DEFAULT_CONFIG;
        }
    }
    cfgCache = { raw, value };
    return value;
}

export function setCursorFxConfig(patch: Partial<CursorFxConfig>): void {
    if (!isClient()) return;
    const next = { ...readConfig(), ...patch, v: CURSORFX_VERSION };
    try {
        localStorage.setItem(LS_KEY, JSON.stringify(next));
    } catch { /* noop */ }
    try {
        window.dispatchEvent(new Event(FX_EVENT));
    } catch { /* noop */ }
}

function subscribeConfig(cb: () => void): () => void {
    if (!isClient()) return () => { };
    const onStorage = (e: StorageEvent) => {
        if (e.key === LS_KEY || e.key === null) cb();
    };
    window.addEventListener(FX_EVENT, cb);
    window.addEventListener("storage", onStorage);
    return () => {
        window.removeEventListener(FX_EVENT, cb);
        window.removeEventListener("storage", onStorage);
    };
}

export function useCursorFxConfig(): CursorFxConfig {
    return useSyncExternalStore(subscribeConfig, readConfig, () => DEFAULT_CONFIG);
}

/**
 * Un contador que sube cada vez que cambia la config del Mausbot (`starseed:mausbot`,
 * también cuando llega de otra neurona por realtime-sync): la opción «mausbot» pinta el
 * diseño ACTIVO, y ese cambio de diseño no pasa por `starseed.cursorfx.v1`. Solo dice
 * «redibújate»; el valor se lee de nuevo en `disenoDeCursor`.
 */
function useMausbotTick(): number {
    const [tick, setTick] = useState(0);
    useEffect(() => {
        const bump = () => setTick((n) => n + 1);
        window.addEventListener(EVENTO_MAUSBOT, bump);
        return () => window.removeEventListener(EVENTO_MAUSBOT, bump);
    }, []);
    return tick;
}

/** Sube cuando cambian los cursores propios (aquí o desde otra neurona): «redibújate». */
function usePropiosTick(): number {
    const [tick, setTick] = useState(0);
    useEffect(() => {
        const bump = () => setTick((n) => n + 1);
        const alAlmacen = (e: StorageEvent) => { if (e.key === null || e.key === "starseed.cursores.propios.v1") bump(); };
        window.addEventListener(EVENTO_CURSORES_PROPIOS, bump);
        window.addEventListener("storage", alAlmacen);
        return () => {
            window.removeEventListener(EVENTO_CURSORES_PROPIOS, bump);
            window.removeEventListener("storage", alAlmacen);
        };
    }, []);
    return tick;
}

/**
 * El cuadro de un cursor propio animado (.ani): los navegadores no animan un cursor CSS,
 * así que se cambia la imagen a su ritmo. Quieto con movimiento reducido o en la pestaña oculta.
 */
function useCuadroAnimado(cursor: CursorOption, reducido: boolean, tick: number): number {
    const [cuadro, setCuadro] = useState(0);
    useEffect(() => {
        setCuadro(0);
        const id = idDePropio(cursor);
        const c = id !== null && tick >= 0 ? cursorPropioPorId(id) : null;
        if (!c?.frames || c.frames.length < 2 || reducido) return;
        const t = window.setInterval(() => {
            if (typeof document !== "undefined" && document.hidden) return;
            setCuadro((n) => (n + 1) % c.frames!.length);
        }, Math.max(30, c.msPorFrame ?? 100));
        return () => window.clearInterval(t);
    }, [cursor, reducido, tick]);
    return cuadro;
}

// ── Cursores SVG (data-uri) ──────────────────────────────────────
function svgUri(svg: string): string {
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Triángulo StarSeed: punta afilada, cristal oscuro, borde neón azur→violeta. */
const TRIANGLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#66E3FF"/><stop offset="0.55" stop-color="#007FFF"/><stop offset="1" stop-color="#7C3AED"/></linearGradient></defs><path d="M3.5 1.5 L24.5 13.2 L13.4 16.3 L8.8 26.5 Z" fill="rgba(8,12,24,0.92)" stroke="url(#g)" stroke-width="1.5" stroke-linejoin="round"/><path d="M7 6 L17.6 12.3 L11.9 13.9 L9.5 19 Z" fill="url(#g)" opacity="0.4"/><circle cx="5.2" cy="3.4" r="1" fill="#BFF3FF" opacity="0.9"/></svg>`;

/** Orbe mini: esfera de luz líquida con brillo interior. */
const ORB_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20"><defs><radialGradient id="o" cx="0.35" cy="0.3" r="0.85"><stop offset="0" stop-color="#EAF6FF" stop-opacity="0.95"/><stop offset="0.45" stop-color="#3FB6FF" stop-opacity="0.85"/><stop offset="1" stop-color="#6D28D9" stop-opacity="0.9"/></radialGradient></defs><circle cx="10" cy="10" r="8.2" fill="url(#o)" stroke="rgba(255,255,255,0.75)" stroke-width="1"/><circle cx="7.2" cy="6.4" r="2.3" fill="rgba(255,255,255,0.55)"/></svg>`;

export const CURSOR_PREVIEW_URI: Record<"starseed-triangle" | "orb", string> = {
    "starseed-triangle": svgUri(TRIANGLE_SVG),
    orb: svgUri(ORB_SVG),
};

/** El diseño activo del Mausbot para la opción «mausbot»: el id de la config o el de fábrica. */
export function disenoActivoMausbot(idDiseno: string): DisenoMausbot {
    return disenoPorId(idDiseno && idDiseno.trim() ? idDiseno : DISENO_MAUSBOT_FABRICA);
}

/** La caja común de los SVG de cursor del Mausbot: la que usa `mausbotSvg` en su viewBox. */
const CAJA_MAUSBOT = { lado: 258.541, origen: -15, tamano: 32 } as const;

/**
 * El punto caliente de la opción «mausbot»: la punta viaja al `anchor` del cuerpo
 * (contrato §4), convertido del espacio del cuerpo (que empieza en `origen`) a los
 * px del data URI. Pura, exportada para pruebas; queda sujeta a los bordes del icono.
 */
export function puntaAnchor(anchor: { x: number; y: number }): string {
    const f = CAJA_MAUSBOT.tamano / CAJA_MAUSBOT.lado;
    const sujeta = (n: number) => Math.max(0, Math.min(CAJA_MAUSBOT.tamano - 1, Math.round(n)));
    return `${sujeta((anchor.x - CAJA_MAUSBOT.origen) * f)} ${sujeta((anchor.y - CAJA_MAUSBOT.origen) * f)}`;
}

/** ¿Pinta esta opción un diseño del Mausbot (la opción «mausbot», un cuerpo o un diseño propio)? */
function esCursorDelMausbot(cursor: CursorOption): boolean {
    return cursor === "mausbot" || esCursorMausbot(cursor) || esCursorDiseno(cursor);
}

/** El diseño que pinta un cursor del Mausbot: el activo de la config, un propio por id, de fábrica por cuerpo; desconocido → el de fábrica. */
function disenoDeCursor(cursor: CursorOption): DisenoMausbot {
    if (cursor === "mausbot") return disenoActivoMausbot(resolverMausbot().disenoPorDefecto);
    if (esCursorDiseno(cursor)) return disenoPorId(idDisenoDeCursor(cursor) ?? "");
    if (esCursorMausbot(cursor)) return disenoPorId(`fabrica-${cursor.slice(PREFIJO_CURSOR_MAUSBOT.length)}`);
    return DISENO_POR_DEFECTO;
}

/** El diseño del Mausbot como SVG de cursor: SVG propio saneado o cuerpo del catálogo con su degradado. */
function mausbotSvg(cursor: CursorOption): string | null {
    const diseno = disenoDeCursor(cursor);
    if (diseno.cuerpo === "svg") {
        const r = sanearSvg(diseno.svgCuerpo);
        return r.ok ? r.svg.replace("<svg ", '<svg width="32" height="32" ') : null;
    }
    const cuerpo = CUERPOS_MAUSBOT[diseno.cuerpo];
    const [claro, base, oscuro] = diseno.gradiente;
    const gradiente = `<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${claro}"/><stop offset="0.55" stop-color="${base}"/><stop offset="1" stop-color="${oscuro}"/></linearGradient>`;
    const body = cuerpo.body.replace(/\{\{GRADIENT\}\}/g, "url(#g)");
    return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="-15 -15 258.541 258.541"><defs>${gradiente}</defs><g transform="${cuerpo.fit}">${body}</g></svg>`;
}

/** Vista previa de cualquier cursor; `null` para el puntero del sistema. */
export function cursorPreviewUri(cursor: CursorOption): string | null {
    if (cursor === "starseed-ojo") return uriCursorEstatico();
    const propio = idDePropio(cursor);
    if (propio !== null) {
        // Un cursor propio que aún no llegó a esta neurona (sincronización) no pinta nada: puntero del sistema.
        const c = cursorPropioPorId(propio);
        return c ? uriDePropio(c) : null;
    }
    if (cursor === "starseed-triangle" || cursor === "orb") return CURSOR_PREVIEW_URI[cursor];
    if (!esCursorDelMausbot(cursor)) return null;
    const svg = mausbotSvg(cursor);
    // Los SVG del Mausbot viajan con `svgADataUrl` (charset utf-8): mismo formato que
    // el saneador usa para los iconos del dock; el navegador no ejecuta nada ahí.
    return svg ? svgADataUrl(svg) : null;
}

function cursorCssValue(cursor: CursorOption, cuadro = 0): string | null {
    if (cursor === "starseed-ojo") return cssCursorEstatico();
    const propio = idDePropio(cursor);
    if (propio !== null) {
        const c = cursorPropioPorId(propio);
        return c ? cssDePropio(c, cuadro) : null;
    }
    const uri = cursorPreviewUri(cursor);
    if (!uri) return null;
    if (cursor === "starseed-triangle") return `url("${uri}") 3 2, auto`;
    if (cursor === "orb") return `url("${uri}") 10 10, auto`;
    if (cursor === "mausbot") {
        // La punta (punto caliente) se asienta en el anchor del cuerpo; para un SVG
        // propio sin cuerpo conocido queda al centro, que es lo más prudente.
        const diseno = disenoDeCursor(cursor);
        const punta = diseno.cuerpo === "svg" ? "16 16" : puntaAnchor(CUERPOS_MAUSBOT[diseno.cuerpo].anchor);
        return `url("${uri}") ${punta}, auto`;
    }
    return `url("${uri}") ${disenoDeCursor(cursor).cuerpo === "cursor" ? "8 1" : "16 16"}, auto`;
}

// ── Preferencia de movimiento reducido (viva) ────────────────────
export function useReducedMotionPref(): boolean {
    const [reduced, setReduced] = useState(false);
    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
        const update = () => setReduced(mq.matches);
        update();
        try {
            mq.addEventListener("change", update);
            return () => mq.removeEventListener("change", update);
        } catch {
            // Safari antiguo
            mq.addListener(update);
            return () => mq.removeListener(update);
        }
    }, []);
    return reduced;
}

/** ¿Hay un ratón o un lápiz (any-pointer: fine)? Sin ellos el cursor vivo no tiene sentido. */
export function usePunteroFino(): boolean {
    const [fino, setFino] = useState(false);
    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;
        const mq = window.matchMedia("(any-pointer: fine)");
        const update = () => setFino(mq.matches);
        update();
        try {
            mq.addEventListener("change", update);
            return () => mq.removeEventListener("change", update);
        } catch {
            mq.addListener(update);
            return () => mq.removeListener(update);
        }
    }, []);
    return fino;
}

/** El Mausbot encendido como cursor gana al cursor StarSeed vivo (contrato §4). */
function mausbotEsElCursor(): boolean {
    try {
        const m = resolverMausbot();
        return m.encendido && m.modo !== "acompanante";
    } catch {
        return false;
    }
}

/**
 * ¿Se dibuja el cursor StarSeed vivo? Solo con el cursor «starseed-ojo», con ratón o
 * lápiz, sin movimiento reducido y sin el Mausbot como cursor. Pura, para pruebas.
 */
export function cursorVivoActivo(cfg: CursorFxConfig, o: { punteroFino: boolean; reducido: boolean; mausbotCursor: boolean }): boolean {
    return cfg.cursor === "starseed-ojo" && o.punteroFino && !o.reducido && !o.mausbotCursor;
}

// ── Host: cursor + capa de efectos de clic ───────────────────────
interface ClickEffect {
    id: number;
    x: number;
    y: number;
    kind: Exclude<ClickFxOption, "none">;
}

const MAX_EFFECTS = 24;
/** Re-exported for internal use; single source of truth lives in cursor-fx-timing.ts. */
const EFFECT_TTL: Record<Exclude<ClickFxOption, "none">, number> = CLICK_FX_TTL_MS;

// Un solo host activo aunque se monte dos veces (página + orquestador global futuro).
let hostActive = false;

export function CursorFxHost(): React.ReactElement | null {
    const cfgCuenta = useCursorFxConfig();
    const almacen = useAlmacenAjustesCursor();
    const idAparato = useIdEsteAparato();
    const resuelto = resolverAjustesCursor(almacen, idAparato);
    const cfg = cursorFxEfectivo(cfgCuenta, resuelto);
    const ajustes = resuelto.ajustes;
    const reduced = useReducedMotionPref();
    // El diseño activo del Mausbot puede cambiar por su propio evento (panel, orbe,
    // realtime): sin esto, el cursor «mausbot» quedaría pintando el diseño viejo.
    const mausbotTick = useMausbotTick();
    const propiosTick = usePropiosTick();
    const cuadro = useCuadroAnimado(cfg.cursor, reduced, propiosTick);
    const punteroFino = usePunteroFino();
    // mausbotTick hace que esto se vuelva a leer cuando cambia la config del Mausbot.
    const vivo = mausbotTick >= 0 && cursorVivoActivo(cfg, { punteroFino, reducido: reduced, mausbotCursor: mausbotEsElCursor() });
    const [effects, setEffects] = useState<ClickEffect[]>([]);
    const idRef = useRef(0);
    const [mounted, setMounted] = useState(false);
    
    useEffect(() => {
        setMounted(true);
    }, []);

    // CUR1222A: el turno de host se toma en un efecto, no al renderizar. Si React
    // descarta un render (un error de hidratación de la página, como el #418 que
    // había en /escritorios), el inicializador de useState ya había puesto la marca
    // global y el render bueno se quedaba sin host: ni cursor vivo ni clic. Los
    // efectos solo corren en lo que se monta de verdad.
    const [isPrimary, setIsPrimary] = useState(false);

    useEffect(() => {
        if (hostActive) return;
        hostActive = true;
        setIsPrimary(true);
        return () => {
            hostActive = false;
        };
    }, []);

    // Cursor personalizado: hoja de estilo global (opt-in, reversible).
    useEffect(() => {
        if (!isPrimary || typeof document === "undefined") return;
        // Con el cursor vivo, el nativo se oculta (la capa lo dibuja); sin él, el dibujo quieto.
        const value = vivo ? "none" : cursorCssValue(cfg.cursor, cuadro);
        const STYLE_ID = "starseed-cursorfx-style";
        const prevEl = document.getElementById(STYLE_ID);
        if (prevEl) prevEl.remove();
        if (!value) return;
        const el = document.createElement("style");
        el.id = STYLE_ID;
        el.textContent = [
            `*, *::before, *::after { cursor: ${value} !important; }`,
            // Los campos de texto conservan el caret para no perder usabilidad
            // (con el cursor vivo, su viga de texto hace ese papel).
            vivo ? "" : `input:not([type="range"]):not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), textarea, [contenteditable="true"] { cursor: text !important; }`,
        ].join("\n");
        document.head.appendChild(el);
        return () => {
            try {
                document.getElementById(STYLE_ID)?.remove();
            } catch { /* noop */ }
        };
    }, [cfg.cursor, isPrimary, mausbotTick, propiosTick, cuadro, vivo]);

    // Animación de clic: escucha global de pointerdown → pinta en la capa.
    useEffect(() => {
        if (!isPrimary || typeof window === "undefined") return;
        if (cfg.click === "none" || reduced) return;
        // El parpadeo lo hace el propio ojo del cursor vivo; sin él, un ojo pequeño en el punto.
        if (cfg.click === "parpadeo" && vivo) return;
        const kind = cfg.click;
        const onDown = (e: PointerEvent) => {
            // Solo interacciones principales (botón izq. / toque / stylus).
            if (e.button !== 0 && e.pointerType === "mouse") return;
            const id = ++idRef.current;
            setEffects((list) => {
                const next = [...list, { id, x: e.clientX, y: e.clientY, kind }];
                return next.length > MAX_EFFECTS ? next.slice(next.length - MAX_EFFECTS) : next;
            });
            window.setTimeout(() => {
                setEffects((list) => list.filter((fx) => fx.id !== id));
            }, cleanupTimeoutMs(kind as ClickFxKind));
        };
        window.addEventListener("pointerdown", onDown, { capture: true, passive: true });
        return () => window.removeEventListener("pointerdown", onDown, { capture: true } as EventListenerOptions);
    }, [cfg.click, reduced, isPrimary, vivo]);

    if (!mounted || !isPrimary) return null;

    return (
        <div aria-hidden data-cursor-fx-capa style={CONTAINER_STYLE}>
            <style>{CLICK_FX_CSS}</style>
            {vivo && <CursorVivoConRuta parpadeaAlClic={cfg.click !== "none"} ajustes={ajustes} />}
            {ajustes.clicCentral !== "ninguna" && <AccionClicCentralHost accion={ajustes.clicCentral} />}
            {effects.map((fx) => (
                <ClickFxNode key={fx.id} fx={fx} />
            ))}
        </div>
    );
}

/** CUR1222A: al llegar a otra ruta se acaba el «cargando» del enlace pulsado. Solo el cursor vivo pide la ruta. */
function CursorVivoConRuta(props: Omit<React.ComponentProps<typeof CursorStarseedVivo>, "ruta">): React.ReactElement {
    return <CursorStarseedVivo {...props} ruta={usePathname()} />;
}

/** El clic central (la rueda) lanza la acción elegida en vez de su comportamiento de siempre. */
function AccionClicCentralHost({ accion }: { accion: AccionClicCentral }): null {
    const router = useRouter();
    useEffect(() => {
        const destino = destinoClicCentral(accion);
        if (!destino) return;
        const alPulsar = (e: MouseEvent) => {
            if (e.button !== 1) return;
            e.preventDefault(); // sin el desplazamiento automático de la rueda
            if (destino.tipo === "ruta") router.push(destino.ruta);
            else window.dispatchEvent(new CustomEvent(destino.nombre, { detail: destino.detalle }));
        };
        // Un enlace con la rueda abriría otra pestaña además de la acción.
        const alAux = (e: MouseEvent) => { if (e.button === 1) e.preventDefault(); };
        window.addEventListener("mousedown", alPulsar, true);
        window.addEventListener("auxclick", alAux, true);
        return () => {
            window.removeEventListener("mousedown", alPulsar, true);
            window.removeEventListener("auxclick", alAux, true);
        };
    }, [accion, router]);
    return null;
}

function ClickFxNode({ fx }: { fx: ClickEffect }): React.ReactElement {
    const base: React.CSSProperties = { position: "absolute", left: fx.x, top: fx.y };
    if (fx.kind === "liquid-ripple") {
        return (
            <span style={base}>
                <span className="ss-cfx-ring" style={{ borderColor: "rgba(255,255,255,0.85)" }} />
                <span className="ss-cfx-ring" style={{ borderColor: "rgba(102,227,255,0.8)", animationDelay: `${RIPPLE_RING_DELAYS_MS[1]}ms`, width: 18, height: 18 }} />
                <span className="ss-cfx-ring" style={{ borderColor: "rgba(0,127,255,0.55)", animationDelay: `${RIPPLE_RING_DELAYS_MS[2]}ms`, width: 26, height: 26 }} />
            </span>
        );
    }
    if (fx.kind === "parpadeo") {
        // El ojo del símbolo, pequeño, que parpadea donde tocaste.
        return (
            <span style={base}>
                <svg className="ss-cfx-ojo" width="30" height="18" viewBox="-6 -6 112 72">
                    <path d="M0 30Q50 -14 100 30Q50 74 0 30Z" fill="#FFFFFF" stroke="#0A0F1D" strokeWidth="4" />
                    <circle cx="50" cy="30" r="17" fill="#272525" />
                    <circle cx="56" cy="23" r="5" fill="#FFFFFF" />
                    <rect className="ss-cfx-parpado" x="-4" y="-6" width="108" height="36" fill="#141B2E" />
                    <rect className="ss-cfx-parpado-inf" x="-4" y="30" width="108" height="36" fill="#141B2E" />
                    <path className="ss-cfx-pestana" d="M2 31Q50 52 98 31" fill="none" stroke="#00F0FF" strokeWidth="5" strokeLinecap="round" />
                </svg>
            </span>
        );
    }
    if (fx.kind === "star-burst") {
        const sparks = [
            { dx: "0px", dy: "-30px" },
            { dx: "30px", dy: "0px" },
            { dx: "0px", dy: "30px" },
            { dx: "-30px", dy: "0px" },
        ];
        return (
            <span style={base}>
                <svg className="ss-cfx-star" width="34" height="34" viewBox="0 0 24 24">
                    <defs>
                        <linearGradient id={`ssg-${fx.id}`} x1="0" y1="0" x2="1" y2="1">
                            <stop offset="0" stopColor="#FFFFFF" />
                            <stop offset="0.6" stopColor="#66E3FF" />
                            <stop offset="1" stopColor="#FFBF00" />
                        </linearGradient>
                    </defs>
                    <path
                        d="M12 0 C13 8 16 11 24 12 C16 13 13 16 12 24 C11 16 8 13 0 12 C8 11 11 8 12 0 Z"
                        fill={`url(#ssg-${fx.id})`}
                    />
                </svg>
                {sparks.map((s, i) => (
                    <span
                        key={i}
                        className="ss-cfx-spark"
                        style={{ ["--dx" as string]: s.dx, ["--dy" as string]: s.dy, animationDelay: `${i * SPARK_STAGGER_MS}ms` }}
                    />
                ))}
            </span>
        );
    }
    // neon-bubble
    return (
        <span style={base}>
            <span className="ss-cfx-bubble" />
        </span>
    );
}

const CLICK_FX_CSS = `
.ss-cfx-ojo{
  position:absolute; left:0; top:0; overflow:visible;
  transform:translate(-50%,-50%) scale(.6); opacity:0;
  filter:drop-shadow(0 0 6px rgba(0,240,255,.55));
  animation:ss-cfx-ojo ${cssDuration("parpadeo")} cubic-bezier(.22,1,.36,1) forwards;
}
@keyframes ss-cfx-ojo{
  0%{transform:translate(-50%,-50%) scale(.6);opacity:0}
  18%{transform:translate(-50%,-50%) scale(1.08);opacity:1}
  70%{transform:translate(-50%,-50%) scale(1);opacity:1}
  100%{transform:translate(-50%,-50%) scale(.9);opacity:0}
}
.ss-cfx-parpado,.ss-cfx-parpado-inf{transform-box:fill-box;transform:scaleY(0);animation:ss-cfx-parpado ${cssDuration("parpadeo")} linear forwards}
.ss-cfx-parpado{transform-origin:50% 0%}
.ss-cfx-parpado-inf{transform-origin:50% 100%}
.ss-cfx-pestana{opacity:0;animation:ss-cfx-pestana ${cssDuration("parpadeo")} linear forwards}
@keyframes ss-cfx-parpado{0%,22%{transform:scaleY(0)}38%,48%{transform:scaleY(1)}64%,100%{transform:scaleY(0)}}
@keyframes ss-cfx-pestana{0%,30%{opacity:0}38%,48%{opacity:1}58%,100%{opacity:0}}
@media (prefers-reduced-motion: reduce){.ss-cfx-ojo,.ss-cfx-parpado,.ss-cfx-parpado-inf,.ss-cfx-pestana{animation:none}}
.ss-cfx-ring{
  position:absolute; left:0; top:0; width:12px; height:12px; border-radius:9999px;
  border:2px solid rgba(255,255,255,.85);
  transform:translate(-50%,-50%) scale(.3); opacity:.9;
  box-shadow:0 0 12px rgba(102,227,255,.45);
  animation:ss-cfx-ripple ${cssDuration("liquid-ripple")} cubic-bezier(.22,.85,.35,1) forwards;
}
@keyframes ss-cfx-ripple{
  from{transform:translate(-50%,-50%) scale(.3);opacity:.9}
  60%{opacity:.5}
  to{transform:translate(-50%,-50%) scale(2.8);opacity:0}
}
.ss-cfx-star{
  position:absolute; left:0; top:0;
  transform:translate(-50%,-50%) scale(.3); opacity:0;
  filter:drop-shadow(0 0 8px rgba(102,227,255,.8));
  animation:ss-cfx-starburst ${cssDuration("star-burst")} cubic-bezier(.2,.9,.3,1) forwards;
}
@keyframes ss-cfx-starburst{
  0%{transform:translate(-50%,-50%) scale(.3) rotate(0deg);opacity:0}
  22%{opacity:1}
  60%{transform:translate(-50%,-50%) scale(1.12) rotate(14deg);opacity:.95}
  100%{transform:translate(-50%,-50%) scale(.8) rotate(22deg);opacity:0}
}
.ss-cfx-spark{
  position:absolute; left:0; top:0; width:4px; height:4px; border-radius:9999px;
  background:linear-gradient(135deg,#FFFFFF,#66E3FF);
  transform:translate(-50%,-50%); opacity:.95;
  box-shadow:0 0 6px rgba(102,227,255,.9);
  animation:ss-cfx-spark ${SPARK_DURATION_MS / 1000}s ease-out forwards;
}
@keyframes ss-cfx-spark{
  from{transform:translate(-50%,-50%) scale(1);opacity:.95}
  to{transform:translate(calc(-50% + var(--dx)),calc(-50% + var(--dy))) scale(.35);opacity:0}
}
.ss-cfx-bubble{
  position:absolute; left:0; top:0; width:22px; height:22px; border-radius:9999px;
  border:2px solid rgba(57,255,20,.85);
  background:radial-gradient(circle at 32% 28%, rgba(255,255,255,.5), rgba(34,211,238,.12) 55%, rgba(168,85,247,.14));
  transform:translate(-50%,-50%) scale(.35); opacity:.95;
  box-shadow:0 0 14px rgba(57,255,20,.35), inset 0 0 8px rgba(255,255,255,.25);
  animation:ss-cfx-bubble ${cssDuration("neon-bubble")} cubic-bezier(.3,.7,.4,1) forwards;
}
@keyframes ss-cfx-bubble{
  0%{transform:translate(-50%,-50%) scale(.35);opacity:.95}
  45%{transform:translate(-50%,calc(-50% - 12px)) scale(1.06,.92);opacity:.9}
  75%{transform:translate(-50%,calc(-50% - 22px)) scale(.94,1.08);opacity:.75}
  100%{transform:translate(-50%,calc(-50% - 32px)) scale(1.35);opacity:0}
}
`;

// ── Panel de ajustes (reutilizable desde la barra del escritorio) ─
export function CursorSettingsPanel({ className }: { className?: string }): React.ReactElement {
    const cfg = useCursorFxConfig();
    const reduced = useReducedMotionPref();
    // Redibuja la vista previa («mausbot» pinta el diseño activo) si la config cambia.
    useMausbotTick();

    return (
        <div className={cn("space-y-5", className)}>
            <section className="space-y-2">
                <h4 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                    <MousePointer2 className="size-3.5" /> Cursor
                </h4>
                <div className="grid grid-cols-3 gap-2">
                    {CURSOR_LISTINGS.map((c) => {
                        const selected = cfg.cursor === c.id;
                        const uri = cursorPreviewUri(c.id as CursorOption);
                        return (
                            <button
                                key={c.id}
                                type="button"
                                onClick={() => setCursorFxConfig({ cursor: c.id as CursorOption })}
                                title={c.descripcion}
                                className={cn(
                                    "group flex flex-col items-center gap-1.5 rounded-2xl border p-3 transition-all duration-200 cursor-pointer",
                                    selected
                                        ? "border-sky-400/60 bg-sky-400/10 shadow-[0_0_18px_rgba(56,189,248,0.25)]"
                                        : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/20",
                                )}
                            >
                                <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-black/30">
                                    {uri ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={uri} alt="" className="size-6" draggable={false} />
                                    ) : (
                                        <MousePointer2 className="size-5 text-white/80" />
                                    )}
                                </span>
                                <span className="text-[11px] font-bold leading-tight text-center">{c.nombre}</span>
                            </button>
                        );
                    })}
                    {(() => {
                        // Opción «mausbot» (contrato mausbot-astraura §4): pinta el diseño
                        // ACTIVO de la cuenta (starseed.mausbot.v1) y enlaza a sus ajustes.
                        const selected = cfg.cursor === "mausbot";
                        const uri = cursorPreviewUri("mausbot");
                        return (
                            <button
                                type="button"
                                onClick={() => setCursorFxConfig({ cursor: "mausbot" })}
                                aria-pressed={selected}
                                title="El Mausbot de Astraura, con el diseño activo de tu cuenta"
                                className={cn(
                                    "group flex flex-col items-center gap-1.5 rounded-2xl border p-3 transition-all duration-200 cursor-pointer",
                                    selected
                                        ? "border-sky-400/60 bg-sky-400/10 shadow-[0_0_18px_rgba(56,189,248,0.25)]"
                                        : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/20",
                                )}
                            >
                                <span className="grid size-10 place-items-center rounded-xl border border-white/10 bg-black/30">
                                    {uri ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={uri} alt="" className="size-6" draggable={false} />
                                    ) : (
                                        <MousePointer2 className="size-5 text-white/80" />
                                    )}
                                </span>
                                <span className="text-[11px] font-bold leading-tight text-center">Mausbot de Astraura</span>
                            </button>
                        );
                    })()}
                </div>
            </section>

            <CursorDisenosPanel
                actual={cfg.cursor}
                disenoActual={esCursorDelMausbot(cfg.cursor) ? disenoDeCursor(cfg.cursor) : null}
                opcionDe={(id) => `${PREFIJO_DISENO}${id}`}
                previewDe={cursorPreviewUri}
                onElegir={(opcion) => setCursorFxConfig({ cursor: opcion })}
            />

            {cfg.cursor === "mausbot" && (
                <section className="space-y-2">
                    <h4 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                        <MousePointer2 className="size-3.5" /> Ajustes del Mausbot
                    </h4>
                    <MausbotAjustes />
                </section>
            )}

            <section className="space-y-2">
                <h4 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                    <MousePointerClick className="size-3.5" /> Animación de clic
                </h4>
                <div className="grid grid-cols-2 gap-2">
                    {GESTURE_ANIMATION_LISTINGS.map((g) => {
                        const selected = cfg.click === g.id;
                        return (
                            <button
                                key={g.id}
                                type="button"
                                onClick={() => setCursorFxConfig({ click: g.id as ClickFxOption })}
                                title={g.descripcion}
                                className={cn(
                                    "flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-all duration-200 cursor-pointer",
                                    selected
                                        ? "border-emerald-400/50 bg-emerald-400/10 shadow-[0_0_18px_rgba(52,211,153,0.2)]"
                                        : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08] hover:border-white/20",
                                )}
                            >
                                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-black/30 text-base">
                                    {g.preview}
                                </span>
                                <span className="min-w-0">
                                    <span className="block truncate text-[11px] font-bold">{g.nombre}</span>
                                    <span className="mt-0.5 flex gap-1">
                                        {g.paleta.slice(0, 3).map((p) => (
                                            <span key={p} className="size-1.5 rounded-full" style={{ background: p }} />
                                        ))}
                                    </span>
                                </span>
                            </button>
                        );
                    })}
                </div>
            </section>

            <div className="rounded-2xl border border-white/10 bg-black/25 px-3 py-2.5 text-center">
                <p className="text-[11px] text-muted-foreground">
                    Haz clic en cualquier parte para probar la animación.
                </p>
                {reduced && (
                    <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-amber-300/90">
                        <Accessibility className="size-3.5" />
                        Movimiento reducido activo: las animaciones de clic se pausan.
                    </p>
                )}
            </div>
        </div>
    );
}
