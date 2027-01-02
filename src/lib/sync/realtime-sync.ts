"use client";

/*
 * realtime-sync — Motor de SINCRONIZACIÓN EN TIEMPO REAL entre dispositivos
 * de la MISMA CUENTA (y base para grupos).
 * ═══════════════════════════════════════════════════════════════════════════
 * Escritorios, cursor, chats de Aurora, memorias/cerebros, dock, pizarras y
 * navegador, ajustes… se reflejan al instante en todos los dispositivos con
 * sesión StarSeed activa.
 *
 * SOP / fuente de verdad: architecture/libreria-biblioteca-sync.md §4.
 * Contrato reutilizado: src/lib/sync/entity-state.ts (deviceId(), no se
 * modifica). Claves reutilizadas: src/lib/settings-sync.ts (SYNCED_KEYS +
 * SYNCED_PREFIXES + SYNCED_PREFIX_EXCLUDE).
 *
 * Cómo funciona:
 *  1. PARCHE LOCAL — se envuelve `localStorage.setItem` UNA sola vez
 *     (idempotente, HMR-safe) para detectar escrituras de claves/prefijos
 *     sincronizados. Cada escritura agenda un push con debounce (1-2s).
 *     También se escucha el evento nativo `storage` (cambios desde OTRAS
 *     pestañas de este mismo dispositivo) para no perder esos cambios.
 *  2. PUSH — con sesión activa, se mezclan (merge no destructivo, igual que
 *     desktop-store.ts / library-sync.ts) las claves cambiadas dentro de
 *     `user_settings.prefs` y se hace upsert. Se etiqueta con deviceId()
 *     para que el resto de dispositivos sepan quién escribió.
 *  3. TIEMPO REAL — dos canales complementarios:
 *       a) `postgres_changes` sobre la propia fila de `user_settings` (fuente
 *          de verdad, algo más lenta pero fiable — sobrevive reconexiones).
 *       b) canal broadcast `acct:<uid>` con payload {deviceId, changes}: el
 *          push también emite un broadcast inmediatamente tras el upsert
 *          para latencia mínima (no espera el eco de postgres_changes).
 *     En ambos casos, si el cambio lo originó ESTE dispositivo (mismo
 *     deviceId) se IGNORA (anti-eco: nunca re-aplicamos ni re-empujamos
 *     nuestro propio cambio).
 *  4. APLICAR REMOTO — al recibir un cambio de OTRO dispositivo: se escribe
 *     en localStorage con un flag anti-eco activo (para que el propio parche
 *     de setItem no vuelva a agendar un push), y se despachan eventos para
 *     que la UI se actualice en vivo:
 *       · CustomEvent 'starseed:sync:apply' { keys: string[] } — genérico.
 *       · Los eventos CONCRETOS que cada store ya escucha en su propio
 *         documento (storage NO se dispara en la misma pestaña), p. ej.
 *         'starseed:desktops', 'starseed:cursorfx', 'starseed:aurora-chatlog'…
 *         (ver EVENT_BY_KEY / EVENT_BY_PREFIX más abajo).
 *
 * Principios (metagenesis.md · Identidad Soberana + Privacidad↔Transparencia):
 *  - Local-first: sin sesión o sin tabla, el motor no hace nada (no rompe).
 *  - Nunca lanza: todo try/catch: un fallo de red jamás debe tirar la UI.
 *  - Privacidad: solo viajan las claves/prefijos de settings-sync.ts (las
 *    claves API/secretos quedan siempre fuera, igual que en settings-sync).
 *  - Aditivo: no reemplaza push/pull manual de account-sync-panel.tsx ni los
 *    respaldos propios de desktop-store.ts/library-sync.ts — coexiste con
 *    ellos (mismo jsonb `prefs`, distintas claves; merge no destructivo).
 */

import { createClient } from "@/utils/supabase/client";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { deviceId } from "@/lib/sync/entity-state";
import { crearVueltaCanal } from "@/lib/sync/canal-que-vuelve";
import { estadoDelToken, ponerTokenVigente } from "@/lib/sync/token-canal";
import {
    SYNCED_KEYS,
    SYNCED_PREFIXES,
    SYNCED_PREFIX_EXCLUDE,
    isNeverSyncedKey,
    sanitizeForCloud,
    mergeLocalSecrets,
    isAuroraKey,
    isIntegrationConfigKey,
    esClaveFusionable,
    fusionarConLocal,
} from "@/lib/settings-sync";
// Config de sync por perfiles (Adenda 65 · SOP §10): gating de claves de
// ámbito perfil (p. ej. escritorios anclados a perfil) antes de push/aplicar.
// `shouldSyncKey` es la ÚNICA puerta: ya devuelve true para las claves de
// ámbito cuenta (como todas las de Aurora/Astraura, ver Adenda 68 · A).
import { shouldSyncKey } from "@/lib/sync/sync-profiles-config";
import { activeProfileId } from "@/lib/profiles/profiles";
// Adenda 149 · tanda 3: el dock que llega de la cuenta se NORMALIZA antes de
// escribirlo (ver el comentario en applyRemoteChanges). Módulo puro y sin
// dependencias a propósito — no arrastra el catálogo de iconos a este bundle.
import { DOCK_STORAGE_KEY, normalizeDockSyncValue } from "@/lib/dock/dock-defaults";
// (Ola MBT1027) El Mausbot guarda su config con su propio evento (EVENTO_MAUSBOT,
 //  src/lib/mausbot/config.ts); el valor que llega de otro dispositivo usa el mismo evento.
 import { EVENTO_MAUSBOT } from "@/lib/mausbot/config";
// (FOR1221A) Ajustes del control directo: mismo evento al guardar aquí y al llegar de otro dispositivo.
import { EVENTO_AJUSTES_CONTROL } from "@/lib/control-directo/perfil";
// (MTN1027C · Meta^n) Las directivas de automejora de las capas viajan con la cuenta
// (astraura/capas/directivas-almacen.ts); al llegar de otro medio suena su evento propio
// y lo que baja se SANEA con `normalizarRegistroDirectivas` antes de escribirse (abajo).
import {
    CLAVE_DIRECTIVAS,
    EVENTO_DIRECTIVAS,
    normalizarRegistroDirectivas,
} from "@/lib/astraura/capas/directivas-almacen";
// (MVD1027H0 · H0) Qué sujetos tienen cápsula Memvid encendida (capsulas-ajustes.ts).
import { CAPSULAS_KEY, CAPSULAS_EVENT, normalizarSujetosCapsulas } from "@/lib/memorias/capsulas-ajustes";
// Adenda 69 · A: ÚNICA puerta de escritura a `user_settings.prefs`. Manda solo
// el parche y Postgres lo funde de forma atómica. Sustituye al `upsert` de la
// columna entera, que borraba las claves de los demás módulos (ver user-prefs.ts).
import { mergeUserPrefs, recordarPrefsServidor, olvidarHuellasPrefs } from "@/lib/sync/user-prefs";
// Contrato «consumo» (2026-09-29): id de cuenta sin red y pestaña líder.
import { uidActual } from "@/lib/consumo/usuario";
import { esLider } from "@/lib/consumo/lider-pestana";
// (2026-09-29 · persistencia entre medios) La lectura única de las preferencias al arrancar es
// ESENCIAL para el guardián (no cae por el presupuesto local) y su fallo se hace visible.
import { leerAvisoConsumo, senalEsencial, suscribirConsumo } from "@/lib/consumo/guardian";
import { frenoActivo } from "@/lib/consumo/freno";

// ── Configuración ────────────────────────────────────────────────────────────
/** Toggle persistido (ON por defecto con sesión). */
export const REALTIME_SYNC_TOGGLE_KEY = "starseed.sync.realtime.v1";
/** Evento genérico despachado tras aplicar cambios remotos (además de los
 *  eventos concretos de cada store, ver EVENT_BY_KEY/EVENT_BY_PREFIX). */
export const SYNC_APPLY_EVENT = "starseed:sync:apply";
/** Evento de cambio de estado del motor (para paneles de Ajustes/Centro de Control). */
export const SYNC_STATUS_EVENT = "starseed:sync:status";
/**
 * Evento GENÉRICO de Aurora/Astraura (Adenda 68 · A): se despacha SIEMPRE que
 * llega de la cuenta un cambio de cualquier clave de Aurora/Astraura, además
 * de los eventos concretos que ya escucha cada panel. Sirve de red de
 * seguridad: una superficie nueva solo tiene que escuchar ESTE evento para
 * releer su config y estar viva en todos los dispositivos.
 */
export const AURORA_CONFIG_EVENT = "starseed:aurora-config-updated";

/**
 * Marcas de tiempo LWW por clave, LOCALES a este dispositivo (NO se sincroniza:
 * está en NEVER_SYNCED_KEYS). Guarda cuándo se escribió por última vez cada
 * clave EN ESTE dispositivo, para poder compararla con la marca que viaja en la
 * nube y no pisar nunca un cambio más nuevo.
 */
const LOCAL_META_KEY = "starseed.sync.meta.v1";
/** Sub-objeto reservado dentro de `user_settings.prefs` con las marcas LWW. */
const CLOUD_META_FIELD = "__meta";

/**
 * (2026-09-29 · contrato «consumo») Debounce de subida ≥ 2 s (antes 800 ms) y solo con cambio
 * REAL: el parche de `setItem` ignora escrituras con el mismo valor, `mergeUserPrefs` omite las
 * claves que la cuenta ya tiene, y el cambio que llega de OTRA pestaña por el evento `storage`
 * solo lo reenvía la pestaña líder, más tarde, y solo si la nube aún no lo tiene (lo normal es
 * que la pestaña de origen ya lo haya subido).
 */
export const PUSH_DEBOUNCE_MS = 2000;
/** Espera extra antes de reenviar un cambio visto por el evento `storage` (da tiempo al origen). */
const PUSH_DESDE_OTRA_PESTANA_MS = 6000;
const SELF_ECHO_WINDOW_MS = 4000;

// ── Tipos ────────────────────────────────────────────────────────────────────
export type RealtimeSyncState = "idle" | "connecting" | "connected" | "error" | "disabled" | "no-session";

export interface RealtimeSyncStatus {
    state: RealtimeSyncState;
    /** Epoch ms del último cambio aplicado o subido, o null si ninguno esta sesión. */
    lastChangeAt: number | null;
    /** Última clave que cambió (informativa). */
    lastKey: string | null;
    /** Dispositivo de origen del último cambio remoto aplicado (informativo). */
    lastFromDevice: string | null;
    /** deviceId de este dispositivo. */
    deviceId: string;
}

type StatusListener = (status: RealtimeSyncStatus) => void;

