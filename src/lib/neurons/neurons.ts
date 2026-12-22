"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * NEURONAS — cada dispositivo de la cuenta es cerebro Y servidor.
 * ---------------------------------------------------------------------------
 * Todo dispositivo que inicia sesión con la cuenta StarSeed se registra como
 * una NEURONA: un canal de transmisión con sus capacidades (cómputo local,
 * almacenamiento, terminal, sentidos, energía) conectado a los mismos
 * cerebros y memorias. Las neuronas online se ven, se configuran y se piden
 * archivos/contexto entre sí; juntas multiplican las capacidades de la red
 * personal (sistema nervioso del usuario).
 *
 * Persistencia:
 *   · Identidad del dispositivo → localStorage `starseed.neuron.device-id`.
 *   · Registro vivo → tabla Supabase `neuron_devices` (RLS por owner);
 *     heartbeat en `last_seen_at` ⇒ online = visto hace < 12 min.
 *     (2026-09-29 · contrato «consumo») El latido es cada 5 min, SOLO en la pestaña
 *     líder y nunca con el dispositivo oculto; `listNeurons()` comparte una caché de
 *     5 min entre todos sus llamadores y ya NO re-registra el dispositivo en cada
 *     lectura (antes: upsert + 2 `getUser()` + select cada 20 s por pestaña).
 *   · Preferencias/permisos por dispositivo → `starseed.neurons.prefs.v1`
 *     (viaja con la cuenta vía settings-sync → user_settings).
 *
 * PREDETERMINADO: TODO ACTIVO — máxima interconexión y sincronización.
 * El usuario puede restringir cada permiso por neurona en Ajustes → Astraura
 * → Neuronas. Defensivo y SSR-safe: si falta tabla o sesión, degrada a
 * "solo este dispositivo" sin romper nada.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { createClient } from "@/utils/supabase/client";
// Id de dispositivo del motor de sync (realtime-sync/entity-state). Se publica
// en las capacidades de la neurona para poder dirigirle broadcasts de cuenta
// (p. ej. "Solicitar archivo a esta neurona" → evento 'file-request').
import { deviceId as syncDeviceId } from "@/lib/sync/entity-state";
// Id de dispositivo de la malla LoRa/faros (federation.ts) — Ola 366 (malla de
// neuronas): se publica junto a `syncDeviceId` en las capacidades para que la
// malla WebRTC y los faros de la red sináptica puedan casar "esta neurona" con
// "este faro" sin inventar una cuarta identidad. Ver `identidad-dispositivo.ts`.
import { deviceId as meshDeviceId } from "@/ai/astraura/mesh/federation";
// Config de conectividad portátil (Adenda 100): señales/internet por neurona.
// Solo tipo ⇒ se borra en compilación (sin dependencia circular en runtime).
import type { ConnectivityConfig } from "@/ai/astraura/mesh";
// Contrato «consumo» (2026-09-29): id de cuenta sin red y bucles de fondo con líder/visibilidad/freno.
import { uidActual } from "@/lib/consumo/usuario";
import { frenoActivo } from "@/lib/consumo/freno";
import { crearBucle, falloDe, type BucleFondo, type FalloConsulta } from "@/lib/network/bucle-fondo";
// (2026-10-09 · «una neurona por dispositivo») Medios de la neurona, huella del aparato y alias de
// las neuronas fusionadas: ver `medio.ts`, `huella.ts`, `maquina.ts` y `fusion-alias.ts`.
import { describirMedio, fusionarMedios, type RegistroMedio } from "@/lib/neurons/medio";
import { pantallaDe } from "@/lib/neurons/huella";
import { huellaMaquina } from "@/lib/neurons/maquina";
import { escribirFusiones, fusionadaEn, leerFusiones, neuronaVigente } from "@/lib/neurons/fusion-alias";
import { LISTA_REGISTRO_CON_PUERTA_MS, fundirVivas, latirNeuronaPorPuerta, vivasDeLaPuerta } from "@/lib/neurons/neuronas-puerta";
// (G3D1011D · contrato avatares-3d §11) Reparto del taller 3D entre neuronas: la publicación de
// capacidades y la traducción del hierro medido viven en el adaptador puro `reparto-taller`.
import { capacidadesParaRegistro, hierroDeCapacidades, type CapacidadesTaller } from "@/lib/avatares/adaptadores/reparto-taller";
import { adoptarNeurona, neuronDeviceSyncId } from "@/lib/network/identidad-dispositivo";
// (NEU1108A) Identidad del aparato en la fila y adopción en silencio antes de crearla.
import { colorPorDefecto, normalizarColor } from "@/lib/neurons/color-publico";
import { entradaViva, estaVinculado, fusionarAparatos, idUnicoPorDefecto, lapida, leerMapaAparatos, type MapaAparatos } from "@/lib/neurons/aparatos-de-neurona";
import {
  comprobarIdLibre, confirmarIdPendiente, idCanonico, limpiarIdAparato, reservarIdAparato, sugerenciasId,
  type ConfirmacionPendiente, type EstadoComprobacion, type PuertoRegistroId, type RespuestaPuerto, type ResultadoReserva,
} from "@/lib/neurons/id-unico-red";
import { combinarAparato, compararAparatos, esAparatoRico, leerAparato, type AparatoRegistro } from "@/lib/neurons/aparato-registro";
import { aparatoDeEsteMedio, traerPistaNativa } from "@/lib/neurons/aparato-este-medio";
import { decidirAdopcionArranque } from "@/lib/neurons/adopcion-arranque";

export const NEURON_DEVICE_ID_KEY = "starseed.neuron.device-id";
export const NEURON_PREFS_KEY = "starseed.neurons.prefs.v1";
export const NEURON_EVENT = "starseed:neurons";
/**
 * Visto hace menos de esto ⇒ online. 12 min = dos latidos y medio de margen (el latido es
 * cada 5 min): una pestaña que tarda un poco más en latir no parpadea a «offline».
 */
export const ONLINE_WINDOW_MS = 12 * 60_000;
/** Cadencia del latido (solo pestaña líder y dispositivo visible). */
export const HEARTBEAT_MS = 5 * 60_000;
/** Cada cuántos latidos se vuelve a subir la ficha completa (capacidades, nombre…): 30 min. */
const LATIDOS_POR_FICHA = 6;
/** Vida de la caché compartida de `listNeurons()`. */
export const LISTA_CACHE_MS = 5 * 60_000;

export type NeuronKind = "desktop" | "laptop" | "mobile" | "tablet" | "server" | "other";

export interface NeuronCapabilities {
  /** (NEU1126A) Nombre de la neurona para fusión por timestamp (nombreTs). */
  name?: string;
  /** (NEU1126A) Timestamp del nombre para fusión: gana el más reciente. */
  nombreTs?: number;
  platform: string;          // "macOS", "Android", "Windows", "Linux", "iOS"…
  browser?: string;          // "Chrome 148"…
  webgpu?: boolean;          // puede correr WebLLM
  webgl2?: boolean;          // contexto WebGL2 disponible (aceleración gráfica)
  gpuRenderer?: string;      // cadena del GPU (WEBGL_debug_renderer_info) — p.ej. "Apple M2"
  gpuVendor?: string;        // fabricante del GPU (p.ej. "Apple", "NVIDIA", "Intel")
  chromeAi?: boolean;        // Prompt API integrada
  cores?: number;            // núcleos lógicos
  memoryGb?: number;         // memoria aproximada (navigator.deviceMemory)
  storageQuotaGb?: number;   // cuota de almacenamiento del navegador
  storageUsedGb?: number;
  touch?: boolean;
  installedApp?: boolean;    // PWA instalada (escucha de fondo, más autonomía)
  ollama?: boolean;          // servidor local Ollama detectado
  lmstudio?: boolean;        // servidor local LM Studio detectado
  battery?: { level?: number; charging?: boolean }; // contexto energético
  /** deviceId del motor de sync (entity-state) — destino de broadcasts de
   *  cuenta como 'file-request'. Distinto del id de neurona (histórico). */
  syncDeviceId?: string;
  /** deviceId de la malla LoRa/faros (federation.ts) — Ola 366 (malla de
   *  neuronas): casa esta neurona con sus faros de `os_mesh_relay` y su fila
   *  de `os_mesh_topology` sin depender solo de `owner_id`. */
  meshDeviceId?: string;
  /** Auto-vinculación Hermes↔OS (Adenda 71-bis): bridge de sincronización con
   *  la sesión Hermes de esta neurona. */
  bridge?: {
    mode?: "external-hermes" | "none";
    hermesWs?: string;
    servesPersonalities?: string[];
    autoLinked?: boolean;
  };
  hermesInstalled?: boolean;
  /** (MPT1108B) Capacidades de archivo que anuncia esta neurona (`archivo.e2e.v1`, `multitrayecto.v1`) y su pública ECDH de cifrado. */
  archivo?: string[];
  epub?: JsonWebKey;
  /** (MTZ1109A) Carriles directos que anuncia esta neurona (`lanas`) y su plataforma, para la tabla de compatibilidad de la cuenta. */
  lanas?: import("@/lib/malla/matriz-enlaces").LanasAnunciadas;
  plataformaLanas?: import("@/lib/malla/matriz-enlaces").PlataformaMatriz;
  /**
   * Backend Astraura 1.58-bit detectado en esta neurona (Adenda 153). Se publica
   * en `neuron_devices.capabilities` para que otras neuronas de la cuenta puedan
   * descubrir dónde corre el sistema primario (patrón del bridge Hermes).
   */
  astraura158?: {
    online: boolean;
    endpoint: string;
    model?: string;
    /** true si el backend reporta binario BitNet compilado. */
    bitnet?: boolean;
  };
  /**
   * (G3D1011D · contrato §11) Bloque de capacidades del taller 3D: va dentro del JSON
   * `capabilities` que YA existe en `neuron_devices` (sin migración) y lo publica la neurona
   * UNA vez con cada ficha, igual que el resto del hierro medido (`capacidadesParaRegistro`).
   */
  taller3d?: CapacidadesTaller;
  /**
   * (BLD1025G · contrato §2) Blender como MEDIO: la neurona local publica su versión y
   * lo que puede hacer. Sin Blender llega `instalado: false`; sin ruta local, nada.
   */
  blender?: {
    v: number; instalado: boolean; version: string | null; hash: string | null; serie: string | null;
    perfil: string; motores: string[]; gpu: string[]; hilos: number; ramGB: number; ramLibreGB: number;
    formatos?: { entrada?: string[]; salida?: string[] }; visto: string;
  };
  /** (INT1222-I) Antenas Wi-Fi y cables de red de la máquina, solo capacidades. Lo lee la app instalada. */
  antenas?: import("@/lib/malla/internet-gratuito/sugerencias-antenas").AntenasNodo;
  /** (2026-10-09) Pantalla «AxB@dpr» con los lados ordenados: la ven igual todos los medios del aparato. */
  pantalla?: string;
  /** (2026-10-09) Zona horaria IANA del aparato. */
  zona?: string;
  /** (2026-10-09) Huella corta del nombre de máquina (solo app nativa y servidor local la conocen). */
  maquina?: string;
  /**
   * (2026-10-09) MEDIOS de esta neurona: cada forma de abrir el OS en el aparato (Chrome en
   * Vercel, localhost, app instalada, app nativa…), con su última ficha. Clave = id del medio.
   */
  medios?: Record<string, RegistroMedio>;
  /**
   * (NEU1108A) Identidad del APARATO (`aparato-registro.ts`): medio, app, sistema y versión, equipo o
   * modelo, huella (hash), versión nativa y el último medio que escribió. Sin migración (jsonb).
   */
  aparato?: AparatoRegistro;
  /** (NEU1115G) Los aparatos de esta neurona, uno por id de aparato (`aparatos-de-neurona.ts`). Sin migración (jsonb). */
  aparatos?: MapaAparatos;
}