interface BroadcastPayload {
    deviceId: string;
    changes: Record<string, unknown>;
    at: number;
    /** Marca LWW por clave (epoch ms). Ausente en emisores antiguos → se trata como 0. */
    meta?: Record<string, number>;
}

// ── Broadcast sin REST (NUB1126A-d1-d3) ─────────────────────────────────────
// `channel.send` sobre un canal que aún no se ha unido cae a `POST /realtime/v1/api/broadcast`
// (6.124 peticiones REST el 26-11). Aquí solo se envía por el websocket ya abierto: lo que llega
// antes se guarda en una cola corta y sale al unirse; los cambios de ajustes se agrupan y no se
// repite lo que ya se mandó con el mismo valor.
export const BROADCAST_AGRUPA_MS = 1500;
export const BROADCAST_COLA_MAX = 20;

/** Quita de `changes` lo que ya se envió con el mismo valor (compara serializado). */
export function cambiosNuevosParaBroadcast(
    changes: Record<string, unknown>,
    ultimos: ReadonlyMap<string, string>,
): Record<string, unknown> {
    const nuevos: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(changes)) {
        let s: string;
        try { s = JSON.stringify(v) ?? "undefined"; } catch { s = `#${Date.now()}`; }
        if (ultimos.get(k) !== s) nuevos[k] = v;
    }
    return nuevos;
}

/** Junta dos parches seguidos: gana el más nuevo por clave y se conserva la marca LWW mayor. */
export function fusionarPayloadsBroadcast(previo: BroadcastPayload | null, nuevo: BroadcastPayload): BroadcastPayload {
    if (!previo) return nuevo;
    const meta: Record<string, number> = { ...(previo.meta ?? {}) };
    for (const [k, t] of Object.entries(nuevo.meta ?? {})) meta[k] = Math.max(meta[k] ?? 0, t);
    return { deviceId: nuevo.deviceId, changes: { ...previo.changes, ...nuevo.changes }, at: nuevo.at, meta };
}

/** Añade a la cola acotada: si se llena, se descarta lo más viejo. */
export function encolarAcotado<T>(cola: readonly T[], item: T, max = BROADCAST_COLA_MAX): T[] {
    const sig = [...cola, item];
    return sig.length > max ? sig.slice(sig.length - max) : sig;
}

// ── Mapeo clave → evento(s) concretos que cada store ya escucha ─────────────
// (storage NO se dispara en el propio documento; hay que replicar el evento
// custom que cada store usa para refrescar su UI en la MISMA pestaña).
const EVENT_BY_KEY: Record<string, string[]> = {
    "starseed.desktops.v1": ["starseed:desktops"],
    "starseed.salvapantallas.v1": ["starseed:salvapantallas-config"],
    "starseed.cursorfx.v1": ["starseed:cursorfx"],
    "starseed.temas.v1": ["starseed:temas"],
    "starseed.hub.aportaciones.v1": ["starseed:hub-aportaciones"],
    "starseed.cursor.ajustes.v1": ["starseed:cursor-ajustes"],
    "starseed.cursores.propios.v1": ["starseed:cursores-propios"],
    "starseed.cursor.orillas.v1": ["starseed:cursor-orillas"],
// (Ola MBT1027) El Mausbot ya emite su evento propio al guardar (EVENTO_MAUSBOT,
 //  src/lib/mausbot/config.ts); el mismo evento sirve para el valor que llega de otro dispositivo.
  "starseed.mausbot.v1": [EVENTO_MAUSBOT],
  "starseed.mausbot.disenes.v1": [EVENTO_MAUSBOT],
  "starseed.control-directo.ajustes.v1": [EVENTO_AJUSTES_CONTROL],
  // (MTN1027C · Meta^n) Directivas de automejora de las capas: viajan con la cuenta.
 "starseed.capas.directivas.v1": [EVENTO_DIRECTIVAS],
 // (MVD1027H0 · H0) Qué sujetos tienen cápsula Memvid: viaja con la cuenta.
 "starseed.memorias.capsulas.v1": [CAPSULAS_EVENT],
 "starseed.aurora.chatlog.v1": ["starseed:aurora-chatlog"],
    "starseed.aurora.orb.pos.v1": ["starseed:aurora-orb-visibility"],
    "starseed.dock.items.v2": ["starseed:sync:apply"],
    "starseed.dock.folders.v1": ["starseed:sync:apply"],
    "starseed.dock.iconos.v1": ["starseed:dock-iconos"],
    "starseed.widgets.estilos.v1": ["starseed:widgets-estilos"],
    "starseed.library.installed.v1": ["starseed:library"],
    "starseed.library.mine.v1": ["starseed:library"],
    "starseed.library.published.v1": ["starseed:library"],
    "starseed.library.ratings.v1": ["starseed:library"],
    "starseed.library.usage.v1": ["starseed:library"],
    "starseed.neurons.prefs.v1": ["starseed:neurons"],
    "starseed.alarms.v1": ["starseed:alarms"],
    "starseed.tasks.quick.v1": ["starseed:tasks"],
    "starseed.notes.quick.v1": ["starseed:notes"],

    // ══════════════════════════════════════════════════════════════════════
    // AURORA / ASTRAURA (Adenda 68 · A) — ESTE era el agujero: las claves
    // estaban en SYNCED_KEYS (viajaban) pero NO en este mapa, así que al
    // aplicarse en el otro dispositivo NADIE se enteraba: el valor caía en
    // localStorage y los paneles seguían pintando lo viejo hasta recargar.
    // Cada clave se enlaza con el evento REAL que ya escucha su store.
    // ══════════════════════════════════════════════════════════════════════

    // Personalidades — personalities.ts (PERSONALITY_CHANGED_EVENT + estilo de voz)
    "starseed.aurora.personalities.v1": ["starseed:aurora-personality", "starseed:aurora-voice-style"],
    "starseed.aurora.personality.active.v1": ["starseed:aurora-personality", "starseed:aurora-voice-style"],

    // Centro de Configuración — setup-config.ts (AURORA_SETUP_EVENT)
    "starseed.aurora.setup.v1": ["starseed:aurora-setup"],
    "starseed.aurora.senses.v1": ["starseed:aurora-setup"],
    "starseed.aurora.persona-profiles.v1": ["starseed:aurora-setup"],
    "starseed.astraura.deploy.v1": ["starseed:aurora-setup", "starseed:neurons"],
    "starseed.astraura.scope.v1": ["starseed:aurora-setup"],

    // Voz — tts-oss/voice-config.ts (AURORA_VOICE_CONFIG_EVENT + AURORA_VOICE_STYLE_EVENT)
    "starseed.aurora.voice.v1": ["starseed:aurora-voice-config", "starseed:aurora-voice-style"],
    "starseed.aurora.oss-tts": ["starseed:aurora-oss-tts", "starseed:aurora-voice-config"],
    "starseed.aurora.oss-tts.voice": ["starseed:aurora-oss-tts", "starseed:aurora-voice-config"],

    // Escucha / STT — stt-oss/opt-in.ts + wake-word.ts + wake acústico
    "starseed.aurora.oss-stt": ["starseed:aurora-oss-stt"],
    "starseed.aurora.oss-stt.model": ["starseed:aurora-oss-stt"],
    "starseed.aurora.oss-stt.lang": ["starseed:aurora-oss-stt"],
    "starseed.aurora.always-on": ["starseed:aurora-always-on"],
    "starseed.aurora.wake.acoustic": ["starseed:aurora-wake-acoustic"],

    // Orbe, avatar, intro, canales
    "starseed.aurora.fab.enabled.v1": ["starseed:aurora-orb-fab", "starseed:aurora-orb-visibility"],
    "starseed.protomolecula.orbe.enabled.v1": ["starseed:protomolecula-orb-fab"],
    "starseed.aurora.avatar.v1": ["starseed:aurora-avatar-config"],
    "starseed.aurora.intro.v1": ["starseed:aurora-setup"],
    "starseed.aurora.channels.v1": ["starseed:connectors"],

    // Astraura · inteligencia y contexto
    "starseed.astraura.intelligence.v1": ["starseed:astraura-intelligence", "starseed:astraura-route"],
    // Orden de preferencia de modelos IA (Adenda 129, model-preferences.ts): refresco en vivo entre dispositivos.
    "starseed.astraura.model-order.v1": ["starseed:model-prefs"],
    // Sistemas por neurona×personalidad (Adenda 149, neuron-persona-store.ts): refresco en vivo del panel.
    "starseed.astraura.neuron-persona.v1": ["starseed:astraura-neuron-persona"],
    "starseed.astraura.usercontext.v1": ["starseed:astraura-usercontext"],
    // Capas de conciencia por entidad (Ola 1003, use-capas-entidad.ts): refresco en vivo.
    "starseed.astraura.capas-entidad.v1": ["starseed:astraura-capas-entidad"],
    "starseed.astraura.installed-models.v1": ["starseed:astraura-installed-models"],
    "starseed.astraura.huggingbay-candidates.v1": ["starseed:astraura-huggingbay-candidates"],
    "starseed.astraura.webaccess.v1": ["starseed:astraura-suggestions"],

    // Capacidades/skills instaladas (espejo) — skills.ts
    "starseed.capabilities.v1": ["starseed:library"],

    // Modelos por función
    "starseed.ai.function-models.v1": ["starseed:astraura-intelligence"],
    "starseed.ai.nim-function-model.v1": ["starseed:astraura-intelligence"],

    // Hub de conectores (modo, NO credenciales)
    "starseed.connectors.mode.v1": ["starseed:connectors"],

    // Preferencias de usuario añadidas en la auditoría de persistencia (2026-09-29): las que ya
    // tienen evento propio lo usan; el resto se lee al abrir su pantalla.
    "starseed.astraura.chime.v1": ["starseed:astraura-chime"],
    "starseed.voz.modo.v1": ["starseed:voz-modo"],
    "starseed.inicio.pantalla.v1": ["starseed:inicio"],
    // Traducción por perfil (TRD1020D): el panel de cuenta se refresca al llegar de otro medio.
    "starseed.traduccion.v1": ["starseed:traduccion"],

    // Avisos vistos/hechos/pospuestos (avisos-cuenta.ts): refresco en vivo de las ventanas
    // de arranque (`useAviso`) cuando otro medio de la cuenta marca algo.
    "starseed.avisos.vistos.v1": ["starseed:avisos"],
    "starseed.servidores.lugares.v1": ["starseed:servidores-lugares"],
    "starseed.servidores.casos.v1": ["starseed:servidores-casos"],

    // Bots de IA (Ola 1025U · U3, bloqueo-bots.ts): al llegar la regla de otro medio, el feed se refiltra al instante.
    "starseed.agentes-red.bloqueo.v1": ["starseed:agentes-red-bloqueo"],
};

/** Prefijo → evento(s); se usa cuando la clave concreta no está en EVENT_BY_KEY. */
const EVENT_BY_PREFIX: Array<{ prefix: string; events: string[] }> = [
    // Config de integraciones (global y por cerebro) — registry.ts la escucha.
    { prefix: "starseed.integration.", events: ["starseed:integration-config-changed"] },
    { prefix: "starseed.brain.", events: ["starseed:sync:apply"] },
    // Perfil en la red de cada agente (Ola 1025U · U3, perfil-agente.ts).
    { prefix: "starseed.agentes-red.perfil.", events: ["starseed:agentes-red-perfil"] },
];

export function eventsForKey(key: string): string[] {
    const events = new Set<string>();
    const exact = EVENT_BY_KEY[key];
    if (exact) {
        for (const e of exact) events.add(e);
    } else {
        for (const { prefix, events: evts } of EVENT_BY_PREFIX) {
            if (key.startsWith(prefix)) {
                for (const e of evts) events.add(e);
                break;
            }
        }
    }
    // Config de integración por CEREBRO (`starseed.brain.<id>.integration.<x>`):
    // el prefijo genérico la captura antes, pero su panel escucha este evento.
    if (isIntegrationConfigKey(key)) events.add("starseed:integration-config-changed");
    // Red de seguridad: TODA clave de Aurora/Astraura despacha además el evento
    // genérico, aunque su store todavía no tenga uno propio (p. ej. visión).
    if (isAuroraKey(key)) events.add(AURORA_CONFIG_EVENT);
    return Array.from(events);
}

// ── Utilidades SSR-safe ──────────────────────────────────────────────────────
function isClient(): boolean {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

/** ¿Esta clave está sincronizada? (clave exacta de SYNCED_KEYS, o prefijo dinámico permitido y no excluido). */
export function isSyncedKey(key: string): boolean {
    // PRIMERO la lista negra: un secreto o un estado de dispositivo nunca sale,
    // aunque coincida con SYNCED_KEYS o con un prefijo dinámico.
    if (isNeverSyncedKey(key)) return false;
    if ((SYNCED_KEYS as readonly string[]).includes(key)) return true;
    for (const excluded of SYNCED_PREFIX_EXCLUDE) {
        if (key.startsWith(excluded)) return false;
    }
    for (const prefix of SYNCED_PREFIXES) {
        if (key.startsWith(prefix)) return true;
    }
    return false;
}

function readLocal(key: string): unknown {
    try {
        const raw = localStorage.getItem(key);
        if (raw == null) return undefined;
        try { return JSON.parse(raw); } catch { return raw; }
    } catch {
        return undefined;
    }
}

/**
 * Lee `user_settings.prefs` de la cuenta. SOLO para COMPARAR (marcas LWW) o
 * para aplicar cambios remotos — nunca para reescribir la columna entera:
 * las escrituras van siempre por `mergeUserPrefs()` (Adenda 69). Nunca lanza:
 * sin red devuelve `{}` y seguimos local-first.
 */
/**
 * Lee SOLO las marcas LWW (`prefs->__meta`) de la cuenta: es lo único que necesita la subida
 * para no pisar un cambio más nuevo. Antes se bajaba la columna `prefs` entera en cada subida.
 */
async function readCloudMeta(userId: string): Promise<MetaMap> {
    try {
        const supabase = createClient();
        // Esencial: esta lectura precede a guardar un cambio de la persona. En la cola de fondo lo retrasaba unos 10 s.
        const consulta = supabase.from("user_settings").select("meta:prefs->__meta").eq("user_id", userId);
        const marcada = typeof (consulta as { abortSignal?: unknown }).abortSignal === "function"
            ? consulta.abortSignal(senalEsencial(20_000))
            : consulta;
        const { data, error } = await marcada.maybeSingle();
        if (error) return {};
        return cloudMetaOf({ [CLOUD_META_FIELD]: (data as { meta?: unknown } | null)?.meta });
    } catch { /* sin red: local-first */ }
    return {};
}

/**
 * (2026-09-29) Antes devolvía `{}` tanto si la cuenta no tenía nada como si la lectura FALLABA
 * (guardián, 402, sin red): el OS no distinguía «no hay preferencias» de «no he podido leerlas»
 * y asumía «nunca visto», reabriendo ventanas ya vistas. Ahora `ok` lo dice.
 *
 * La lectura va marcada ESENCIAL para el guardián (`senalEsencial`): no cae por el presupuesto
 * diario ni por el freno local de la pestaña; sí respeta el corte 402 y el freno remoto.
 */
async function readCloudPrefs(userId: string): Promise<{ prefs: Record<string, unknown>; ok: boolean }> {
    try {
        const supabase = createClient();
        const consulta = supabase.from("user_settings").select("prefs").eq("user_id", userId);
        // `abortSignal` existe en el cliente real; un cliente de prueba o ajeno puede no traerlo.
        const marcada = typeof (consulta as { abortSignal?: unknown }).abortSignal === "function"
            ? consulta.abortSignal(senalEsencial())
            : consulta;
        const { data, error } = await marcada.maybeSingle();
        if (error) return { prefs: {}, ok: false };
        if (data?.prefs && typeof data.prefs === "object") {
            return { prefs: data.prefs as Record<string, unknown>, ok: true };
        }
        return { prefs: {}, ok: true }; // la cuenta existe pero aún no tiene preferencias
    } catch { /* sin red: local-first */ }
    return { prefs: {}, ok: false };
}

/* ═══════════════════════════════════════════════════════════════════════════
 * LWW (last-write-wins) POR CLAVE — Adenda 68 · A
 * ═══════════════════════════════════════════════════════════════════════════
 * Antes, el push escribía `prefs[key] = valorLocal` a ciegas y el camino
 * postgres_changes aplicaba la fila ENTERA: un dispositivo con datos viejos
 * podía pisar un cambio más nuevo hecho en otro. Ahora cada clave lleva su
 * marca de tiempo (epoch ms) y solo gana la MÁS NUEVA.
 *
 *   · local  → `starseed.sync.meta.v1` en localStorage (NUNCA se sincroniza).
 *   · nube   → `user_settings.prefs.__meta` (sub-objeto reservado).
 *
 * Compatibilidad: las filas antiguas no tienen `__meta`. Una clave remota SIN
 * marca se trata como "desconocida" (ts 0): se aplica solo si aquí no hay nada
 * que perder (ver `shouldApplyRemote`), y el primer push de este dispositivo ya
 * la deja estampada para siempre.
 */

type MetaMap = Record<string, number>;

function readLocalMeta(): MetaMap {
    if (!isClient()) return {};
    try {
        const raw = localStorage.getItem(LOCAL_META_KEY);
        if (!raw) return {};
        const parsed = JSON.parse(raw) as unknown;
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
        const out: MetaMap = {};
        for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
        }
        return out;
    } catch {
        return {};
    }
}

function writeLocalMeta(meta: MetaMap): void {
    if (!isClient()) return;
    try {
        localStorage.setItem(LOCAL_META_KEY, JSON.stringify(meta));
    } catch { /* cuota: degradamos a "sin marca" (comportamiento antiguo) */ }
}

/** Sella una clave como escrita AHORA en este dispositivo. */
function touchLocalMeta(key: string, at = Date.now()): void {
    const meta = readLocalMeta();
    meta[key] = at;
    writeLocalMeta(meta);
}

/**
 * Sella varias claves de golpe (una sola escritura).
 *
 * (2026-09-26, MEDIDO) Nunca RETROCEDE una marca: tras subir el cambio de T1, si mientras
 * volaba la petición el usuario ya había escrito otra vez (T2 > T1), sellar T1 encima
 * rebajaba la marca, y el eco de `postgres_changes` con T1 volvía a poner el valor viejo.
 * Alex: «en el escritorio… se reinicia constantemente aunque intente modificar algo».
 */
function touchLocalMetaMany(entries: MetaMap): void {
    if (Object.keys(entries).length === 0) return;
    const meta = readLocalMeta();
    for (const [k, v] of Object.entries(entries)) meta[k] = Math.max(meta[k] ?? 0, v);
    writeLocalMeta(meta);
}

/** Extrae el sub-objeto `__meta` de un `prefs` de la nube. */
function cloudMetaOf(prefs: Record<string, unknown> | null | undefined): MetaMap {
    const raw = prefs?.[CLOUD_META_FIELD];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: MetaMap = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    }
    return out;
}

/**
 * ¿Debe aplicarse el valor REMOTO de esta clave?
 *   · Remoto MÁS NUEVO que local  → sí (es el caso normal).
 *   · Remoto MÁS VIEJO que local  → NO (nunca pisamos un cambio más reciente).
 *   · Empate exacto               → NO (2026-09-26). Un empate es, en la práctica,
 *                                   el eco de lo que ESTE dispositivo acaba de subir;
 *                                   Postgres (jsonb) reordena las claves, la comparación
 *                                   de valores nunca daba «igual» y se reescribía y
 *                                   re-emitía cada vez: más trabajo y, con una edición
 *                                   en curso, el valor viejo encima del nuevo.
 *   · Sin marca remota (fila antigua) → solo si aquí tampoco hay marca local o
 *                                   no existe la clave: si este dispositivo YA
 *                                   la ha tocado con marca, la nuestra manda y
 *                                   la subiremos para estampar la nube.
 */
function shouldApplyRemote(key: string, remoteTs: number, localMeta: MetaMap): boolean {
    const localTs = localMeta[key] ?? 0;
    if (remoteTs > 0) return remoteTs > localTs;
    // Remoto sin marca (legado).
    if (localTs > 0) return false;               // aquí sí hay marca → lo nuestro es más fiable
    return localStorage.getItem(key) == null;    // no tenemos nada que perder
}

/** Recorre TODO localStorage y agrupa por clave sincronizada (fijas + prefijos). Nunca lanza. */
function collectAllSyncedLocal(): Record<string, unknown> {
    const bundle: Record<string, unknown> = {};
    if (!isClient()) return bundle;
    try {
        for (const key of SYNCED_KEYS) {
            const v = readLocal(key);
            if (v !== undefined) bundle[key] = v;
        }
        const len = localStorage.length;
        for (let i = 0; i < len; i++) {
            const key = localStorage.key(i);
            if (!key) continue;
            if ((SYNCED_KEYS as readonly string[]).includes(key)) continue; // ya cubierta arriba
            if (!isSyncedKey(key)) continue;
            const v = readLocal(key);
            if (v !== undefined) bundle[key] = v;
        }
    } catch { /* defensivo */ }
    return bundle;
}