/** Permisos de la neurona. PREDETERMINADO: todo true (máxima interconexión). */
export interface NeuronPermissions {
  /** Servir cómputo/IA local (Ollama, WebLLM) al resto de neuronas. */
  compute: boolean;
  /** Servir/replicar archivos y memorias (almacenamiento). */
  storage: boolean;
  /** Sincronizar contexto, memorias y configuraciones en vivo. */
  sync: boolean;
  /** Aceptar órdenes de agentes (terminal / control del dispositivo). */
  agent: boolean;
  /** Compartir sentidos (mic/cámara/pantalla) con Aurora si se piden. */
  senses: boolean;
  /** Recibir notificaciones/despertares de otras neuronas. */
  wake: boolean;
}

export const DEFAULT_PERMISSIONS: NeuronPermissions = {
  compute: true, storage: true, sync: true, agent: true, senses: true, wake: true,
};

/** Rol funcional de la neurona dentro de la red personal. */
export type NeuronRole = "cerebro" | "servidor" | "ambos";

/** Config del servidor casero CasaOS declarado por una neurona (SOP §6b). */
export interface NeuronCasaOS {
  /** URL del panel: http://<ip>:<puerto> (por defecto puerto 80). */
  url?: string;
  /** Conector activado por el usuario. */
  enabled?: boolean;
}

/**
 * AJUSTES por neurona (además de los 6 permisos). Persisten en la MISMA clave
 * `starseed.neurons.prefs.v1` (viaja con la cuenta vía settings-sync).
 * PREDETERMINADO: todo activo, rol "ambos" (cerebro+servidor).
 */
export interface NeuronSettings {
  /** Aceptar "Solicitar archivo a esta neurona" (FileRequestListener lo respeta). */
  fileRequests?: boolean;
  /** Permitir control de pantalla por voz (herramientas screen-control de Aurora). */
  screenVoice?: boolean;
  /** Escucha de fondo de Aurora en este dispositivo (efectiva solo en app instalada). */
  auroraListening?: boolean;
  /** Rol: cerebro (cómputo/contexto) · servidor (almacén/servicios) · ambos. */
  role?: NeuronRole;
  /** Notas libres del usuario sobre esta neurona. */
  notes?: string;
  /** Servidor casero CasaOS de esta neurona (SOP §6b). */
  casaos?: NeuronCasaOS;
  /** Señales y conectividad portátil de esta neurona (Adenda 100). */
  connectivity?: ConnectivityConfig;
  /** Sincronizar memorias de los cerebros con esta neurona (ausente ⇒ ON). */
  syncBrains?: boolean;
  /** Sincronizar datos de la biblioteca de la cuenta (ausente ⇒ ON). */
  syncLibrary?: boolean;
  /** Sincronizar con las demás neuronas de la cuenta (ausente ⇒ ON). */
  syncNeurons?: boolean;
  /** Sincronizar con neuronas externas a la cuenta (ausente ⇒ OFF). */
  syncExternal?: boolean;
  /** Ubicación declarada por el usuario (texto libre: ciudad, sala, "casa"…). Adenda 114. */
  location?: string;
  /** Ofrecer cómputo (CPU/GPU/RAM) a la red con los recursos de esta neurona. */
  offerCompute?: boolean;
  /** Ofrecer almacenamiento (disco) a la red con los recursos de esta neurona. */
  offerStorage?: boolean;
  /** Ofrecer internet público a los servidores comunitarios del OS con los recursos de esta neurona. */
  offerPublicInternet?: boolean;
  /** Puerto específico para vínculos privados personalizables (cuando ofrece servicio). */
  publicPort?: number;
  /** (NEU1126C) Cuándo hace de relé para la malla; lo propone `perfiles-neurona.ts`, siempre a elección de la persona. */
  releCuando?: "siempre" | "cargando" | "cargando-wifi" | "nunca";
  /**
   * Endpoint del backend Astraura 1.58-bit para ESTA neurona (Adenda 153):
   * local (`http://127.0.0.1:8000`, por defecto), LAN, túnel cloudflared o
   * Cloud Run propio. `enabled:false` apaga la fuente local en esta neurona.
   */
  astraura158?: { endpoint?: string; enabled?: boolean };
  /**
   * (NEU1107B) Icono (tipo de aparato) que eligió la persona. Manda sobre el detectado al subir la
   * ficha: una tableta Android se detecta como «mobile» y aquí se corrige a «tablet».
   */
  icono?: NeuronKind;
  /**
   * (CTL1117I) Color público de la neurona, `#rrggbb` en minúsculas. Se ve en el control entre neuronas (punto, toques, quién es
   * quién). Ausente o no válido ⇒ el de su id (`colorPorDefecto`, `lib/neurons/color-publico.ts`).
   */
  colorPublico?: string;
}

export const DEFAULT_SETTINGS: NeuronSettings = {
  fileRequests: true, screenVoice: true, auroraListening: true, role: "ambos",
};

export interface Neuron {
  id: string;
  owner?: string;
  name: string;
  kind: NeuronKind;
  capabilities: NeuronCapabilities;
  permissions: NeuronPermissions;
  last_seen_at?: string;
  created_at?: string;
  /** Derivado: visto hace < ONLINE_WINDOW_MS. */
  online?: boolean;
  /** Derivado: ¿es ESTE dispositivo? */
  isThisDevice?: boolean;
}

/* ───────────────────── Identidad del dispositivo ───────────────────── */