/**
 * Id del usuario. Adenda 69 · C — CAMINO RÁPIDO Y FIABLE:
 *
 * Antes esto llamaba SOLO a `auth.getUser()`, que es una petición de RED a
 * /auth/v1/user. En el arranque de la página (o con la red floja) esa llamada
 * tarda o falla, y el motor concluía "no hay sesión" AUNQUE la sesión estuviera
 * perfectamente guardada en la cookie. De ahí el "a veces tarda en restaurarse"
 * y el "parece que se ha cerrado la sesión" al recargar.
 *
 * `getSession()` lee la sesión de la cookie/almacenamiento local: es INSTANTÁNEA
 * y no depende de la red. La usamos primero; `getUser()` queda como respaldo
 * (p. ej. sesión presente pero aún sin hidratar en memoria).
 */
async function getUserId(): Promise<string | null> {
    // (2026-09-29) `uidActual()` (G1): la misma idea de arriba, con caché compartida por todo el
    // OS e invalidada por `onAuthStateChange` — ni una petición a /auth/v1/user.
    try {
        return await uidActual();
    } catch {
        return null;
    }
}

function liderSeguro(): boolean {
    try {
        return esLider();
    } catch {
        return true;
    }
}

// ── Toggle persistido ────────────────────────────────────────────────────────
/** ¿El usuario tiene activada la sincronización en tiempo real? ON por defecto. */
export function isRealtimeSyncEnabled(): boolean {
    if (!isClient()) return true;
    try {
        const raw = localStorage.getItem(REALTIME_SYNC_TOGGLE_KEY);
        if (raw == null) return true; // ON por defecto
        return raw === "on" || raw === "true";
    } catch {
        return true;
    }
}

/** Activa/desactiva la sincronización en tiempo real (persistido; reinicia el motor si ya estaba corriendo). */
export function setRealtimeSyncEnabled(enabled: boolean): void {
    if (!isClient()) return;
    try {
        localStorage.setItem(REALTIME_SYNC_TOGGLE_KEY, enabled ? "on" : "off");
    } catch { /* noop */ }
    if (enabled) void startRealtimeSync();
    else stopRealtimeSync();
}

// ── Estado del motor (singleton de módulo; HMR-safe vía flag en window) ────
let status: RealtimeSyncStatus = {
    state: "idle",
    lastChangeAt: null,
    lastKey: null,
    lastFromDevice: null,
    deviceId: "server",
};
const statusListeners = new Set<StatusListener>();

/** Último instante (epoch ms) en que una clave de Aurora/Astraura viajó (subió o bajó). */
let lastAuroraSyncAt: number | null = null;

function setStatus(patch: Partial<RealtimeSyncStatus>): void {
    status = { ...status, ...patch };
    for (const cb of statusListeners) {
        try { cb(status); } catch { /* noop: un listener roto no debe tirar al resto */ }
    }
    try { window.dispatchEvent(new CustomEvent(SYNC_STATUS_EVENT, { detail: status })); } catch { /* noop */ }
}

/** Estado actual del motor (snapshot). */
export function getRealtimeSyncStatus(): RealtimeSyncStatus {
    return status;
}

/** Se suscribe a cambios de estado del motor. Devuelve función de limpieza. */
export function onRealtimeSyncStatus(cb: StatusListener): () => void {
    statusListeners.add(cb);
    try { cb(status); } catch { /* noop */ }
    return () => statusListeners.delete(cb);
}

/* ═══════════════════════════════════════════════════════════════════════════
 * ¿SABE ESTE MEDIO LO QUE LA CUENTA YA TENÍA?  (2026-09-29 · persistencia entre medios)
 * ═══════════════════════════════════════════════════════════════════════════
 * Cada medio (localhost, Vercel, PWA, Tauri) arranca con su localStorage vacío y baja la
 * cuenta en segundo plano. Las ventanas que se abren solas decidían a los 400–1.200 ms, ANTES
 * de que esa bajada terminara, y concluían «nunca visto» en cada medio nuevo. Además, si la
 * lectura fallaba (guardián, 402, sin red), `readCloudPrefs` devolvía `{}` en silencio y pasaba
 * lo mismo. Ahora hay un estado explícito y una espera acotada:
 *
 *   · `pendiente`     — hay sesión y el primer pull aún no terminó.
 *   · `sincronizado`  — el primer pull terminó bien: lo local YA incluye lo de la cuenta.
 *   · `sin-conexion`  — hay sesión pero la cuenta no se pudo leer (corte 402, freno remoto,
 *                       red caída). NO se sabe qué había visto: nadie debe asumir «nunca visto».
 *   · `sin-sesion`    — sin cuenta (o motor apagado): lo local es la verdad.
 *
 * `esperarPullInicial()` resuelve cuando el estado deja de ser `pendiente` (o de inmediato sin
 * sesión / con el corte o el freno remoto abiertos, o al agotarse el plazo). Es solo una espera:
 * no lanza peticiones, no sondea, no reintenta en bucle.
 */
export type EstadoCuentaPrefs = "pendiente" | "sin-sesion" | "sincronizado" | "sin-conexion";

export interface ResultadoPullInicial {
    estado: EstadoCuentaPrefs;
    /** true = lo local es la verdad (con la cuenta ya bajada, o sin cuenta): se puede decidir. */
    fiable: boolean;
}

/** Se despacha (en `window`) cuando cambia el estado de la cuenta: `detail = { estado }`. */
export const SYNC_CUENTA_EVENT = "starseed:sync:cuenta";

let estadoCuenta: EstadoCuentaPrefs = "pendiente";
const esperasPullInicial = new Set<() => void>();

function esFiable(e: EstadoCuentaPrefs): boolean {
    return e === "sincronizado" || e === "sin-sesion";
}

function fijarEstadoCuenta(nuevo: EstadoCuentaPrefs): void {
    const cambio = nuevo !== estadoCuenta;
    estadoCuenta = nuevo;
    if (nuevo !== "pendiente" && esperasPullInicial.size > 0) {
        const pendientes = Array.from(esperasPullInicial);
        esperasPullInicial.clear();
        for (const alTerminar of pendientes) {
            try { alTerminar(); } catch { /* una espera rota no debe tirar a las demás */ }
        }
    }
    if (cambio && isClient()) {
        try { window.dispatchEvent(new CustomEvent(SYNC_CUENTA_EVENT, { detail: { estado: nuevo } })); } catch { /* noop */ }
    }
}

/** Estado actual de lo que este medio sabe de la cuenta (snapshot; no lanza). */
export function getEstadoCuentaPrefs(): EstadoCuentaPrefs {
    return estadoCuenta;
}

/** ¿El cortacircuitos 402 o el freno remoto impiden hablar con la cuenta ahora mismo? */
function nubeBloqueada(): boolean {
    try { if (leerAvisoConsumo().corte) return true; } catch { /* sin guardián */ }
    try { if (frenoActivo()) return true; } catch { /* sin freno */ }
    return false;
}

/**
 * Espera a que termine el PRIMER pull de la cuenta (ver el bloque de arriba) y dice si ya se
 * puede decidir con lo que hay en este medio. Nunca lanza.
 */
export async function esperarPullInicial(timeoutMs = 4000): Promise<ResultadoPullInicial> {
    const listo = (estado: EstadoCuentaPrefs): ResultadoPullInicial => ({ estado, fiable: esFiable(estado) });
    if (!isClient()) return listo("pendiente");
    if (estadoCuenta !== "pendiente") return listo(estadoCuenta);
    try {
        // Motor apagado por el usuario: no hay pull que esperar; lo local manda.
        if (!isRealtimeSyncEnabled()) return listo("sin-sesion");
        const userId = await getUserId(); // sin red: sesión guardada
        if (!userId) return listo("sin-sesion");
        if (estadoCuenta !== "pendiente") return listo(estadoCuenta); // cambió mientras miraba la sesión
        if (nubeBloqueada()) return listo("sin-conexion"); // el pull no saldrá a la red: no esperar en balde
    } catch {
        return listo("pendiente");
    }
    return new Promise<ResultadoPullInicial>((resolve) => {
        let temporizador: ReturnType<typeof setTimeout> | null = null;
        const alTerminar = () => {
            if (temporizador) clearTimeout(temporizador);
            resolve(listo(estadoCuenta));
        };
        esperasPullInicial.add(alTerminar);
        temporizador = setTimeout(() => {
            esperasPullInicial.delete(alTerminar);
            resolve(listo(estadoCuenta));
        }, Math.max(0, timeoutMs));
    });
}

/**
 * Llama a `cb` UNA vez cuando ya se pueda decidir con fiabilidad: ahora mismo si el pull ya
 * terminó (o no hay cuenta), o cuando termine si aún no. Si la cuenta no se pudo leer, `cb` no
 * se llama hasta que una lectura posterior tenga éxito (evento `SYNC_CUENTA_EVENT`). Devuelve
 * el cancelador. Sin sondeo: solo espera el pull que ya ocurre y los eventos del estado.
 */
export function cuandoCuentaFiable(cb: () => void, timeoutMs = 4000): () => void {
    let vivo = true;
    let quitarEvento: (() => void) | null = null;
    const llamar = () => {
        if (!vivo) return;
        vivo = false;
        quitarEvento?.();
        quitarEvento = null;
        try { cb(); } catch { /* el llamador se protege solo */ }
    };
    void esperarPullInicial(timeoutMs).then((r) => {
        if (!vivo) return;
        if (r.fiable) { llamar(); return; }
        if (!isClient()) return;
        const alCambiar = () => { if (esFiable(estadoCuenta)) llamar(); };
        window.addEventListener(SYNC_CUENTA_EVENT, alCambiar);
        quitarEvento = () => window.removeEventListener(SYNC_CUENTA_EVENT, alCambiar);
    });
    return () => {
        vivo = false;
        quitarEvento?.();
        quitarEvento = null;
    };
}

/**
 * Sin conexión con la cuenta: UNA relectura cuando algo cambie de verdad (el corte 402 se cierra,
 * el navegador vuelve a tener red). Se dispara por evento —no hay temporizador ni sondeo— y con
 * una separación mínima entre intentos; si vuelve a fallar se rearma sola, sin bucle.
 */
const REPULL_SEPARACION_MS = 30_000;
let soltarRepull: (() => void) | null = null;
let ultimoIntentoRepull = 0;

function armarRepullSinConexion(): void {
    if (soltarRepull || !isClient()) return;
    const desarmar = () => {
        try { quitarGuardian?.(); } catch { /* noop */ }
        try { window.removeEventListener("online", alEvento); } catch { /* noop */ }
        soltarRepull = null;
    };
    const alEvento = () => {
        if (estadoCuenta !== "sin-conexion" || !currentUserId) { desarmar(); return; }
        if (nubeBloqueada()) return; // sigue el corte o el freno remoto: seguir esperando el evento
        if (Date.now() - ultimoIntentoRepull < REPULL_SEPARACION_MS) return;
        ultimoIntentoRepull = Date.now();
        desarmar();
        void pullAndApplyNow(); // si falla, pullAndApplyNow vuelve a armar esto
    };
    let quitarGuardian: (() => void) | null = null;
    try { quitarGuardian = suscribirConsumo(alEvento); } catch { quitarGuardian = null; }
    window.addEventListener("online", alEvento);
    soltarRepull = desarmar;
}

function desarmarRepullSinConexion(): void {
    soltarRepull?.();
    soltarRepull = null;
}

/** Solo pruebas: vuelve al estado de arranque. */
export function _reiniciarEstadoCuentaParaPruebas(): void {
    estadoCuenta = "pendiente";
    esperasPullInicial.clear();
    desarmarRepullSinConexion();
    ultimoIntentoRepull = 0;
}

// ── Núcleo: push (merge no destructivo sobre user_settings.prefs) ──────────
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let pendingKeys = new Set<string>();
/** Claves aplicadas remotamente hace poco: se ignoran si el parche de setItem
 *  las detecta de nuevo (evita re-push inmediato del valor que acabamos de
 *  recibir, sin necesitar bloquear el parche entero). */
const recentlyAppliedRemote = new Map<string, number>();

function markAppliedRemote(key: string): void {
    recentlyAppliedRemote.set(key, Date.now());
}

function wasJustAppliedRemote(key: string): boolean {
    const t = recentlyAppliedRemote.get(key);
    if (t == null) return false;
    const fresh = Date.now() - t < SELF_ECHO_WINDOW_MS;
    if (!fresh) recentlyAppliedRemote.delete(key);
    return fresh;
}

async function pushChanges(userId: string, keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    let sinSubir: string[] = keys.filter(isSyncedKey); // si algo lanza, no se pierde ninguna
    try {
        // Almacenes fusionables (avisos vistos): la subida REEMPLAZA la clave entera en la cuenta,
        // así que antes hay que haber fusionado con lo que la cuenta ya tenía. Si el primer pull no
        // terminó bien, no se sube ahora (se reconcilia cuando la cuenta vuelva a leerse): subir un
        // subconjunto borraría lo que otro medio marcó.
        let fusionablesSeguras = true;
        if (keys.some(esClaveFusionable)) fusionablesSeguras = (await esperarPullInicial(3000)).fiable;
        // Lee SOLO las marcas LWW para comparar (no la columna: ni para reescribirla —eso es
        // justo lo que causaba el borrado, Adenda 69— ni para bajarla entera en cada subida).
        const cloudMeta = await readCloudMeta(userId);
        const localMeta = readLocalMeta();
        const changes: Record<string, unknown> = {};
        const changeMeta: MetaMap = {};
        const now = Date.now();
        let touchedAurora = false;

        sinSubir = [];
        for (const key of keys) {
            if (!isSyncedKey(key)) continue; // secretos y estado de dispositivo: fuera (defensa en profundidad)
            // Gating (SOP §10 + Adenda 68): `shouldSyncKey` decide por sí solo —
            // devuelve true para las claves de ámbito cuenta, aplica la config de
            // sync por perfiles a las de ámbito perfil (p. ej. starseed.desktops.v1)
            // y respeta el override por dispositivo de la sección 'aurora'.
            if (!shouldSyncKey(key, activeProfileId())) continue;
            const fusionable = esClaveFusionable(key);
            if (fusionable && !fusionablesSeguras) { sinSubir.push(key); continue; }
            const v = readLocal(key);
            if (v === undefined) continue;

            // La marca de la escritura local (si el parche de setItem la selló) o
            // ahora mismo (push forzado desde el botón "Sincronizar").
            const ts = localMeta[key] ?? now;
            // LWW también en la SUBIDA: si la nube ya tiene algo MÁS NUEVO que lo
            // nuestro, no lo pisamos (lo aplicaremos nosotros al recibirlo). Con la MISMA marca,
            // la nube ya tiene ESTA escritura (la subió la pestaña donde ocurrió): no se repite.
            // Las claves fusionables no se saltan por la marca: lo local ya incluye lo de la cuenta
            // (se fusionó al bajar) y `mergeUserPrefs` omite la subida si la cuenta ya lo tiene.
            if (!fusionable && (cloudMeta[key] ?? 0) >= ts) continue;

            const safe = sanitizeForCloud(key, v); // ← el secreto (apiKey…) NO sube
            changes[key] = safe;
            changeMeta[key] = ts;
            if (isAuroraKey(key)) touchedAurora = true;
        }
        if (sinSubir.length > 0) programarReintento(sinSubir);
        if (Object.keys(changes).length === 0) return;

        // ── ESCRITURA NO DESTRUCTIVA (Adenda 69 · A) ────────────────────────
        // Antes se subía la columna `prefs` ENTERA (leída arriba). Como otros
        // ~11 módulos hacen lo mismo a la vez al arrancar la página, el último
        // en escribir borraba lo de todos los demás: las claves de Aurora subían
        // bien y se ANIQUILABAN segundos después (medido en producción: la fila
        // pasó de 16 claves a 4). Ahora se manda SOLO el parche y Postgres lo
        // funde de forma atómica sobre la fila bloqueada.
        const res = await mergeUserPrefs(
            { ...changes, [CLOUD_META_FIELD]: changeMeta },
            { userId },
        );
        if (!res.ok) {
            if (!res.missingTable) programarReintento(Object.keys(changes));
            return;
        }
        for (const key of Object.keys(changes)) porReintentar.delete(key);
        if (res.sinCambios) return; // la cuenta ya tenía esos valores: nada que avisar

        // Sella localmente lo que acabamos de subir (para futuras comparaciones).
        touchLocalMetaMany(changeMeta);
        setStatus({ state: "connected", lastChangeAt: Date.now(), lastKey: keys[keys.length - 1], lastFromDevice: deviceId() });
        if (touchedAurora) lastAuroraSyncAt = Date.now();

        // Broadcast inmediato para latencia mínima (no esperar el eco de postgres_changes).
        // Es el canal de CUENTA `acct:<uid>` — el mismo que multiplexa live-signal.ts.
        try {
            const nuevos = cambiosNuevosParaBroadcast(changes, ultimosBroadcast);
            if (Object.keys(nuevos).length > 0) {
                for (const [k, v] of Object.entries(nuevos)) {
                    try { ultimosBroadcast.set(k, JSON.stringify(v) ?? "undefined"); } catch { ultimosBroadcast.delete(k); }
                }
                const meta: Record<string, number> = {};
                for (const k of Object.keys(nuevos)) if (changeMeta[k] != null) meta[k] = changeMeta[k];
                programarBroadcastCambios(userId, { deviceId: deviceId(), changes: nuevos, at: Date.now(), meta });
            }
        } catch { /* best-effort */ }

        // Señal en vivo estándar (live-signal) para quien prefiera suscribirse con
        // `onChange(AURORA_CONFIG_TOPIC)` en vez de escuchar eventos del DOM.
        // Import dinámico a propósito: live-signal importa de aquí (evita el ciclo).
        if (touchedAurora) {
            try {
                const live = await import("@/lib/sync/live-signal");
                await live.emitChange(live.AURORA_CONFIG_TOPIC, {
                    id: deviceId(),
                    updatedAt: String(now),
                    data: { keys: Object.keys(changes).filter(isAuroraKey) },
                });
            } catch { /* best-effort: el broadcast de arriba ya ha entregado el cambio */ }
        }
    } catch {
        programarReintento(sinSubir); // best-effort: nunca romper la app por la nube
    }
}

/**
 * (2026-12-22 · ACT1222B) Un cambio que no pudo subir se queda esperando y se reintenta. Antes se descartaba: si la
 * primera lectura de la cuenta agotaba su plazo (Mac cargada, red lenta), lo que la persona marcaba después —aceptar o
 * RETIRAR los términos del internet gratuito— no llegaba a sus otros aparatos hasta recargar la página.
 * Solo hay temporizador mientras quede algo sin subir, cada vez más espaciado y con un tope de intentos.
 */
const REINTENTOS_MS = [5_000, 15_000, 60_000, 300_000, 300_000, 300_000] as const;
const porReintentar = new Set<string>();
let reintentoTimer: ReturnType<typeof setTimeout> | null = null;
let reintentos = 0;

function programarReintento(keys: string[]): void {
    for (const key of keys) porReintentar.add(key);
    if (reintentoTimer || porReintentar.size === 0 || reintentos >= REINTENTOS_MS.length) return;
    reintentoTimer = setTimeout(() => {
        void (async () => {
            try {
                const userId = await getUserId();
                // Primero saber qué tiene la cuenta (esa lectura ya sube lo local más nuevo); luego, lo que siga pendiente.
                if (userId && !nubeBloqueada() && !esFiable(estadoCuenta)) await pullAndApplyNow();
                if (userId && !nubeBloqueada() && esFiable(estadoCuenta)) await pushChanges(userId, Array.from(porReintentar));
            } catch { /* queda pendiente para el siguiente intento */ }
            reintentoTimer = null;
            reintentos++;
            if (porReintentar.size === 0) reintentos = 0;
            else programarReintento([]);
        })();
    }, REINTENTOS_MS[reintentos]);
}

/** Lo pendiente es de UNA cuenta: al salir o cambiar de cuenta no se sube a la siguiente. */
function olvidarReintentos(): void {
    if (reintentoTimer) clearTimeout(reintentoTimer);
    reintentoTimer = null;
    reintentos = 0;
    porReintentar.clear();
}

function scheduleLocalPush(key: string, desdeOtraPestana = false): void {
    if (wasJustAppliedRemote(key)) return; // eco del propio cambio remoto recién aplicado
    // La marca la sella la pestaña donde OCURRIÓ la escritura (la meta local es compartida):
    // re-sellarla aquí la haría «más nueva» y forzaría una segunda subida idéntica.
    if (!desdeOtraPestana) touchLocalMeta(key); // sella el instante REAL de la escritura (no el del push)
    pendingKeys.add(key);
    if (!reintentoTimer) reintentos = 0; // un cambio nuevo vuelve a dar todos los intentos
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
        const keys = Array.from(pendingKeys);
        pendingKeys = new Set();
        void (async () => {
            const userId = await getUserId();
            if (!userId) return;
            await pushChanges(userId, keys);
        })();
    }, desdeOtraPestana ? PUSH_DESDE_OTRA_PESTANA_MS : PUSH_DEBOUNCE_MS);
}

// ── Aplicar cambios remotos a localStorage + eventos de UI en vivo ─────────
function serializeForStorage(value: unknown): string {
    return typeof value === "string" ? value : JSON.stringify(value);
}

/**
 * Aplica los cambios que llegan de la cuenta (otro dispositivo o el arranque).
 * `remoteMeta` trae las marcas LWW: una clave remota MÁS VIEJA que la local
 * NUNCA se aplica (ese era el riesgo real de pisar trabajo reciente).
 */