function uuid(): string {
  try { return crypto.randomUUID(); } catch {
    return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function thisDeviceId(): string {
  if (typeof window === "undefined") return "";
  try {
    let id = window.localStorage.getItem(NEURON_DEVICE_ID_KEY);
    if (!id) {
      id = uuid();
      window.localStorage.setItem(NEURON_DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

function detectPlatform(): { platform: string; kind: NeuronKind; browser: string } {
  if (typeof navigator === "undefined") return { platform: "desconocido", kind: "other", browser: "" };
  const ua = navigator.userAgent || "";
  const platform =
    /android/i.test(ua) ? "Android" :
    /iphone|ipod/i.test(ua) ? "iOS" :
    /ipad/i.test(ua) ? "iPadOS" :
    /mac os x|macintosh/i.test(ua) ? "macOS" :
    /windows/i.test(ua) ? "Windows" :
    /linux/i.test(ua) ? "Linux" : "otro";
  const touch = typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const kind: NeuronKind =
    platform === "Android" || platform === "iOS" ? "mobile" :
    platform === "iPadOS" ? "tablet" :
    touch ? "tablet" :
    "desktop";
  const bm = ua.match(/(Chrome|Firefox|Safari|Edg)\/(\d+)/);
  const browser = bm ? `${bm[1] === "Edg" ? "Edge" : bm[1]} ${bm[2]}` : "";
  return { platform, kind, browser };
}

async function probeLocal(url: string, ms = 900): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(t);
    return r.ok;
  } catch { return false; }
}

/** Detecta las capacidades de ESTE dispositivo (todas las sondas defensivas). */
export async function detectCapabilities(): Promise<NeuronCapabilities> {
  const { platform, browser } = detectPlatform();
  const caps: NeuronCapabilities = { platform, browser };
  try { caps.webgpu = !!(navigator as any).gpu; } catch { /* */ }
  // GPU: renderer/vendor por WEBGL_debug_renderer_info (net-new, Adenda 109). Da
  // el modelo aproximado del GPU para estimar si un modelo local corre fluido.
  try {
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      const gl2 = canvas.getContext("webgl2");
      const gl = (gl2 || canvas.getContext("webgl") || canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
      caps.webgl2 = !!gl2;
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info") as { UNMASKED_RENDERER_WEBGL: number; UNMASKED_VENDOR_WEBGL: number } | null;
        if (dbg) {
          const r = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
          const v = gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL);
          if (r) caps.gpuRenderer = String(r).slice(0, 90);
          if (v) caps.gpuVendor = String(v).slice(0, 60);
        }
      }
    }
  } catch { /* */ }
  try { caps.chromeAi = typeof window !== "undefined" && !!(window as any).LanguageModel; } catch { /* */ }
  try { caps.cores = navigator.hardwareConcurrency || undefined; } catch { /* */ }
  // Huella del aparato (2026-10-09): pantalla y zona las ven igual todos sus medios.
  try { caps.pantalla = pantallaDe(window.screen?.width, window.screen?.height, window.devicePixelRatio); } catch { /* */ }
  try { caps.zona = Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { /* */ }
  try { caps.maquina = await huellaMaquina(); } catch { /* */ }
  try { caps.memoryGb = (navigator as any).deviceMemory || undefined; } catch { /* */ }
  try { caps.touch = window.matchMedia?.("(pointer: coarse)").matches; } catch { /* */ }
  try {
    caps.installedApp = window.matchMedia?.("(display-mode: standalone)").matches === true;
  } catch { /* */ }
  try {
    const est = await navigator.storage?.estimate?.();
    if (est) {
      caps.storageQuotaGb = Math.round(((est.quota ?? 0) / 1e9) * 10) / 10;
      caps.storageUsedGb = Math.round(((est.usage ?? 0) / 1e9) * 10) / 10;
    }
  } catch { /* */ }
  try {
    const bat = await (navigator as any).getBattery?.();
    if (bat) caps.battery = { level: Math.round((bat.level ?? 0) * 100), charging: !!bat.charging };
  } catch { /* */ }
  // Puente con el motor de sync: permite dirigir broadcasts (file-request…)
  // a esta neurona usando su deviceId de entity-state.
  try { caps.syncDeviceId = syncDeviceId(); } catch { /* */ }
  // MPT1108B: presencia de la cuenta con las capacidades de archivo y la pública de cifrado (solo clave PÚBLICA).
  try { const d = await (await import("@/lib/malla/archivo-seguro-real")).datosHolaArchivo(); caps.archivo = d.ar; if (d.ep) caps.epub = d.ep; } catch { /* */ }
  // MTZ1109A: carriles directos (lanas) construidos con las órdenes nativas; en la web, sin antenas.
  try { const l = await (await import("@/lib/malla/lanas-propias")).refrescarLanasPropias(); caps.lanas = l.lanas; caps.plataformaLanas = l.plataforma; } catch { /* */ }
  // Puente con la malla LoRa/faros: permite casar esta neurona con sus faros
  // de la red sináptica (Ola 366 · malla de neuronas). Ver identidad-dispositivo.ts.
  try { caps.meshDeviceId = meshDeviceId(); } catch { /* */ }
  // Servidores locales (solo tiene sentido sondear en el propio dispositivo).
  caps.ollama = await probeLocal("http://localhost:11434/api/tags");
  caps.lmstudio = await probeLocal("http://localhost:1234/v1/models");
  // Backend Astraura 1.58-bit (Adenda 153): sonda honesta a /api/status en el
  // endpoint declarado por la neurona (o el local por defecto). Publica modelo
  // y si hay BitNet compilado; nunca lanza.
  try {
    const endpoint = astraura158EndpointOf(thisDeviceId());
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${endpoint}/api/status`, { signal: ctrl.signal });
    clearTimeout(t);
    if (res.ok) {
      const j = (await res.json().catch(() => null)) as { engine?: { active_model?: string; bitnet_cpp_installed?: boolean } } | null;
      caps.astraura158 = {
        online: true,
        endpoint,
        model: typeof j?.engine?.active_model === "string" ? j.engine.active_model.slice(0, 80) : undefined,
        bitnet: !!j?.engine?.bitnet_cpp_installed,
      };
    } else {
      caps.astraura158 = { online: false, endpoint };
    }
  } catch {
    try { caps.astraura158 = { online: false, endpoint: astraura158EndpointOf(thisDeviceId()) }; } catch { /* */ }
  }
  return caps;
}

/** Endpoint Astraura 1.58 efectivo de una neurona (ajuste propio o local). Adenda 153. */
export function astraura158EndpointOf(deviceId: string): string {
  try {
    const s = settingsFor(deviceId).astraura158;
    if (s && s.enabled !== false && typeof s.endpoint === "string" && s.endpoint.trim()) {
      return s.endpoint.trim().replace(/\/+$/, "");
    }
  } catch { /* */ }
  return "http://127.0.0.1:8000";
}

function defaultName(caps: NeuronCapabilities, kind: NeuronKind): string {
  const emoji = kind === "mobile" ? "📱" : kind === "tablet" ? "📱" : kind === "server" ? "🖥" : "💻";
  return `${emoji} ${caps.platform}${caps.browser ? ` · ${caps.browser}` : ""}`;
}

/* ───────────────────── Preferencias locales (sincronizadas) ───────────────────── */

interface NeuronPrefs {
  /** deviceId → permisos personalizados. Ausente ⇒ DEFAULT (todo activo). */
  permissions: Record<string, Partial<NeuronPermissions>>;
  /** deviceId → nombre personalizado. */
  names: Record<string, string>;
  /** deviceId → timestamp del nombre local (para reconciliación). */
  nombreTs?: Record<string, number>;
  /** deviceId → ajustes (solicitudes de archivos, rol, notas, CasaOS…). */
  settings: Record<string, NeuronSettings>;
}

function readPrefs(): NeuronPrefs {
  if (typeof window === "undefined") return { permissions: {}, names: {}, settings: {} };
  try {
    const raw = window.localStorage.getItem(NEURON_PREFS_KEY);
    const p = raw ? JSON.parse(raw) : null;
    return {
      permissions: p?.permissions && typeof p.permissions === "object" ? p.permissions : {},
      names: p?.names && typeof p.names === "object" ? p.names : {},
      nombreTs: p?.nombreTs && typeof p.nombreTs === "object" ? p.nombreTs : undefined,
      settings: p?.settings && typeof p.settings === "object" ? p.settings : {},
    };
  } catch {
    return { permissions: {}, names: {}, settings: {} };
  }
}

function writePrefs(p: NeuronPrefs): void {
  try {
    window.localStorage.setItem(NEURON_PREFS_KEY, JSON.stringify(p));
    window.dispatchEvent(new CustomEvent(NEURON_EVENT));
  } catch { /* */ }
}

/** Test helper: leer prefs (exportado solo para tests). */
export function __testReadPrefs(): NeuronPrefs {
  return readPrefs();
}

/** Test helper: escribir prefs (exportado solo para tests). */
export function __testWritePrefs(p: NeuronPrefs): void {
  writePrefs(p);
}

/** Alias para tests: leer prefs. */
export { readPrefs as __readPrefsForTest, writePrefs as __writePrefsForTest };

export function permissionsFor(deviceId: string): NeuronPermissions {
  const prefs = readPrefs();
  return { ...DEFAULT_PERMISSIONS, ...(prefs.permissions[deviceId] ?? {}) };
}

export function setPermission(deviceId: string, key: keyof NeuronPermissions, value: boolean): void {
  const prefs = readPrefs();
  prefs.permissions[deviceId] = { ...(prefs.permissions[deviceId] ?? {}), [key]: value };
  writePrefs(prefs);
  // Reflejo remoto best-effort (no bloquea la UI).
  void upsertRemote({ id: deviceId, permissions: permissionsFor(deviceId) });
}

export interface SetNeuronNameResult {
  ok: boolean;
  pending: boolean;
  fallo?: FalloConsulta | null;
}

/**
 * Establece el nombre de la neurona.
 * - Guarda en prefs.names con timestamp (nombreTs) para UI inmediata.
 * - Sube a Supabase con capabilities.nombreTs; el nombre gana por timestamp más reciente.
 * - Devuelve { ok, pending, fallo }: ok=true si subió, pending=true si está en cola de reintento.
 * - El aviso de éxito SOLO cuando ok=true; si pending, la UI muestra "pendiente de sincronizar".
 */
export async function setNeuronName(deviceId: string, name: string): Promise<SetNeuronNameResult> {
  const limpio = name.trim().slice(0, 60);
  const ahora = Date.now();
  const prefs = readPrefs();
  // Guardar nombre local con timestamp para UI inmediata y reconciliación
  prefs.names[deviceId] = limpio;
  // Guardar timestamp aparte para saber cuándo se cambió localmente
  (prefs as any).nombreTs = (prefs as any).nombreTs ?? {};
  (prefs as any).nombreTs[deviceId] = ahora;
  writePrefs(prefs);
  // Subir con timestamp en capabilities para que gane por fecha en la fusión
  const fallo = await upsertRemote({ 
    id: deviceId, 
    name: limpio,
    capabilities: { platform: detectPlatform().platform, nombreTs: ahora, name: limpio },
  });
  if (!fallo) {
    // Confirmado: limpiar timestamp pendiente local
    const prefs2 = readPrefs();
    if ((prefs2 as any).nombreTs?.[deviceId] === ahora) {
      delete (prefs2 as any).nombreTs[deviceId];
      writePrefs(prefs2);
    }
    return { ok: true, pending: false, fallo: null };
  }
  // Fallo: queda pendiente; el próximo latido reintentará (fichaPendiente en latirUnaVez)
  return { ok: false, pending: true, fallo };
}

/* ── (NEU1115G) Aparatos de la neurona: nombre propio y cambio de neurona ───────────────────────── */

const CLAVE_NOMBRE_APARATO = "starseed.neuron.aparato-nombre.v1";
const CLAVE_ID_UNICO_APARATO = "starseed.aparato.id-unico.v1";
const CLAVE_COLOR_APARATO = "starseed.aparato.color.v1";

/** El nombre que la persona le puso a ESTE aparato (vacío si no le puso ninguno). */
export function nombreEsteAparato(): string {
  try {
    return (window.localStorage.getItem(CLAVE_NOMBRE_APARATO) ?? "").trim().slice(0, 60);
  } catch {
    return "";
  }
}

/** ID único personalizable de ESTE aparato (aparte del nombre/apellido de su neurona). */
export function idUnicoEsteAparato(): string {
  try {
    const guardado = limpiarIdAparato(window.localStorage.getItem(CLAVE_ID_UNICO_APARATO) ?? "");
    if (guardado) return guardado;
    const sync = neuronDeviceSyncId();
    if (!sync) return "";
    return idUnicoPorDefecto({ id: sync, nombre: nombreEsteAparato() || "aparato" });
  } catch {
    return "";
  }
}

/** Color diferenciador (`#rrggbb`) de ESTE aparato (determinista por defecto si no se eligió otro). */
export function colorEsteAparato(): string {
  try {
    const guardado = normalizarColor(window.localStorage.getItem(CLAVE_COLOR_APARATO));
    if (guardado) return guardado;
    const sync = neuronDeviceSyncId() || thisDeviceId();
    return sync ? colorPorDefecto(sync) : "#38bdf8";
  } catch {
    return "#38bdf8";
  }
}

/** Escribe MI entrada (nombre, ID único, color, huella, medio, sistema, equipo) en la fila de la neurona `idNeurona`. Nunca lanza. */
async function escribirMiEntrada(idNeurona: string, modo: "viva" | "lapida"): Promise<boolean> {
  try {
    if (!confirmandoId && modo === "viva" && idPendienteEsteAparato()) void confirmarIdPendienteEsteAparato();
    const sync = neuronDeviceSyncId();
    const owner = await getOwner();
    if (!sync || !owner || !idNeurona) return false;
    const supabase = createClient();
    const actual = await supabase.from("neuron_devices").select("capabilities").eq("id", idNeurona).maybeSingle();
    if (falloDe(actual as { error?: unknown; status?: number })) return false;
    const fila = (actual as { data?: { capabilities?: Record<string, unknown> } | null }).data;
    if (!fila) return false;
    const previo = leerMapaAparatos(fila.capabilities)[sync];
    const ap = neuronaLocal?.capabilities.aparato;
    const entrada = modo === "lapida"
      ? lapida(previo, Date.now())
      : entradaViva(
          {
            nombre: nombreEsteAparato() || undefined,
            idUnico: idUnicoEsteAparato() || undefined,
            idReservado: idReservadoEsteAparato(),
            color: colorEsteAparato() || undefined,
            huella: ap?.huella ?? undefined,
            syncEstado: fichaPendiente ? "pendiente" : "activa",
            medio: ap?.medio,
            so: ap?.so ?? neuronaLocal?.capabilities.platform,
            equipo: ap?.equipo,
            desde: previo && estaVinculado(previo) ? previo.desde : undefined,
          },
          Date.now(),
        );
    const aparatos: MapaAparatos = fusionarAparatos(fila.capabilities?.aparatos, { [sync]: entrada });
    const res = await supabase.from("neuron_devices").update({ capabilities: { ...fila.capabilities, aparatos } }).eq("id", idNeurona);
    const fallo = falloDe(res as { error?: unknown; status?: number });
    if (!fallo) invalidarListaNeuronas();
    return !fallo;
  } catch {
    return false;
  }
}

/** Actualiza el perfil diferenciador de ESTE aparato (nombre, ID único personalizable y/o color). */
export async function actualizarPerfilEsteAparato(perfil: {
  nombre?: string;
  idUnico?: string;
  color?: string;
}): Promise<boolean> {
  try {
    if (typeof perfil.nombre === "string") {
      const limpio = perfil.nombre.replace(/\s+/g, " ").trim().slice(0, 60);
      if (limpio) window.localStorage.setItem(CLAVE_NOMBRE_APARATO, limpio);
      else window.localStorage.removeItem(CLAVE_NOMBRE_APARATO);
    }
    if (typeof perfil.idUnico === "string") {
      // (NEU1128B) Cualquier letra, número o emoji: se guarda como lo escribió la persona. Quien quiera la red
      // entera como testigo usa `guardarIdUnicoEsteAparato`, que reserva primero.
      const idLimpio = limpiarIdAparato(perfil.idUnico);
      if (idLimpio) window.localStorage.setItem(CLAVE_ID_UNICO_APARATO, idLimpio);
      else window.localStorage.removeItem(CLAVE_ID_UNICO_APARATO);
    }
    if (typeof perfil.color === "string") {
      const c = normalizarColor(perfil.color);
      if (c) window.localStorage.setItem(CLAVE_COLOR_APARATO, c);
      else window.localStorage.removeItem(CLAVE_COLOR_APARATO);
    }
  } catch { /* sin almacenamiento */ }
  neuronaLocal = null;
  try {
    window.dispatchEvent(new CustomEvent(NEURON_EVENT));
  } catch { /* sin window */ }
  return escribirMiEntrada(resolverAliasEsteMedio() || thisDeviceId(), "viva");
}

/* ── (NEU1128B) ID único del aparato, único en toda la red ──────────────────────────────────────────
 * Se reserva en el servidor (`reservar_aparato_id`) ANTES de guardarse. Mientras la migración no esté
 * aplicada, las funciones no existen: se detecta una vez, se calla 10 min y todo funciona como antes. */

const CLAVE_ID_PENDIENTE = "starseed.aparato.id-unico.pendiente.v1";
const CLAVE_ID_RESERVADO = "starseed.aparato.id-unico.reservado.v1";
const CLAVE_ID_AVISO = "starseed.aparato.id-unico.aviso.v1";
const SIN_FUNCION_MS = 10 * 60_000;
let registroIdSinFuncionHasta = 0;
let confirmandoId = false;
let idUnicoAsegurado = false;

type LlamadaRpc = (fn: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { code?: string; message?: string } | null; status?: number }>;

function funcionAusente(error: { code?: string; message?: string }, status?: number): boolean {
  const msg = error.message ?? "";
  return status === 404 || error.code === "PGRST202" || error.code === "42883" || error.code === "42P01"
    || /could not find the function|function .* does not exist/i.test(msg);
}

/** Puerto real del registro de IDs (Supabase). Nunca lanza: sin red, sin sesión o con error → «sin-red». */
export function puertoRegistroIdSupabase(): PuertoRegistroId {
  async function llamar<T>(fn: string, args: Record<string, unknown>): Promise<RespuestaPuerto<T>> {
    if (Date.now() < registroIdSinFuncionHasta) return { tipo: "sin-funcion" };
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) return { tipo: "sin-red" };
      if (!(await getOwner())) return { tipo: "sin-red" };
      const rpc = (createClient() as unknown as { rpc: LlamadaRpc }).rpc.bind(createClient());
      const { data, error, status } = await rpc(fn, args);
      if (error) {
        if (funcionAusente(error, status)) {
          registroIdSinFuncionHasta = Date.now() + SIN_FUNCION_MS;
          return { tipo: "sin-funcion" };
        }
        return { tipo: "sin-red" };
      }
      if (data === null || data === undefined) return { tipo: "sin-red" };
      return { tipo: "ok", valor: data as T };
    } catch {
      return { tipo: "sin-red" };
    }
  }
  return {
    libre: (id) => llamar<boolean>("aparato_id_libre", { p_id: id }),
    reservar: (id, sync, neurona) =>
      llamar<{ ok: boolean; motivo?: string }>("reservar_aparato_id", {
        p_id: id,
        p_sync: sync,
        p_neurona: neurona && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(neurona) ? neurona : null,
      }),
  };
}

function leerJson<T>(clave: string): T | null {
  try {
    const crudo = window.localStorage.getItem(clave);
    return crudo ? (JSON.parse(crudo) as T) : null;
  } catch {
    return null;
  }
}

function escribirJson(clave: string, valor: unknown | null): void {
  try {
    if (valor === null) window.localStorage.removeItem(clave);
    else window.localStorage.setItem(clave, JSON.stringify(valor));
  } catch { /* sin almacenamiento */ }
}

/** Cuándo reservó ESTE aparato su ID actual en el registro de la red (ms), si lo reservó. */
export function idReservadoEsteAparato(): number | undefined {
  const r = leerJson<{ canon?: string; ts?: number }>(CLAVE_ID_RESERVADO);
  if (!r || typeof r.ts !== "number" || r.canon !== idCanonico(idUnicoEsteAparato())) return undefined;
  return r.ts;
}

/** ID que espera confirmación por falta de internet, si lo hay. */
export function idPendienteEsteAparato(): { id: string; sync: string } | null {
  const p = leerJson<{ id?: string; sync?: string }>(CLAVE_ID_PENDIENTE);
  return p && typeof p.id === "string" && typeof p.sync === "string" ? { id: p.id, sync: p.sync } : null;
}

/** Aviso «ese ID se ocupó mientras no había internet: elige otro» (nunca se cambia solo). */
export function avisoIdEsteAparato(): { id: string; sugerencias: string[] } | null {
  const a = leerJson<{ id?: string; sugerencias?: string[] }>(CLAVE_ID_AVISO);
  return a && typeof a.id === "string" ? { id: a.id, sugerencias: Array.isArray(a.sugerencias) ? a.sugerencias : [] } : null;
}

export function descartarAvisoIdEsteAparato(): void {
  escribirJson(CLAVE_ID_AVISO, null);
}

/** Comprobación mientras se escribe. El ID que ya es mío cuenta como libre. */
export async function comprobarIdLibreEsteAparato(id: string): Promise<EstadoComprobacion> {
  if (idCanonico(id) === idCanonico(idUnicoEsteAparato()) && idReservadoEsteAparato()) return "libre";
  return comprobarIdLibre(puertoRegistroIdSupabase(), id);
}

/**
 * Guarda el ID de ESTE aparato reservándolo primero. Ocupado o inválido → NO se guarda (la respuesta trae el
 * motivo y las sugerencias). Sin internet → se guarda «pendiente de confirmar». Nunca lanza.
 */
export async function guardarIdUnicoEsteAparato(id: string): Promise<ResultadoReserva> {
  const sync = neuronDeviceSyncId();
  if (!sync) {
    const limpio = limpiarIdAparato(id);
    return limpio ? { estado: "sin-registro", visible: limpio } : { estado: "invalido", mensaje: "Escribe un ID (de 1 a 40 caracteres)." };
  }
  const r = await reservarIdAparato(puertoRegistroIdSupabase(), { id, sync, neurona: resolverAliasEsteMedio() || thisDeviceId() });
  if (r.estado === "ocupado" || r.estado === "invalido") return r;
  // Primero lo local y las marcas, luego se publica: la entrada ya lleva `idReservado`.
  try { window.localStorage.setItem(CLAVE_ID_UNICO_APARATO, r.visible); } catch { /* sin almacenamiento */ }
  if (r.estado === "reservado") {
    escribirJson(CLAVE_ID_RESERVADO, { canon: idCanonico(r.visible), ts: Date.now() });
    escribirJson(CLAVE_ID_PENDIENTE, null);
    escribirJson(CLAVE_ID_AVISO, null);
  } else if (r.estado === "pendiente") {
    escribirJson(CLAVE_ID_PENDIENTE, { id: r.visible, sync });
  } else {
    escribirJson(CLAVE_ID_PENDIENTE, null);
  }
  await actualizarPerfilEsteAparato({});
  return r;
}

/**
 * Al volver la conexión: reserva lo «pendiente». Si ahora está ocupado deja un AVISO para elegir otro; el ID
 * guardado no se cambia solo. Nunca lanza.
 */
export async function confirmarIdPendienteEsteAparato(): Promise<ConfirmacionPendiente> {
  if (confirmandoId) return { estado: "aun-pendiente" };
  confirmandoId = true;
  try {
    const p = idPendienteEsteAparato();
    const r = await confirmarIdPendiente(puertoRegistroIdSupabase(), p ? { ...p, neurona: resolverAliasEsteMedio() || thisDeviceId() } : null);
    if (r.estado === "confirmado") {
      escribirJson(CLAVE_ID_PENDIENTE, null);
      escribirJson(CLAVE_ID_RESERVADO, { canon: idCanonico(r.visible), ts: Date.now() });
      void escribirMiEntrada(resolverAliasEsteMedio() || thisDeviceId(), "viva");
    } else if (r.estado === "elegir-otro") {
      escribirJson(CLAVE_ID_PENDIENTE, null);
      escribirJson(CLAVE_ID_AVISO, { id: r.visible, sugerencias: r.sugerencias });
      try { window.dispatchEvent(new CustomEvent(NEURON_EVENT)); } catch { /* sin window */ }
    }
    return r;
  } finally {
    confirmandoId = false;
  }
}

/**
 * El ID por defecto de un aparato nuevo nace ya único: se reserva el propuesto (base legible + sufijo) y, si
 * está ocupado, el primero libre de sus sugerencias. Solo si la persona aún no eligió ninguno. Nunca lanza.
 */
export async function asegurarIdUnicoEsteAparato(): Promise<void> {
  try {
    if (limpiarIdAparato(window.localStorage.getItem(CLAVE_ID_UNICO_APARATO) ?? "")) return;
    const propuesto = idUnicoEsteAparato();
    if (!propuesto) return;
    const r = await guardarIdUnicoEsteAparato(propuesto);
    if (r.estado !== "ocupado") return;
    for (const s of r.sugerencias.length ? r.sugerencias : sugerenciasId(propuesto, { semilla: neuronDeviceSyncId() })) {
      if ((await guardarIdUnicoEsteAparato(s)).estado !== "ocupado") return;
    }
  } catch { /* sin almacenamiento o sin red */ }
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => { if (idPendienteEsteAparato()) void confirmarIdPendienteEsteAparato(); });
}

/** Renombra ESTE aparato (no la neurona): se guarda aquí y en su entrada de la fila. */
export async function renombrarEsteAparato(nombre: string): Promise<boolean> {
  return actualizarPerfilEsteAparato({ nombre });
}

/**
 * ESTE aparato pasa a otra neurona: una existente (`destino`, que la persona eligió) o una nueva
 * (`destino` null; `nombreNueva` opcional). Deja una lápida en la fila que deja. NO borra nada: ni la
 * fila vieja, ni claves, historial o ajustes locales, ni la clave del aparato para el control entre
 * neuronas (`firma-aparato.ts`, ligada al aparato y no a la neurona). Nunca lanza.
 */
export async function cambiarNeuronaDeEsteAparato(destino: string | null, nombreNueva?: string): Promise<{ ok: boolean; anterior: string; nueva: string }> {
  const anterior = resolverAliasEsteMedio() || thisDeviceId();
  const nueva = destino && destino !== anterior ? destino : destino ? anterior : uuid();
  try {
    if (!anterior || !nueva) return { ok: false, anterior, nueva: anterior };
    if (nueva === anterior) return { ok: true, anterior, nueva };
    const r = adoptarNeurona(nueva);
    if (!r.ok) return { ok: false, anterior, nueva: anterior };
    if (!destino && nombreNueva?.trim()) {
      const prefs = readPrefs();
      prefs.names[nueva] = nombreNueva.trim();
      writePrefs(prefs);
    }
    // Lápida en la fila que deja (antes de soltar la ficha local: usa el aparato ya medido).
    await escribirMiEntrada(anterior, "lapida");
    neuronaLocal = null;
    cacheLista = null;
    identidadRevisada = null;
    try {
      (await import("@/lib/onboarding/primer-arranque")).marcarNeuronaConfigurada(nueva);
    } catch { /* sin onboarding */ }
    try {
      window.dispatchEvent(new CustomEvent("starseed:neurona-adoptada", { detail: { anterior, adoptada: nueva, motivo: destino ? "eleccion" : "nueva" } }));
      window.dispatchEvent(new CustomEvent(NEURON_EVENT));
    } catch { /* sin window */ }
    // La fila nueva nace (o se actualiza) con el siguiente latido, con mi entrada viva.
    void ensureThisNeuron();
    return { ok: true, anterior, nueva };
  } catch {
    return { ok: false, anterior, nueva: anterior };
  }
}

const TIPOS_NEURONA: readonly NeuronKind[] = ["desktop", "laptop", "mobile", "tablet", "server", "other"];

/** (NEU1107B) El icono guardado, solo si es un tipo conocido. Pura. */
export function iconoElegido(v: unknown): NeuronKind | null {
  return TIPOS_NEURONA.includes(v as NeuronKind) ? (v as NeuronKind) : null;
}

/** (NEU1107B) Fija el icono (tipo de aparato) de una neurona: en sus ajustes y en su fila. */
export function setNeuronKind(deviceId: string, kind: NeuronKind): void {
  const k = iconoElegido(kind);
  if (!deviceId || !k) return;
  setNeuronSettings(deviceId, { icono: k });
  if (neuronaLocal && neuronaLocal.id === deviceId) neuronaLocal = { ...neuronaLocal, kind: k };
  void upsertRemote({ id: deviceId, kind: k });
}

/** Ajustes de una neurona con los DEFAULTS aplicados (nunca lanza). */
export function settingsFor(deviceId: string): NeuronSettings {
  const prefs = readPrefs();
  return { ...DEFAULT_SETTINGS, ...(prefs.settings[deviceId] ?? {}) };
}

/**
 * Mezcla (merge no destructivo) un parche de ajustes de una neurona y lo
 * persiste en `starseed.neurons.prefs.v1` (viaja con la cuenta). `casaos`
 * también se mezcla en profundidad para no perder url/enabled.
 */
export function setNeuronSettings(deviceId: string, patch: Partial<NeuronSettings>): void {
  const prefs = readPrefs();
  const current = prefs.settings[deviceId] ?? {};
  prefs.settings[deviceId] = {
    ...current,
    ...patch,
    ...(patch.casaos ? { casaos: { ...(current.casaos ?? {}), ...patch.casaos } } : {}),
    ...(patch.astraura158 ? { astraura158: { ...(current.astraura158 ?? {}), ...patch.astraura158 } } : {}),
  };
  writePrefs(prefs);
}

/** ¿ESTE dispositivo acepta solicitudes de archivos? (FileRequestListener). */
export function allowsFileRequests(): boolean {
  const id = thisDeviceId();
  if (!id) return true;
  return settingsFor(id).fileRequests !== false;
}

/* ───────────────────── Registro remoto (Supabase) ───────────────────── */

/** Cuenta con sesión (sin red: `uidActual()` lee la sesión guardada). */
async function getOwner(): Promise<string | null> {
  try {
    return await uidActual();
  } catch { return null; }
}

/**
 * Funde la ficha remota de una neurona con la de ESTE medio (puro, exportado para pruebas):
 *  · rasgos del aparato: gana el valor definido más nuevo (los `undefined`/vacíos no pisan);
 *  · `name` + `nombreTs`: gana el nombre con timestamp más reciente (NEU1126A);
 *  · `medios`: unión por id, con el más reciente de cada uno (ver `fusionarMedios`);
 *  · (NEU1108A) `aparato`: un navegador nunca pisa la identidad que escribió la app nativa
 *    (`combinarAparato`); y la marca `fusionada` de la fila NUNCA la quita un medio (no la manda).
 *  · (NEU1115G) `aparatos`: cada aparato escribe SOLO su entrada; se funden por id (gana la más nueva, lápidas incluidas).
 */
export function combinarCapacidades(
  remotas: Record<string, unknown> | null | undefined,
  locales: NeuronCapabilities,
  ahora: number = Date.now(),
): NeuronCapabilities {
  const base: Record<string, unknown> = remotas && typeof remotas === "object" ? { ...remotas } : {};
  const remotasCapabilities = (remotas?.capabilities as Record<string, unknown> | undefined);
  
  // NEU1126A: fusión de nombre por timestamp (nombreTs en capabilities)
  const remotoNombreTs = typeof remotasCapabilities?.nombreTs === "number" ? remotasCapabilities.nombreTs : 0;
  const localNombreTs = typeof locales.nombreTs === "number" ? locales.nombreTs : 0;
  const remotoName = typeof remotasCapabilities?.name === "string" ? remotasCapabilities.name : 
    (typeof remotas?.name === "string" ? remotas.name : undefined);
  const localName = typeof locales.name === "string" ? locales.name : undefined;
  
  // NEU1126A: fusión por timestamp - si hay timestamps, gana el más reciente
  // Si no hay timestamps, gana el remoto (se propaga desde la base inicial)
  if (remotoNombreTs > 0 || localNombreTs > 0) {
    if (localNombreTs >= remotoNombreTs && localName) {
      base.name = localName;
      base.nombreTs = localNombreTs;
    } else if (remotoNombreTs > localNombreTs && remotoName) {
      base.name = remotoName;
      base.nombreTs = remotoNombreTs;
    }
  } else if (remotoName) {
    // Sin timestamps: gana el remoto (se propaga desde la base inicial)
    base.name = remotoName;
  }
  
  for (const [k, v] of Object.entries(locales)) {
    if (k === "medios" || k === "aparato" || k === "aparatos" || k === "fusionada" || k === "name" || k === "nombreTs") continue;
    if (v === undefined || v === null || v === "") continue;
    base[k] = v;
  }
  const aparato = combinarAparato(remotas?.aparato, locales.aparato ?? null);
  if (aparato) base.aparato = aparato;
  // (NEU1115G) Cada aparato escribe SOLO su entrada; se funden por id (gana la más nueva, lápidas incluidas).
  const aparatos = fusionarAparatos(remotas?.aparatos, locales.aparatos ?? null);
  if (Object.keys(aparatos).length) base.aparatos = aparatos;
  const medios = fusionarMedios(
    (remotas?.medios as Record<string, RegistroMedio> | undefined) ?? null,
    locales.medios ?? {},
    ahora,
  );
  if (Object.keys(medios).length) base.medios = medios;
  return base as unknown as NeuronCapabilities;
}

/** Sube (upsert) la fila de la neurona. Devuelve el fallo de la consulta, si lo hubo. Nunca lanza. */
async function upsertRemote(patch: Partial<Neuron> & { id: string }): Promise<FalloConsulta | null> {
  const owner = await getOwner();
  if (!owner || !patch.id) return null;
  try {
    const supabase = createClient();
    // (2026-10-09) Varios medios del MISMO aparato comparten la fila: la ficha nueva se FUNDE con
    // la que hay (los medios de los demás no se pierden; un medio que no ve la memoria o el nombre
    // de máquina no borra lo que otro sí vio). Una lectura cada 30 min por medio.
    if (patch.capabilities) {
      // (NEU1108A) Sin poder leer la ficha de la fila NO se sube la propia: el upsert sustituye el jsonb
      // entero y borraría la marca `fusionada` y la identidad del aparato que escribió otro medio. El
      // latido siguiente (o el ligero, si la fila no existe) lo vuelve a intentar.
      try {
        const actual = await supabase.from("neuron_devices").select("capabilities").eq("id", patch.id).maybeSingle();
        const falloLectura = falloDe(actual as { error?: unknown; status?: number });
        if (falloLectura) return falloLectura;
        const fila = (actual as { data?: { capabilities?: Record<string, unknown> } | null }).data ?? null;
        if (!fila && patch.isThisDevice) {
          // (NEU1108A) La fila de ESTE medio aún no existe: antes de crearla, ¿es un aparato que ya
          // tiene neurona? (reinstalación, origen nuevo 127.0.0.1…). Si adopta otra, sube esa ficha.
          const idFinal = await asegurarIdentidadAlArrancar(patch.capabilities.aparato ?? null);
          if (idFinal && idFinal !== patch.id) {
            const nueva = await construirNeuronaLocal(idFinal);
            neuronaLocal = nueva;
            neuronaLocalEn = Date.now();
            return await upsertRemote(nueva);
          }
        }
        patch = { ...patch, capabilities: combinarCapacidades(fila?.capabilities ?? null, patch.capabilities) };
      } catch (e) {
        return { message: e instanceof Error ? e.message : "sin lectura de la ficha" };
      }
    }
    const res = await supabase.from("neuron_devices").upsert(
      {
        id: patch.id,
        owner,
        ...(patch.name ? { name: patch.name } : {}),
        ...(patch.kind ? { kind: patch.kind } : {}),
        ...(patch.capabilities ? { capabilities: patch.capabilities } : {}),
        ...(patch.permissions ? { permissions: patch.permissions } : {}),
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "id" },
    );
    const fallo = falloDe(res as { error?: unknown; status?: number });
    // Un cambio de nombre/permisos/ficha debe verse ya en la lista de esta pestaña.
    if (!fallo && (patch.name || patch.kind || patch.capabilities || patch.permissions)) invalidarListaNeuronas();
    return fallo;
  } catch (e) {
    return { message: e instanceof Error ? e.message : "sin red" };
  }
}

/* ── Latido (contrato «consumo») ─────────────────────────────────────────── */

let neuronaLocal: Neuron | null = null;
/** Cuándo se midió `neuronaLocal` (para no repetir las sondas locales en el primer latido). */
let neuronaLocalEn = 0;
let neuronaLocalEnVuelo: Promise<Neuron | null> | null = null;
let latido: BucleFondo | null = null;
let latidosDesdeFicha = 0;
/** LLA1112B: la última subida de la ficha falló (sin red al arrancar, lectura fallida): se repite en el SIGUIENTE latido, no 6 después. */
let fichaPendiente = false;
/** Última capacidad de Blender leída de la ruta local (null si no hay Blender). */
let capacidadesBlender: NeuronCapabilities["blender"] | null = null;
const CLAVES_BLENDER = ["v", "instalado", "version", "hash", "serie", "perfil", "motores", "gpu", "hilos", "ramGB", "ramLibreGB", "formatos", "visto"] as const;

/** Pide la capacidad a la ruta local; en otra neurona da 404 y se ignora. Nunca lanza. */
async function refrescarCapacidadesBlender(): Promise<void> {
  try {
    const respuesta = await fetch("/api/3d/trabajos?capacidades=1", { cache: "no-store" });
    if (!respuesta.ok) return;
    const { capacidades } = (await respuesta.json()) as { capacidades?: unknown };
    const c = capacidades as Record<string, unknown> | null;
    if (!c || c.v !== 1 || typeof c.instalado !== "boolean") { capacidadesBlender = null; return; }
    // Solo las claves del contrato §2: ninguna ruta ni dato de más.
    capacidadesBlender = Object.fromEntries(CLAVES_BLENDER.filter((k) => k in c).map((k) => [k, c[k]])) as NeuronCapabilities["blender"];
  } catch { /* sin ruta local o sin red: se conserva lo último leído */ }
}

/** (INT1222-I) Lo último que dijo el lado de Node de sus antenas. En la web no hay: se pregunta una vez y se deja. */
let antenasNodo: NeuronCapabilities["antenas"] | null = null;
let antenasSinLector = false;
async function refrescarAntenas(): Promise<void> {
  if (antenasSinLector) return;
  try {
    const { leerAntenasDeEsteNodo } = await import("@/lib/malla/internet-gratuito/avisos-antenas");
    antenasNodo = await leerAntenasDeEsteNodo();
    antenasSinLector = !antenasNodo;
  } catch { /* se reintenta con la próxima ficha */ }
}

/** Construye la ficha local de ESTE dispositivo (sondas locales, sin Supabase). */
async function construirNeuronaLocal(id: string): Promise<Neuron> {
  const { kind: detectado } = detectPlatform();
  // (NEU1107B) El icono elegido por la persona manda sobre el detectado.
  const kind = iconoElegido(settingsFor(id).icono) ?? detectado;
  const capabilities = await detectCapabilities();
  // AUTO-ENLACE HERMES (Adenda 71-bis; HONESTO desde Adenda 118): solo se marca
  // el bridge Hermes cuando hay un endpoint REAL configurado por env
  // (NEXT_PUBLIC_HERMIONE_WS). Antes se fijaba en TODA neurona apuntando a un
  // `ws://localhost:8787` que casi nunca existe, declarando «Hermes instalado»
  // en falso y haciendo que los consumidores del bridge intentaran conectar a la
  // nada. El enlace explícito iniciado por el usuario sigue en linkHermesToNeuron().
  const hermesWs = process.env.NEXT_PUBLIC_HERMIONE_WS;
  if (hermesWs) {
    capabilities.bridge = {
      mode: "external-hermes",
      hermesWs,
      servesPersonalities: ["hermione"],
      autoLinked: true,
    };
    capabilities.hermesInstalled = true;
  }
  // Este medio, al día, dentro de la lista de medios de la neurona (2026-10-09).
  try {
    const m = describirMedio();
    if (m.id) {
      const { id: mid, ...registro } = m;
      capabilities.medios = { [mid]: { ...registro, visto: new Date().toISOString() } };
    }
  } catch { /* sin medio */ }
  // Taller 3D (G3D1011D): las capacidades del taller viajan con la ficha que ya se sube al
  // arrancar y cada `LATIDOS_POR_FICHA` latidos — es «una vez al arrancar y cuando el hierro cambia».
  try {
    capabilities.taller3d = capacidadesParaRegistro(hierroDeCapacidades(capabilities));
  } catch { /* sin taller */ }
  // Blender (BLD1025G): mismo ritmo que el taller (arranque y cada `LATIDOS_POR_FICHA`
  // latidos). El refresco va sin `await`: nunca frena ni tumba el latido.
  void refrescarCapacidadesBlender();
  if (capacidadesBlender) capabilities.blender = capacidadesBlender;
  void refrescarAntenas();
  if (antenasNodo) capabilities.antenas = antenasNodo;
  // (NEU1108A) Identidad del aparato (lo que dice la app nativa + huella): viaja con la ficha, así que
  // se escribe al registrarse y cada `LATIDOS_POR_FICHA` latidos. Nunca frena la ficha si falla.
  try {
    const aparato = await aparatoDeEsteMedio(capabilities);
    if (aparato) capabilities.aparato = aparato;
  } catch { /* sin bloque del aparato */ }
  // (NEU1115G) Mi entrada en la lista de aparatos de esta neurona: id propio estable, ID único, color, huella y estado de sync.
  try {
    const sync = neuronDeviceSyncId();
    if (sync) {
      capabilities.aparatos = {
        [sync]: entradaViva(
          {
            nombre: nombreEsteAparato() || undefined,
            idUnico: idUnicoEsteAparato() || undefined,
            color: colorEsteAparato() || undefined,
            huella: capabilities.aparato?.huella ?? undefined,
            syncEstado: fichaPendiente ? "pendiente" : "activa",
            medio: capabilities.aparato?.medio,
            so: capabilities.aparato?.so ?? capabilities.platform,
            equipo: capabilities.aparato?.equipo,
          },
          Date.now(),
        ),
      };
    }
  } catch { /* sin lista de aparatos */ }
  const prefs = readPrefs();
  const name = prefs.names[id] || defaultName(capabilities, kind);
  const perms = permissionsFor(id);
  perms.sync = true;
  return {
    id, name, kind, capabilities,
    permissions: perms,
    isThisDevice: true, online: true,
  };
}

/** El latido ligero de siempre en Supabase: mueve `last_seen_at` y dice si la fila existe. Nunca lanza. */
async function latidoLigeroSupabase(id: string): Promise<{ fallo: FalloConsulta | null; existe: boolean }> {
  try {
    const res = await createClient()
      .from("neuron_devices")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", id)
      .select("id");
    const fallo = falloDe(res as { error?: unknown; status?: number });
    if (fallo) return { fallo, existe: false };
    const filas = (res as { data?: unknown[] | null }).data;
    return { fallo: null, existe: Array.isArray(filas) && filas.length > 0 };
  } catch (e) {
    return { fallo: { message: e instanceof Error ? e.message : "sin red" }, existe: false };
  }
}

/**
 * Una vuelta del latido: la PRIMERA (y una de cada `LATIDOS_POR_FICHA`) sube la ficha
 * completa con las capacidades recién medidas; el resto solo `last_seen_at`.
 */
async function latirUnaVez(idInicial: string): Promise<{ fallo: FalloConsulta | null }> {
  // ¿Fusionaron esta neurona con otra desde otro medio? Se adopta antes de latir (si no, el
  // latido volvería a crear la fila borrada y el duplicado reaparecería).
  const id = resolverAliasEsteMedio() || idInicial;
  if (latidosDesdeFicha % LATIDOS_POR_FICHA === 0 || fichaPendiente) {
    const reciente = neuronaLocal && neuronaLocal.id === id && Date.now() - neuronaLocalEn < 60_000;
    const fresca = reciente && neuronaLocal ? neuronaLocal : await construirNeuronaLocal(id);
    neuronaLocal = fresca;
    neuronaLocalEn = Date.now();
    latidosDesdeFicha += 1;
    const falloFicha = await upsertRemote(fresca);
    fichaPendiente = !!falloFicha; // LLA1112B
    // (NEU1128B) Un aparato nuevo estrena un ID que ya nace único en la red (una sola vez; si la persona ya eligió, no hace nada).
    if (!falloFicha && !idUnicoAsegurado) {
      idUnicoAsegurado = true;
      void asegurarIdUnicoEsteAparato();
    }
    return { fallo: falloFicha };
  }
  latidosDesdeFicha += 1;
  // Latido ligero: ACTUALIZA la hora de la fila; nunca crea una fila vacía (así nacían las
  // neuronas «fantasma» sin nombre ni capacidades). Si la fila no existe, sube la ficha entera.
  const owner = await getOwner();
  if (!owner) return { fallo: null };
  // (PDA1012 · fase 2) El latido ligero va a la PUERTA del A1 (no cuesta Supabase; la puerta replica
  // `last_seen_at` por lotes). Si no responde, el de siempre en Supabase. Un «no» de la puerta no
  // es un permiso que saltarse (es la fila de esta misma cuenta): también se late en Supabase.
  let medio: string | undefined;
  try {
    medio = describirMedio().tipo || undefined;
  } catch { /* sin medio */ }
  const porPuerta = await latirNeuronaPorPuerta({ neurona: id, ...(medio ? { medio } : {}) }, () => latidoLigeroSupabase(id));
  if (porPuerta.via === "puerta" || porPuerta.via === "cola") return { fallo: null };
  const ligero = porPuerta.respaldo ?? (await latidoLigeroSupabase(id));
  if (ligero.fallo) return { fallo: ligero.fallo };
  if (ligero.existe) return { fallo: null };
  const idVigente = resolverAliasEsteMedio() || id;
  const ficha = neuronaLocal && neuronaLocal.id === idVigente ? neuronaLocal : await construirNeuronaLocal(idVigente);
  neuronaLocal = ficha;
  neuronaLocalEn = Date.now();
  return { fallo: await upsertRemote(ficha) };
}

/**
 * Si el id de neurona de ESTE medio fue fusionado con otro (registro sincronizado de la cuenta),
 * lo adopta ya y devuelve el id vigente; si no, devuelve el actual. Nunca lanza.
 */
function aliasEsDeEsteAparato(actual: string, vigente: string): boolean {
  try {
    const hecho = leerFusiones().alias[actual];
    const sync = neuronDeviceSyncId();
    if (hecho?.por && sync && hecho.por === sync) return true;
    const filas = (cacheLista ?? ultimaListaBuena)?.filas as Array<{ id?: string; capabilities?: unknown }> | undefined;
    const destino = filas?.find((f) => f.id === vigente);
    const yo = neuronaLocal?.capabilities.aparato ?? null;
    if (!destino || !yo) return false;
    return compararAparatos(yo, leerAparato(destino.capabilities)).parecido === "mismo";
  } catch {
    return false;
  }
}

export function resolverAliasEsteMedio(): string {
  try {
    const actual = thisDeviceId();
    if (!actual) return "";
    const vigente = neuronaVigente(actual);
    if (vigente && vigente !== actual) {
      // (NEU1115G) Un alias sincronizado NO mueve a este aparato a otra neurona por sí solo: solo si la
      // fusión la hizo este mismo origen, o si la fila destino es de este mismo aparato. Si no, un móvil
      // acababa en la neurona de la tableta porque otro aparato había fusionado su id antiguo.
      if (!aliasEsDeEsteAparato(actual, vigente)) return actual;
      const r = adoptarNeurona(vigente);
      if (r.ok) {
        neuronaLocal = null;
        cacheLista = null;
        try {
          window.dispatchEvent(new CustomEvent("starseed:neurona-adoptada", { detail: { anterior: actual, adoptada: vigente, motivo: "fusion" } }));
          window.dispatchEvent(new CustomEvent(NEURON_EVENT));
        } catch { /* */ }
        return vigente;
      }
    }
    return actual;
  } catch {
    return "";
  }
}

/** `${owner}:${id}` ya revisado en esta sesión por `asegurarIdentidadAlArrancar` (no se vuelve a mirar). */
let identidadRevisada: string | null = null;
let identidadEnVuelo: Promise<string> | null = null;

/**
 * (NEU1108A · architecture/neurona-bienvenida.md §2.2) Antes de que ESTE medio cree su fila en
 * `neuron_devices`: ¿es un aparato que ya tiene neurona? Con una prueba fuerte e inequívoca (la pista de
 * la migración —escritorio o Android—, la misma huella del aparato o el mismo equipo y sistema en una
 * sola neurona) adopta su id en silencio, como «Usar su configuración», y no nace ninguna fila nueva. Si
 * no está claro, no toca nada (la ventana «Esta neurona» lo pregunta). Una lectura de la lista por
 * sesión, que además deja la caché de `listNeurons()` llena. Devuelve el id vigente. Nunca lanza.
 */
export async function asegurarIdentidadAlArrancar(aparatoConocido?: AparatoRegistro | null): Promise<string> {
  if (typeof window === "undefined") return "";
  const id = resolverAliasEsteMedio() || thisDeviceId();
  if (!id) return id;
  const owner = await getOwner();
  if (!owner) return id;
  if (identidadRevisada === `${owner}:${id}`) return id;
  if (identidadEnVuelo) return identidadEnVuelo;
  identidadEnVuelo = (async () => {
    try {
      const pista = await traerPistaNativa();
      const idAnterior = pista && pista !== id ? pista : null;
      const aparato = aparatoConocido ?? neuronaLocal?.capabilities.aparato ?? (await aparatoDeEsteMedio(neuronaLocal?.capabilities ?? {}));
      // Sin pista ni identidad del aparato (un navegador) no hay prueba fuerte posible: ni se mira la lista.
      if (!idAnterior && !esAparatoRico(aparato)) {
        identidadRevisada = `${owner}:${id}`;
        return id;
      }
      const { filas } = await leerFilasNeuronas();
      if (!filas) return id; // sin lista no se decide nada: se vuelve a mirar en la próxima vuelta
      cacheLista = { owner, en: Date.now(), filas };
      ultimaListaBuena = cacheLista;
      identidadRevisada = `${owner}:${id}`;
      if (filas.some((f) => String((f as { id?: unknown }).id ?? "") === id)) return id;
      const d = decidirAdopcionArranque({
        yoId: id,
        aparato,
        filas: filas as Array<{ id: string; capabilities?: unknown; last_seen_at?: string | null }>,
        idAnterior,
        alias: leerFusiones().alias,
        ahora: Date.now(),
      });
      if (!d.adoptar || d.adoptar === id) return id;
      const r = adoptarNeurona(d.adoptar);
      if (!r.ok) return id;
      identidadRevisada = `${owner}:${d.adoptar}`;
      neuronaLocal = null;
      try {
        // Esa neurona ya estaba configurada: no se vuelve a preguntar como «Neurona nueva».
        (await import("@/lib/onboarding/primer-arranque")).marcarNeuronaConfigurada(d.adoptar);
      } catch { /* sin onboarding: no pasa nada */ }
      try {
        window.dispatchEvent(
          new CustomEvent("starseed:neurona-adoptada", { detail: { anterior: id, adoptada: d.adoptar, motivo: `arranque:${d.motivo}` } }),
        );
        window.dispatchEvent(new CustomEvent(NEURON_EVENT));
      } catch { /* sin window */ }
      return d.adoptar;
    } catch {
      return id;
    } finally {
      identidadEnVuelo = null;
    }
  })();
  return identidadEnVuelo;
}

/** Solo pruebas: para el latido y olvida la ficha local (cada prueba empieza de cero). */
export function _detenerLatidoParaPruebas(): void {
  latido?.detener();
  latido = null;
  latidosDesdeFicha = 0;
  fichaPendiente = false;
  identidadRevisada = null;
  identidadEnVuelo = null;
  neuronaLocal = null;
  neuronaLocalEn = 0;
  neuronaLocalEnVuelo = null;
  cacheLista = null;
  listaParada = false;
  listaAvisada = false;
  ultimaListaBuena = null;
  vivasCache = null;
  vivasEnVuelo = null;
}

/**
 * Registra ESTE dispositivo como neurona y arranca el latido. Idempotente y barato: la
 * primera llamada mide las capacidades (sondas locales) y arranca el bucle; las siguientes
 * devuelven la ficha ya medida SIN tocar la red. El registro remoto lo hace el latido, solo
 * en la pestaña líder, cada `HEARTBEAT_MS`, y nunca con el dispositivo oculto (ver
 * `bucle-fondo.ts`). Un 400/404 (tabla o columna ausente) lo para hasta recargar. Nunca lanza.
 */
export async function ensureThisNeuron(): Promise<Neuron | null> {
  if (typeof window === "undefined") return null;
  const id = resolverAliasEsteMedio() || thisDeviceId();
  if (!id) return null;
  if (neuronaLocal && neuronaLocal.id === id) return neuronaLocal;
  if (!neuronaLocalEnVuelo) {
    neuronaLocalEnVuelo = construirNeuronaLocal(id)
      .then((n) => {
        neuronaLocal = n;
        neuronaLocalEn = Date.now();
        return n;
      })
      .catch(() => null)
      .finally(() => {
        neuronaLocalEnVuelo = null;
      });
  }
  const neuron = await neuronaLocalEnVuelo;
  if (!latido) {
    latido = crearBucle({
      nombre: "neuronas · latido",
      consulta: "upsert neuron_devices (last_seen_at)",
      intervaloMs: HEARTBEAT_MS,
      // El id se relee en cada vuelta: una adopción o fusión lo cambia sin recargar.
      tarea: () => latirUnaVez(thisDeviceId() || id),
    });
    latido.iniciar();
  }
  return neuron ?? neuronaLocal;
}

/**
 * linkHermesToNeuron — AUTO-VINCULACIÓN Hermes↔OS (Adenda 71-bis · 2026-07-17).
 *
 * El OS DETECTA cada neurona conectada (online en `neuron_devices`) y OFRECE /
 * INSTALA la sincronización con Hermes automáticamente: marca el bridge Hermes
 * en sus capacidades y vincula permisos completos (`sync`) para que los chats
 * de Hermione en el OS se sincronicen con los mensajes de Hermes en CUALQUIER
 * dispositivo de la cuenta, en ambos sentidos, sin configuración manual.
 *
 * Usa el cliente autenticado (RLS owner) → la neurona debe pertenecer a la
 * cuenta. Nunca lanza.
 */
export async function linkHermesToNeuron(neuronId: string): Promise<boolean> {
  if (!neuronId) return false;
  try {
    const supabase = createClient();
    const { data: row } = await supabase
      .from("neuron_devices")
      .select("capabilities, permissions")
      .eq("id", neuronId)
      .maybeSingle();
    const caps = (row?.capabilities as Record<string, any>) || {};
    caps.bridge = {
      mode: "external-hermes",
      hermesWs: process.env.NEXT_PUBLIC_HERMIONE_WS || "ws://localhost:8787",
      servesPersonalities: ["hermione"],
      autoLinked: true,
    };
    caps.hermesInstalled = true;
    const perms = (row?.permissions as Record<string, any>) || {};
    perms.sync = true;
    await supabase
      .from("neuron_devices")
      .update({ capabilities: caps, permissions: perms, last_seen_at: new Date().toISOString() })
      .eq("id", neuronId);
    invalidarListaNeuronas();
    return true;
  } catch {
    return false;
  }
}

/** ¿Esta neurona tiene el bridge Hermes vinculado? (para ofrecer/ocultar botón). */
export function isHermesLinked(capabilities?: Record<string, any> | null): boolean {
  const b = capabilities?.bridge;
  return !!b && (b.mode === "external-hermes" || capabilities?.hermesInstalled === true);
}

/**
 * ¿Esta neurona sincroniza los chats de Hermione? (Adenda 74). PREDETERMINADO:
 * activo cuando tiene Hermes; solo se apaga si el usuario lo puso en false.
 */
export function neuronHermioneSyncEnabled(capabilities?: Record<string, any> | null): boolean {
  return capabilities?.hermioneSync !== false;
}

/**
 * Activa/desactiva la sincronización de chats de Hermione EN ESTA NEURONA.
 * Persiste en `neuron_devices.capabilities.hermioneSync` (update jsonb, sin DDL).
 * Cliente autenticado (RLS owner). Nunca lanza.
 */
export async function setNeuronHermioneSync(neuronId: string, on: boolean): Promise<boolean> {
  if (!neuronId) return false;
  try {
    const supabase = createClient();
    const { data: row } = await supabase
      .from("neuron_devices")
      .select("capabilities")
      .eq("id", neuronId)
      .maybeSingle();
    const caps = (row?.capabilities as Record<string, any>) || {};
    caps.hermioneSync = on;
    const { error } = await supabase
      .from("neuron_devices")
      .update({ capabilities: caps, last_seen_at: new Date().toISOString() })
      .eq("id", neuronId);
    if (!error) invalidarListaNeuronas();
    if (!error && typeof window !== "undefined") {
      try { window.dispatchEvent(new Event(NEURON_EVENT)); } catch { /* */ }
    }
    return !error;
  } catch {
    return false;
  }
}

/* ── (OFF1108A) Copia local de la lista para arrancar sin internet ─────────── */

function guardarNeuronasSinRed(owner: string, filas: Array<Record<string, unknown>>): void {
  void import("@/lib/sin-internet/instantanea-cuenta").then((m) => m.guardarNeuronas(owner, filas)).catch(() => undefined);
}

async function leerNeuronasSinRed(owner: string): Promise<Array<Record<string, unknown>> | null> {
  try {
    return await (await import("@/lib/sin-internet/instantanea-cuenta")).leerNeuronas(owner);
  } catch {
    return null;
  }
}

/* ── Caché compartida de la lista (contrato «consumo») ───────────────────── */

interface CacheLista {
  owner: string;
  en: number;
  filas: Array<Record<string, unknown>>;
}
let cacheLista: CacheLista | null = null;
/**
 * (2026-10-09) Última lista leída con éxito, que `invalidarListaNeuronas()` NO borra: si justo
 * después de una mutación la lectura falla (red, cerrojo de sesión ocupado), se enseña esta —con
 * las neuronas ya fusionadas fuera— en vez de quedarse solo con «este dispositivo».
 */
let ultimaListaBuena: CacheLista | null = null;
let listaEnVuelo: Promise<{ filas: Array<Record<string, unknown>> | null; fallo: FalloConsulta | null }> | null = null;
/** La lectura de `neuron_devices` devolvió 400/404: no se vuelve a pedir hasta recargar. */
let listaParada = false;
let listaAvisada = false;

/** Olvida la caché: la próxima `listNeurons()` vuelve a leer (tras una mutación propia). */
export function invalidarListaNeuronas(): void {
  cacheLista = null;
}

/* ── Vida de las neuronas por la puerta del A1 (PDA1012 · fase 2) ─────────── */

/** La vida que dio la puerta se reutiliza 60 s entre las superficies que piden la lista a la vez. */
const VIVAS_CACHE_MS = 60_000;
let vivasCache: { owner: string; en: number; vivas: Map<string, string> | null } | null = null;
let vivasEnVuelo: Promise<Map<string, string> | null> | null = null;

/**
 * `{id → visto}` de la puerta para esta cuenta, o `null` si la puerta no está/no responde. No
 * cuesta Supabase, así que se pide también con el freno puesto; con la pestaña oculta, lo último.
 */
async function vidaPorPuerta(owner: string, fresco: boolean): Promise<Map<string, string> | null> {
  const previa = vivasCache && vivasCache.owner === owner ? vivasCache : null;
  if (previa && !fresco && (Date.now() - previa.en < VIVAS_CACHE_MS || pestanaOculta())) return previa.vivas;
  if (!vivasEnVuelo) {
    vivasEnVuelo = vivasDeLaPuerta().finally(() => {
      vivasEnVuelo = null;
    });
  }
  const vivas = await vivasEnVuelo;
  vivasCache = { owner, en: Date.now(), vivas };
  return vivas;
}

function pestanaOculta(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

/** Lee `neuron_devices` (una sola petición en vuelo aunque la pidan 5 superficies a la vez). */
async function leerFilasNeuronas(): Promise<{ filas: Array<Record<string, unknown>> | null; fallo: FalloConsulta | null }> {
  if (!listaEnVuelo) {
    listaEnVuelo = (async () => {
      try {
        const supabase = createClient();
        const res = await supabase
          .from("neuron_devices")
          .select("id, name, kind, capabilities, permissions, last_seen_at, created_at")
          .order("last_seen_at", { ascending: false });
        const fallo = falloDe(res as { error?: unknown; status?: number });
        if (fallo || !Array.isArray(res.data)) return { filas: null, fallo };
        return { filas: res.data as Array<Record<string, unknown>>, fallo: null };
      } catch (e) {
        return { filas: null, fallo: { message: e instanceof Error ? e.message : "sin red" } };
      } finally {
        listaEnVuelo = null;
      }
    })();
  }
  return listaEnVuelo;
}

/**
 * Lista TODAS las neuronas de la cuenta (esta primero). Nunca lanza.
 *
 * (2026-09-29) Comparte una caché de `LISTA_CACHE_MS` entre todos sus llamadores (malla,
 * widgets, paneles); con la pestaña oculta o el freno remoto activo devuelve lo último que
 * tenga sin tocar la red. `{ fresco: true }` fuerza la lectura (botón «Actualizar»).
 */
export async function listNeurons(opts?: { fresco?: boolean }): Promise<Neuron[]> {
  const meId = thisDeviceId();
  const local = await ensureThisNeuron();
  const owner = await getOwner();
  if (!owner) return local ? [local] : [];
  try {
    let filas: Array<Record<string, unknown>> | null = null;
    // (PDA1012) Primero la VIDA por la puerta del A1; si la da, el REGISTRO de Supabase (nombres,
    // capacidades) solo se relee cada 30 min en vez de cada 5: lo que cambia a menudo es la vida.
    const vivas = await vidaPorPuerta(owner, !!opts?.fresco);
    const cache = cacheLista && cacheLista.owner === owner ? cacheLista : null;
    const vidaCache = vivas ? LISTA_REGISTRO_CON_PUERTA_MS : LISTA_CACHE_MS;
    const vigente = cache && Date.now() - cache.en < vidaCache;
    let frenado = false;
    try {
      frenado = frenoActivo();
    } catch {
      frenado = false;
    }
    // Se lee de la red solo si se puede (sin freno ni parada) y hace falta: no hay caché, se
    // pidió fresca, o caducó con la pestaña a la vista. Si no, lo último que haya.
    const puedeLeer = !frenado && !listaParada;
    const hayQueLeer = !cache || !!opts?.fresco || (!vigente && !pestanaOculta());
    if (!puedeLeer || !hayQueLeer) {
      filas = cache?.filas ?? (ultimaListaBuena?.owner === owner ? ultimaListaBuena.filas : null);
    } else {
      const { filas: leidas, fallo } = await leerFilasNeuronas();
      if (fallo && (fallo.status === 400 || fallo.status === 404)) {
        listaParada = true;
        if (!listaAvisada) {
          listaAvisada = true;
          console.warn(
            `[consumo] neuronas · lista: «select neuron_devices» responde HTTP ${fallo.status}` +
              `${fallo.code ? ` · ${fallo.code}` : ""}${fallo.message ? ` (${fallo.message})` : ""}. ` +
              "No se vuelve a pedir hasta recargar la página.",
          );
        }
      }
      if (leidas) {
        cacheLista = { owner, en: Date.now(), filas: leidas };
        ultimaListaBuena = cacheLista;
        // (OFF1108A) Copia en el aparato para arrancar sin internet (no espera, no estorba).
        guardarNeuronasSinRed(owner, leidas);
      }
      filas = leidas ?? cache?.filas ?? (ultimaListaBuena?.owner === owner ? ultimaListaBuena.filas : null);
    }
    // (OFF1108A) Arranque en frío sin red: ni caché en memoria ni lectura posible → la instantánea de la cuenta.
    // Antes aquí solo salía «este dispositivo» y las demás neuronas (la Mac) desaparecían sin internet.
    if (!filas) {
      filas = await leerNeuronasSinRed(owner);
      if (filas) {
        cacheLista = null;
        ultimaListaBuena = { owner, en: 0, filas };
      }
    }
    if (!filas) return local ? [local] : [];
    // (NEU1107B) Una fila conservada con la marca de fusión es la de ESTE medio y el alias aún no llegó
    // (otra neurona fusionó sin internet de por medio): se apunta el alias aquí y se adopta ya.
    try {
      const propia = filas.find((row) => String((row as { id?: unknown }).id ?? "") === meId);
      const destino = propia ? fusionadaEn((propia as { capabilities?: unknown }).capabilities) : null;
      if (destino && destino !== meId && neuronaVigente(meId) === meId) {
        const reg = leerFusiones();
        reg.alias[meId] = { a: destino, ts: Date.now(), por: neuronDeviceSyncId() };
        escribirFusiones(reg);
        resolverAliasEsteMedio();
      }
    } catch { /* sin almacenamiento: la fila igual se salta abajo */ }
    // Las neuronas ya fusionadas en otra no se enseñan aunque vengan de una lista vieja: ni las del
    // alias ni las filas conservadas con la marca de fusión (NEU1107B).
    const data = fundirVivas(filas, vivas).filter((row) => {
      const id = String((row as { id?: unknown }).id ?? "");
      if (fusionadaEn((row as { capabilities?: unknown }).capabilities)) return false;
      try { return neuronaVigente(id) === id; } catch { return true; }
    });
    const prefs = readPrefs();
    const now = Date.now();
    const out = data.map((row: any): Neuron => {
      const rowId = String(row.id);
      // NEU1126A: reconciliación de nombre por timestamp
      // Remoto: capabilities.nombreTs + capabilities.name (o row.name)
      // Local pendiente: prefs.nombreTs[rowId] + prefs.names[rowId]
      const remotoTs = typeof row.capabilities?.nombreTs === "number" ? row.capabilities.nombreTs : 0;
      const remotoName = typeof row.capabilities?.name === "string" ? row.capabilities.name : 
        (typeof row.name === "string" ? row.name : undefined);
      const localTs = typeof (prefs as any).nombreTs?.[rowId] === "number" ? (prefs as any).nombreTs[rowId] : 0;
      const localName = prefs.names[rowId];
      
      let nombreFinal: string;
      if (remotoTs > 0 && remotoTs >= localTs && remotoName) {
        // Remoto más nuevo o igual (y existe): gana remoto, descartar local pendiente
        nombreFinal = remotoName;
        // Limpiar local pendiente si era más viejo
        if (localTs > 0 && localTs < remotoTs) {
          const prefs2 = readPrefs();
          if ((prefs2 as any).nombreTs?.[rowId] === localTs) {
            delete (prefs2 as any).nombreTs[rowId];
            delete prefs2.names[rowId];
            writePrefs(prefs2);
          }
        }
      } else if (localTs > 0 && localTs > remotoTs && localName) {
        // Local pendiente más nuevo: gana local (aún no confirmado por remoto)
        nombreFinal = localName;
      } else if (localName) {
        // Sin timestamps o empate sin remoto: local (comportamiento legacy)
        nombreFinal = localName;
      } else if (remotoName) {
        nombreFinal = remotoName;
      } else {
        nombreFinal = "Dispositivo";
      }
      
      return {
        id: rowId,
        name: nombreFinal,
        kind: (row.kind as NeuronKind) || "other",
        capabilities: row.capabilities ?? {},
        permissions: { ...DEFAULT_PERMISSIONS, ...(row.permissions ?? {}), ...(prefs.permissions[rowId] ?? {}) },
        last_seen_at: row.last_seen_at,
        created_at: row.created_at,
        online: row.last_seen_at ? now - Date.parse(row.last_seen_at) < ONLINE_WINDOW_MS : false,
        isThisDevice: rowId === meId,
      };
    });
    // Este dispositivo primero; luego online; luego por última conexión.
    return out.sort((a, b) =>
      Number(b.isThisDevice) - Number(a.isThisDevice) ||
      Number(b.online) - Number(a.online) ||
      Date.parse(b.last_seen_at ?? "0") - Date.parse(a.last_seen_at ?? "0"),
    );
  } catch {
    return local ? [local] : [];
  }
}

/** Elimina una neurona del registro (no borra nada en el dispositivo). */
export async function removeNeuron(id: string): Promise<boolean> {
  try {
    const supabase = createClient();
    const { error } = await supabase.from("neuron_devices").delete().eq("id", id);
    if (!error) invalidarListaNeuronas();
    return !error;
  } catch { return false; }
}

/** Resumen del enjambre para Aurora ("tienes 3 neuronas, 2 online…"). */
export function summarizeNeurons(list: Neuron[]): string {
  if (!list.length) return "Sin neuronas registradas todavía.";
  const online = list.filter((n) => n.online);
  const withAI = list.filter((n) => n.capabilities?.ollama || n.capabilities?.lmstudio || n.capabilities?.webgpu);
  return `${list.length} neurona${list.length === 1 ? "" : "s"} en tu cuenta · ${online.length} online · ${withAI.length} con IA local.`;
}