function applyRemoteChanges(
    changes: Record<string, unknown>,
    fromDevice: string | null,
    remoteMeta: MetaMap = {},
): void {
    if (!isClient()) return;
    const localMeta = readLocalMeta();
    const appliedKeys: string[] = [];
    /** Claves que ESTE dispositivo reparó al aplicarlas (hoy: el dock). Ver abajo. */
    const repairedKeys: string[] = [];
    const metaToStamp: MetaMap = {};
    let touchedAurora = false;

    for (const [key, value] of Object.entries(changes)) {
        if (key === CLOUD_META_FIELD) continue;      // el sub-objeto de marcas no es una preferencia
        if (!isSyncedKey(key)) continue;             // defensa en profundidad: nunca aplicar claves no permitidas
        // Gating (SOP §10 + Adenda 68): no aplicar un cambio remoto que la config
        // de sync por perfiles (o el override de la sección 'aurora' para este
        // tipo de dispositivo) excluya en ESTE dispositivo.
        if (!shouldSyncKey(key, activeProfileId())) continue;

        const remoteTs = remoteMeta[key] ?? 0;
        // ── LWW: no pisar nunca un cambio local más nuevo ──
        // (Las claves fusionables —avisos vistos— no dependen de la marca: la fusión por id es
        //  conmutativa, así que se aplican siempre y lo local que aporten se vuelve a subir.)
        const fusionable = esClaveFusionable(key);
        if (!fusionable && !shouldApplyRemote(key, remoteTs, localMeta)) continue;

        try {
            // La clave API vive solo en este dispositivo: al aplicar la config
            // remota (que viaja SIN secreto) la reinyectamos para no borrarla.
            let merged = mergeLocalSecrets(key, value, localStorage.getItem(key));

            // Almacén fusionable: se mezcla con lo local. Si lo local aportaba algo que la cuenta
            // no tiene, se marca como «reparado» (más abajo) para que se vuelva a subir.
            let repaired = false;
            if (fusionable) {
                const f = fusionarConLocal(key, merged, localStorage.getItem(key));
                merged = f.valor;
                if (f.difiereDeRemoto) repaired = true;
            }

            /* ── DOCK: normalizar ANTES de escribir (Adenda 149 · tanda 3) ────
             * CAUSA RAÍZ del fallo que se arrastraba desde hace tres intentos:
             * aquí se escribía el payload remoto TAL CUAL. Una cuenta antigua
             * cuyo `starseed.dock.items.v2` no tuviera 'senales' (o
             * los tuviera en `enabled:false`) machacaba con ese estado viejo el
             * resultado que las migraciones locales acababan de calcular, y las
             * banderas one-shot por navegador ya estaban gastadas, así que nada
             * volvía a repararlo. Ahora el payload entrante pasa por la MISMA
             * función pura que la carga local (`normalizeDockState`) y lo que se
             * guarda ya lleva los botones garantizados + `defaultsVersion`. */
            if (key === DOCK_STORAGE_KEY) {
                const norm = normalizeDockSyncValue(merged);
                if (norm.changed) { merged = norm.value; repaired = true; }
            }

            /* ── DIRECTIVAS (MTN1027C · Meta^n): sanear ANTES de escribir ──────
             * El registro de directivas (`starseed.capas.directivas.v1`) se aplica
             * aquí TAL CUAL llega. igual que con el dock, un valor torcido de la
             * cuenta (claves ajenas, directivas con versión infinita o estados
             * desconocidos) quedaría persistido con esa basura. Pasa por la MISMA
             * normalización pura que usa el almacén (`normalizarRegistroDirectivas`)
             * y lo que se caiga del saneado se marca como reparado para volver a
             * subir lo ya limpio. */
            if (key === CLAVE_DIRECTIVAS) {
                const crudo: unknown =
                    typeof merged === "string" ? JSON.parse(merged) : merged;
                const saneado = normalizarRegistroDirectivas(crudo);
                if (JSON.stringify(crudo) !== JSON.stringify(saneado)) {
                    merged = saneado;
                    repaired = true;
                }
            }

            /* ── CÁPSULAS MEMVID (MVD1027H0 · H0): sanear ANTES de escribir ─────
             * El registro de cápsulas (`starseed.memorias.capsulas.v1`) se aplica
             * aquí TAL CUAL llega. Un valor torcido de la cuenta (versión ajena,
             * sujetos no booleanos, estructura rota) quedaría persistido con esa
             * basura. Pasa por la MISMA normalización pura que usa el almacén
             * (`normalizarSujetosCapsulas`) y lo que se caiga del saneado se marca
             * como reparado para volver a subir lo ya limpio. */
            if (key === CAPSULAS_KEY) {
                const crudo: unknown =
                    typeof merged === "string" ? JSON.parse(merged) : merged;
                const saneado = normalizarSujetosCapsulas(crudo);
                if (JSON.stringify(crudo) !== JSON.stringify(saneado)) {
                    merged = saneado;
                    repaired = true;
                }
            }

            const serialized = serializeForStorage(merged);
            if (localStorage.getItem(key) === serialized) {
                // Sin cambio real, pero sí adoptamos la marca remota (converge).
                if (remoteTs > 0) metaToStamp[key] = Math.max(remoteTs, localMeta[key] ?? 0);
                // Salvo si HUBO reparación: aquí ya teníamos el valor corregido
                // (lo reparamos en una carga anterior cuyo push no llegó a subir),
                // pero la cuenta sigue con el payload viejo. Hay que reenviarlo o
                // este dispositivo estaría bien y los demás no.
                if (repaired) repairedKeys.push(key);
                continue;
            }
            markAppliedRemote(key);
            localStorage.setItem(key, serialized);
            // Si REPARAMOS el valor, lo que queda aquí ya no es el remoto: la
            // marca LWW debe ser NUESTRA y más nueva, o el siguiente pull con la
            // marca antigua volvería a pisar la reparación (bucle del intento 2).
            metaToStamp[key] = repaired ? Date.now() : (remoteTs > 0 ? remoteTs : Date.now());
            appliedKeys.push(key);
            if (repaired) repairedKeys.push(key);
            if (isAuroraKey(key)) touchedAurora = true;
        } catch { /* clave individual ignorada */ }
    }

    touchLocalMetaMany(metaToStamp);

    /* Empuja a la cuenta lo que hemos reparado. `markAppliedRemote` acaba de
     * marcar la clave como "recién aplicada desde remoto", lo que silencia el
     * push automático del parche de setItem (anti-eco). Eso es correcto para un
     * valor aplicado tal cual, pero NO para uno que hemos corregido: sin este
     * desbloqueo explícito la reparación se quedaría en este dispositivo y las
     * demás neuronas/cuentas seguirían sin los botones. */
    for (const key of repairedKeys) {
        recentlyAppliedRemote.delete(key);
        scheduleLocalPush(key);
    }

    if (appliedKeys.length === 0) return;

    setStatus({ lastChangeAt: Date.now(), lastKey: appliedKeys[appliedKeys.length - 1], lastFromDevice: fromDevice });
    if (touchedAurora) lastAuroraSyncAt = Date.now();

    // Evento genérico (cualquier UI puede escucharlo sin conocer el store concreto).
    try { window.dispatchEvent(new CustomEvent(SYNC_APPLY_EVENT, { detail: { keys: appliedKeys, fromDevice } })); } catch { /* noop */ }

    // Eventos concretos que cada store YA escucha (storage no se dispara en el propio documento).
    const dispatched = new Set<string>();
    for (const key of appliedKeys) {
        for (const evt of eventsForKey(key)) {
            if (evt === SYNC_APPLY_EVENT || dispatched.has(evt)) continue;
            dispatched.add(evt);
            try {
                // El evento genérico de Aurora lleva detalle (qué claves cambiaron).
                if (evt === AURORA_CONFIG_EVENT) {
                    window.dispatchEvent(
                        new CustomEvent(AURORA_CONFIG_EVENT, {
                            detail: { keys: appliedKeys.filter(isAuroraKey), fromDevice },
                        }),
                    );
                } else {
                    window.dispatchEvent(new Event(evt));
                }
            } catch { /* noop */ }
        }
    }
}

// ── Canal broadcast `acct:<uid>` ─────────────────────────────────────────────
let broadcastChannel: RealtimeChannel | null = null;
// PSP0102E · el servidor puede cerrar estos canales; sin esto quedaban mudos hasta recargar la página.
const vueltaBroadcast = crearVueltaCanal();
const vueltaPostgres = crearVueltaCanal();

/** Una línea en el registro de enlaces por cada cierre del canal de la cuenta (sin ids). */
function anotarCanalCuenta(texto: string): void {
    void import("@/lib/llamadas/voz-datos/diagnostico").then((d) => d.anotarLlamada("web-version", null, `canal-cuenta ${texto}`)).catch(() => undefined);
}
let broadcastUserId: string | null = null;
const ultimosBroadcast = new Map<string, string>();
let colaBroadcast: Array<{ event: string; payload: unknown; t: number }> = [];
/** Lo que espera a que el canal se una: pocos mensajes y recientes (un aviso viejo ya no lo espera nadie). */
const COLA_BROADCAST_MAX = 20;
const COLA_BROADCAST_VALE_MS = 15_000;
let cambiosPendientes: BroadcastPayload | null = null;
let temporizadorBroadcast: ReturnType<typeof setTimeout> | null = null;

/** Envía por el websocket ya unido; si aún no lo está, espera en la cola a que se una (sin él, realtime-js iría por REST). */
async function emitirPorSocket(channel: RealtimeChannel, event: string, payload: unknown): Promise<void> {
    if (channel.state === "joining" || channel.state === "errored" || channel.state === "closed") {
        colaBroadcast = [...colaBroadcast, { event, payload, t: Date.now() }].slice(-COLA_BROADCAST_MAX);
        return;
    }
    void channel.send({ type: "broadcast", event, payload }).catch(() => { /* best-effort */ });
  }

async function vaciarColaBroadcast(channel: RealtimeChannel): Promise<void> {
    const pendientes = colaBroadcast;
    colaBroadcast = [];
    for (const e of pendientes) {
        if (Date.now() - e.t > COLA_BROADCAST_VALE_MS) continue;
        await emitirPorSocket(channel, e.event, e.payload);
    }
  }

/** Agrupa los parches de ajustes de {@link BROADCAST_AGRUPA_MS}: un solo mensaje por ventana. */
function programarBroadcastCambios(userId: string, payload: BroadcastPayload): void {
    cambiosPendientes = fusionarPayloadsBroadcast(cambiosPendientes, payload);
    if (temporizadorBroadcast) return;
    temporizadorBroadcast = setTimeout(async () => {
        temporizadorBroadcast = null;
        const p = cambiosPendientes;
        cambiosPendientes = null;
        if (!p) return;
        const channel = getOrCreateBroadcastChannel(userId);
        if (channel) {
            await emitirPorSocket(channel, "changes", p);
        }
    }, BROADCAST_AGRUPA_MS);
  }

function getOrCreateBroadcastChannel(userId: string): RealtimeChannel | null {
    if (broadcastChannel && broadcastUserId === userId) return broadcastChannel;
    try {
        const supabase = createClient();
        if (broadcastChannel) { try { supabase.removeChannel(broadcastChannel); } catch { /* noop */ } }
        broadcastChannel = supabase.channel(`acct:${userId}`, { config: { broadcast: { self: false } } });
        broadcastUserId = userId;
        broadcastChannel.on<BroadcastPayload>("broadcast", { event: "changes" }, (msg) => {
            const payload = msg?.payload as BroadcastPayload | undefined;
            if (!payload || payload.deviceId === deviceId()) return; // anti-eco
            recordarPrefsServidor(payload.changes ?? {}); // la cuenta ya tiene estos valores
            applyRemoteChanges(payload.changes ?? {}, payload.deviceId, payload.meta ?? {});
        });
        // Re-cablea los eventos CUSTOM ya registrados vía onAccountBroadcast
        // (p. ej. 'live' de live-signal, o las peticiones de archivo a neuronas):
        // tras un teardown/cambio de sesión el canal es NUEVO y perdería sus
        // bindings, dejando a esos listeners sordos para siempre.
        for (const event of accountBroadcastListeners.keys()) {
            ensureAccountEventWiring(broadcastChannel, event);
        }
        const canal = broadcastChannel;
        canal.subscribe((estado) => {
            if (broadcastChannel !== canal) return; // lo quitamos nosotros
            if (estado === "SUBSCRIBED") {
                vueltaBroadcast.unido();
                void vaciarColaBroadcast(canal);
            } else if (estado === "CLOSED") {
                // Soltarlo ya: el siguiente envío crea uno nuevo en vez de hablar por uno que no oye.
                broadcastChannel = null;
                const ms = vueltaBroadcast.cerrado(() => {
                    // PSP0102G · con el token caducado el servidor cerraría también el nuevo.
                    void ponerTokenVigente(supabase).then(() => { if (broadcastUserId === userId) getOrCreateBroadcastChannel(userId); });
                });
                anotarCanalCuenta(`difusion cerrado vuelve-en=${ms} token=${estadoDelToken(supabase)}`);
            }
        });
        return canal;
    } catch {
        return null;
    }
}

// ── Eventos CUSTOM sobre el MISMO canal `acct:<uid>` (multiplexado) ─────────
// Cualquier feature de la cuenta (p. ej. "solicitar archivo a esta neurona",
// ver src/lib/files/os-files.ts) puede emitir/escuchar su propio evento de
// broadcast reutilizando el canal ya gestionado aquí (creación/teardown/
// reconexión), en vez de abrir un segundo canal Supabase Realtime duplicado
// para el mismo topic `acct:<uid>`.
const accountBroadcastListeners = new Map<string, Set<(payload: unknown) => void>>();

function ensureAccountEventWiring(channel: RealtimeChannel, event: string): void {
    // Cada `event` custom se registra una sola vez por canal (Supabase permite
    // múltiples `.on()` con distinto `event` sobre la misma instancia).
    const key = `__wired_${event}`;
    if ((channel as unknown as Record<string, boolean>)[key]) return;
    channel.on("broadcast", { event }, (msg: { payload?: unknown }) => {
        const listeners = accountBroadcastListeners.get(event);
        if (!listeners || listeners.size === 0) return;
        for (const cb of listeners) {
            try { cb(msg?.payload); } catch { /* un listener roto no debe tirar al resto */ }
        }
    });
    (channel as unknown as Record<string, boolean>)[key] = true;
}

/**
 * Se suscribe a un evento CUSTOM de broadcast en el canal de cuenta
 * `acct:<uid>` (multiplexado sobre el mismo canal que usa el motor de sync).
 * Devuelve función de limpieza. Nunca lanza; sin sesión, no-op silencioso
 * hasta que haya usuario (reintenta en segundo plano).
 */
export function onAccountBroadcast(event: string, handler: (payload: unknown) => void): () => void {
    let cancelled = false;
    const listeners = accountBroadcastListeners.get(event) ?? new Set();
    listeners.add(handler);
    accountBroadcastListeners.set(event, listeners);

    (async () => {
        const userId = await getUserId();
        if (!userId || cancelled) return;
        const channel = getOrCreateBroadcastChannel(userId);
        if (channel) ensureAccountEventWiring(channel, event);
    })();

    return () => {
        cancelled = true;
        accountBroadcastListeners.get(event)?.delete(handler);
    };
}

/**
 * Emite un evento CUSTOM de broadcast en el canal de cuenta `acct:<uid>` del
 * usuario actual. Nunca lanza; sin sesión o sin canal disponible, no hace
 * nada (best-effort, como el resto del motor).
 */
export async function sendAccountBroadcast(event: string, payload: unknown): Promise<void> {
    try {
        const userId = await getUserId();
        if (!userId) return;
        const channel = getOrCreateBroadcastChannel(userId);
        if (channel) {
            ensureAccountEventWiring(channel, event);
            await emitirPorSocket(channel, event, payload);
        }
    } catch {
        /* best-effort */
    }
  }

// ── Suscripción postgres_changes sobre la propia fila de user_settings ──────
let postgresChannel: RealtimeChannel | null = null;

function subscribePostgresChanges(userId: string): void {
    try {
        const supabase = createClient();
        const canal = supabase
            .channel(`us:${userId}`)
            .on(
                "postgres_changes",
                // "*" (no solo UPDATE): la primera escritura de un usuario nuevo
                // es un INSERT (upsert sin fila previa) — también debe propagarse.
                { event: "*", schema: "public", table: "user_settings", filter: `user_id=eq.${userId}` },
                (payload: { new?: Record<string, unknown> }) => {
                    const row = payload.new;
                    if (!row) return;
                    const prefs = row.prefs;
                    if (!prefs || typeof prefs !== "object") return;
                    // postgres_changes no nos dice el deviceId del escritor: aplicamos igualmente
                    // (idempotente — applyRemoteChanges no reescribe si el valor ya coincide, y si
                    // lo originó este dispositivo el valor local YA es igual, así que es un no-op).
                    // Las marcas LWW de `__meta` evitan que esta fila entera pise cambios más nuevos.
                    const prefsObj = prefs as Record<string, unknown>;
                    recordarPrefsServidor(prefsObj); // la fila ES el estado de la cuenta
                    const remoteMeta = cloudMetaOf(prefsObj);
                    const changes: Record<string, unknown> = {};
                    for (const [key, value] of Object.entries(prefsObj)) {
                        if (isSyncedKey(key)) changes[key] = value;
                    }
                    applyRemoteChanges(changes, null, remoteMeta);
                },
            );
        postgresChannel = canal;
        canal.subscribe((subState: string) => {
            if (postgresChannel !== canal) return; // lo quitamos nosotros
            if (subState === "SUBSCRIBED") {
                vueltaPostgres.unido();
                setStatus({ state: "connected" });
            } else if (subState === "CHANNEL_ERROR" || subState === "TIMED_OUT") setStatus({ state: "error" });
            else if (subState === "CLOSED") {
                postgresChannel = null;
                setStatus({ state: "connecting" });
                const ms = vueltaPostgres.cerrado(() => {
                    void ponerTokenVigente(supabase).then(() => { if (currentUserId === userId && !postgresChannel) subscribePostgresChanges(userId); });
                });
                anotarCanalCuenta(`ajustes cerrado vuelve-en=${ms} token=${estadoDelToken(supabase)}`);
            }
        });
    } catch {
        setStatus({ state: "error" });
    }
}

// ── Parche seguro e idempotente de localStorage.setItem ─────────────────────
const PATCH_FLAG = "__STARSEED_REALTIME_SYNC_PATCHED__";

/**
 * (2026-09-26) Se parchea `Storage.prototype.setItem`, no la propiedad de `localStorage`.
 * Asignar `localStorage.setItem = fn` solo funciona en Chromium: según WebIDL, en un
 * objeto Storage esa asignación GUARDA un elemento llamado «setItem» (lo reproduce jsdom),
 * así que en Firefox/Safari los cambios locales nunca se marcaban ni se subían y la nube
 * volvía a poner su versión al recargar. En el prototipo vale para todos los navegadores;
 * solo actúa cuando `this` es `localStorage` (no `sessionStorage`).
 */
function patchLocalStorageOnce(): void {
    if (!isClient()) return;
    try {
        if ((window as unknown as Record<string, boolean>)[PATCH_FLAG]) return;
        const proto = Object.getPrototypeOf(localStorage) as Storage;
        const original = proto.setItem;
        proto.setItem = function patchedSetItem(this: Storage, key: string, value: string): void {
            // ¿Cambio REAL? Reescribir el mismo valor (guardados periódicos) no es un cambio.
            let igual = false;
            try {
                igual = this === window.localStorage && isSyncedKey(key) && this.getItem(key) === String(value);
            } catch { igual = false; }
            original.call(this, key, value);
            if (this !== window.localStorage || igual) return;
            try {
                if (isSyncedKey(key) && !wasJustAppliedRemote(key)) scheduleLocalPush(key);
            } catch { /* nunca romper la escritura original por el hook de sync */ }
        };
        // Lo que dejó la asignación antigua en navegadores que siguen WebIDL al pie de la letra.
        try {
            if (typeof localStorage.getItem("setItem") === "string") localStorage.removeItem("setItem");
        } catch { /* noop */ }
        (window as unknown as Record<string, boolean>)[PATCH_FLAG] = true;
    } catch { /* si el entorno no permite parchear, degradamos a solo 'storage' + polling */ }
}

// ── Listener 'storage' (cambios desde OTRAS pestañas de este dispositivo) ──
function onStorageEvent(e: StorageEvent): void {
    if (!e.key) return; // e.key === null ⇒ localStorage.clear(): no hay clave concreta que reenviar
    if (!isSyncedKey(e.key)) return;
    if (e.oldValue === e.newValue) return; // sin cambio real
    // La pestaña donde ocurrió ya lo sube. Solo la LÍDER hace de red de seguridad (por si esa
    // pestaña no tiene el motor, p. ej. /mando), más tarde, y `pushChanges` lo omite si la
    // nube ya tiene esa marca. Antes, N pestañas = N subidas idénticas de cada cambio.
    if (!liderSeguro()) return;
    scheduleLocalPush(e.key, true);
}

// ── Ciclo de vida del motor ──────────────────────────────────────────────────
let started = false;
let currentUserId: string | null = null;
let authSub: { unsubscribe: () => void } | null = null;

/**
 * Arranca el motor de sincronización en tiempo real. Idempotente: llamar
 * varias veces no duplica listeners ni canales. Sin sesión o con el toggle
 * desactivado, deja el estado en 'no-session'/'disabled' sin lanzar.
 */
export async function startRealtimeSync(): Promise<void> {
    if (!isClient()) return;
    setStatus({ deviceId: deviceId() });

    if (!isRealtimeSyncEnabled()) {
        setStatus({ state: "disabled" });
        // Motor apagado: no habrá pull de la cuenta; lo local es la verdad (las ventanas no esperan).
        fijarEstadoCuenta("sin-sesion");
        return;
    }

    patchLocalStorageOnce();
    if (!started) {
        started = true;
        window.addEventListener("storage", onStorageEvent);
    }

    // ── Suscripción a AUTH: se registra SIEMPRE y ANTES de mirar si hay sesión ──
    // Adenda 69 · C. Antes esto vivía al FINAL de la función, DESPUÉS del
    // `return` de "no-session". Consecuencia: si al arrancar la pestaña la sesión
    // todavía no estaba hidratada (cookie sin leer, red lenta, `getUser()` con
    // hipo), el motor se declaraba "sin sesión", se iba… y NUNCA se enteraba de
    // que la sesión aparecía un instante después, porque jamás llegaba a
    // suscribirse a `onAuthStateChange`. La sincronización quedaba MUERTA para
    // toda la vida de la pestaña, sin un solo error en consola. Ahora la
    // suscripción se registra siempre: en cuanto la sesión hidrata, el motor
    // arranca solo.
    ensureAuthSubscription();

    setStatus({ state: "connecting" });
    const userId = await getUserId();
    if (!userId) {
        setStatus({ state: "no-session" });
        fijarEstadoCuenta("sin-sesion");
        return; // el listener de auth de arriba lo reintentará al hidratar la sesión
    }
    await connectForUser(userId);
}

/** Se suscribe (una sola vez) a los cambios de sesión: login, logout, cambio de cuenta y refresco. */
function ensureAuthSubscription(): void {
    if (authSub) return;
    try {
        const supabase = createClient();
        const { data } = supabase.auth.onAuthStateChange((_event, session) => {
            const uid = session?.user?.id ?? null;
            if (uid) {
                // Otra cuenta: las huellas de lo que tenía la anterior ya no valen.
                if (currentUserId && uid !== currentUserId) { olvidarHuellasPrefs(); olvidarReintentos(); }
                // Sesión disponible: conecta si aún no lo estábamos, o si cambió la cuenta.
                if (uid !== currentUserId || !(postgresChannel || broadcastChannel)) {
                    void connectForUser(uid);
                }
            } else {
                olvidarHuellasPrefs();
                olvidarReintentos();
                teardownChannels();
                currentUserId = null;
                desarmarRepullSinConexion();
                fijarEstadoCuenta("sin-sesion");
                setStatus({ state: "no-session" });
            }
        });
        authSub = data.subscription;
    } catch { /* noop */ }
}

/** Conecta los canales de una cuenta y baja su configuración. Idempotente. */
async function connectForUser(userId: string): Promise<void> {
    if (currentUserId === userId && (postgresChannel || broadcastChannel)) {
        setStatus({ state: "connected" });
        return; // ya conectado a este usuario
    }
    if (currentUserId !== userId) {
        teardownChannels();
        // Otra cuenta (o primera sesión tras «sin sesión»): lo local aún no incluye lo de esta.
        desarmarRepullSinConexion();
        fijarEstadoCuenta("pendiente");
    }
    currentUserId = userId;
    subscribePostgresChanges(userId);
    getOrCreateBroadcastChannel(userId);

    // PULL DE ARRANQUE (Adenda 68 · A): sin esto el dispositivo solo veía los
    // cambios que ocurrían mientras estaba abierto — la config ya guardada en la
    // cuenta no bajaba NUNCA. Se hace en segundo plano: no bloquea el arranque.
    void pullAndApplyNow();
}

function teardownChannels(): void {
    vueltaBroadcast.parar();
    vueltaPostgres.parar();
    try {
        const supabase = createClient();
        if (postgresChannel) supabase.removeChannel(postgresChannel);
        if (broadcastChannel) supabase.removeChannel(broadcastChannel);
    } catch { /* noop */ }
    postgresChannel = null;
    broadcastChannel = null;
    broadcastUserId = null;
    if (temporizadorBroadcast) clearTimeout(temporizadorBroadcast);
    temporizadorBroadcast = null;
    cambiosPendientes = null;
    colaBroadcast = [];
    ultimosBroadcast.clear();
}

/** Detiene el motor (no desmonta el parche de setItem: es inocuo sin sesión/desactivado). */
export function stopRealtimeSync(): void {
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    pendingKeys = new Set();
    olvidarReintentos();
    teardownChannels();
    if (authSub) { try { authSub.unsubscribe(); } catch { /* noop */ } authSub = null; }
    currentUserId = null;
    desarmarRepullSinConexion();
    if (isClient()) { try { window.removeEventListener("storage", onStorageEvent); } catch { /* noop */ } }
    started = false;
    setStatus({ state: "disabled" });
}

/**
 * Fuerza un push completo de TODAS las claves sincronizadas actualmente en
 * localStorage (fijas + prefijos dinámicos). Útil tras habilitar el motor o
 * para un botón "Sincronizar ahora". Nunca lanza.
 */
export async function pushAllSyncedNow(): Promise<void> {
    const userId = await getUserId();
    if (!userId) return;
    const bundle = collectAllSyncedLocal();
    await pushChanges(userId, Object.keys(bundle));
}

/* ═══════════════════════════════════════════════════════════════════════════
 * PULL DE ARRANQUE — Adenda 68 · A  ⬅ ESTE ERA EL AGUJERO PRINCIPAL
 * ═══════════════════════════════════════════════════════════════════════════
 * Hasta ahora `startRealtimeSync()` SOLO se suscribía a los canales: nunca
 * LEÍA `user_settings.prefs`. Consecuencia: un dispositivo que abría el OS (o
 * simplemente recargaba) jamás recibía la configuración ya guardada en la
 * cuenta — solo veía los cambios que ocurrieran MIENTRAS estaba abierto. Por
 * eso la config de Aurora "no se sincronizaba": subía bien, pero no bajaba.
 *
 * Ahora, al arrancar (y al reconectar/cambiar de sesión):
 *   1. Se descarga `prefs` + `__meta`.
 *   2. Se aplican SOLO las claves cuya marca remota es ≥ la local (LWW).
 *   3. Se re-suben las claves locales que la nube no tiene o tiene más viejas
 *      (reconciliación: el dispositivo que llega no pierde su trabajo).
 */
export async function pullAndApplyNow(): Promise<{ applied: number; pushedBack: number }> {
    const result = { applied: 0, pushedBack: 0 };
    if (!isClient()) return result;
    const userId = await getUserId();
    if (!userId) return result;

    const leido = await readCloudPrefs(userId);
    if (!leido.ok) {
        // La cuenta NO se pudo leer (corte 402, freno remoto, red). Tres cosas, todas honestas:
        //  1. se hace visible (`sin-conexion`): las ventanas no asumen «nunca visto»;
        //  2. NO se sube nada «porque la nube no lo tiene» (antes, con `{}`, todo lo local parecía
        //     ausente de la cuenta y se reenviaba encima de lo que ella ya tenía);
        //  3. nunca se degrada un `sincronizado` previo: ya tenemos su contenido.
        if (estadoCuenta === "pendiente") fijarEstadoCuenta("sin-conexion");
        if (estadoCuenta === "sin-conexion") armarRepullSinConexion();
        return result;
    }
    const prefs = leido.prefs;
    recordarPrefsServidor(prefs); // lo leído ES el estado de la cuenta

    const remoteMeta = cloudMetaOf(prefs);
    const localMeta = readLocalMeta();

    // 1) Bajar y aplicar (con LWW y anti-secreto ya dentro de applyRemoteChanges).
    const changes: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(prefs)) {
        if (key === CLOUD_META_FIELD) continue;
        if (!isSyncedKey(key)) continue;
        changes[key] = value;
    }
    const before = new Set(Object.keys(changes).filter((k) => {
        try {
            return localStorage.getItem(k) !== serializeForStorage(changes[k]);
        } catch { return false; }
    }));
    applyRemoteChanges(changes, null, remoteMeta);
    result.applied = before.size;
    // Lo de la cuenta ya está en localStorage: desde aquí las ventanas pueden decidir.
    desarmarRepullSinConexion();
    fijarEstadoCuenta("sincronizado");

    // 2) Reconciliar hacia arriba: lo que este dispositivo tiene y la nube no
    //    (o tiene más viejo). Sin esto, un dispositivo con config nueva que
    //    arranca tarde quedaría "mudo" hasta el siguiente cambio manual.
    const localBundle = collectAllSyncedLocal();
    const toPush: string[] = [];
    for (const key of Object.keys(localBundle)) {
        const remoteTs = remoteMeta[key] ?? 0;
        const localTs = localMeta[key] ?? 0;
        const missingInCloud = !(key in prefs);
        if (missingInCloud || localTs > remoteTs) toPush.push(key);
    }
    if (toPush.length > 0) {
        await pushChanges(userId, toPush);
        result.pushedBack = toPush.length;
    }
    return result;
}

/**
 * "Sincronizar ahora" honesto: baja lo de la cuenta (LWW) y sube lo de aquí.
 * Es lo que llama el botón del panel de /cuenta.
 */
export async function syncNow(): Promise<{ applied: number; pushedBack: number }> {
    const r = await pullAndApplyNow();
    await pushAllSyncedNow();
    return r;
}

/* ── Estado de Aurora/Astraura para la UI (honesto, sin fingir) ───────────── */

export interface AuroraSyncSummary {
    /** Cuántas claves de Aurora/Astraura están hoy EN ESTE dispositivo y sincronizan. */
    keysLocal: number;
    /** Instante del último viaje (subida o bajada) de una clave de Aurora. */
    lastSyncAt: number | null;
    /** Estado del motor (mismo que el general). */
    state: RealtimeSyncState;
}

/** Resumen REAL del estado de sincronización de Aurora/Astraura. Nunca lanza. */
export function getAuroraSyncSummary(): AuroraSyncSummary {
    let keysLocal = 0;
    if (isClient()) {
        try {
            for (const key of Object.keys(collectAllSyncedLocal())) {
                if (isAuroraKey(key)) keysLocal += 1;
            }
        } catch { /* noop */ }
    }
    return { keysLocal, lastSyncAt: lastAuroraSyncAt, state: status.state };
}
