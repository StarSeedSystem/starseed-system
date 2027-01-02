"use client";

/**
 * CEREBRO · MEMORIA — archivos .md y sus FUENTES/SERVIDORES (entradas y salidas).
 *
 * Cada cerebro administra un conjunto de ficheros markdown (soul.md, memory.md,
 * dream.md, skills.md, apis.md… extensible). Por cada fichero el usuario elige
 * DÓNDE se guarda/sincroniza (la "fuente"/servidor):
 *   - starseed  → servidor StarSeed (por defecto, respaldado por esta tabla).
 *   - gdrive    → Google Drive (integración del bot en /api/drive).
 *   - external  → servidor externo/personal configurable (se guarda el endpoint).
 *   - local     → equipo local actuando como servidor de cerebro (local_brain.py).
 *
 * Edición tipo Obsidian: editor markdown + lista de ficheros. Filosofía: paridad/
 * superioridad vs Obsidian — open-source, servidores personales configurables,
 * almacenamiento+sincronización seleccionables POR FICHERO.
 *
 * Persistencia: tabla `brain_memory_files` (owner, brain_id?, name, content,
 * source, server_config jsonb, meta jsonb, sync, updated_at) con RLS por owner y
 * realtime. Sigue el patrón de src/lib/brains/brains.ts y src/lib/senses/senses.ts.
 *
 * SSR-safe + defensivo: nunca lanza; cae a [] / null ante cualquier error.
 */

import { senalEsencial } from "@/lib/consumo/guardian";
import { createClient } from "@/utils/supabase/client";
// Cifrado opcional (CIF1224A): aquí, y solo aquí, se abre al leer y se cierra al escribir.
import {
  abrirMemoria,
  abrirMemorias,
  anotarEscritura,
  formaGuardada,
  formaGuardadaPorId,
  type MarcaCifrado,
} from "@/lib/cifrado/cerebros";
import {
  FileText,
  Sparkles,
  Moon,
  Wand2,
  Plug,
  type LucideIcon,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Tipos                                                               */
/* ------------------------------------------------------------------ */

/** Fuente/servidor donde vive y se sincroniza un fichero de memoria. */
export type MemorySource =
  | "starseed"
  | "gdrive"
  | "external"
  | "local"
  | "casaos"
  | "raven"
  | "skales"
  // (Adenda 67 · P4-6) Dos fuentes nuevas de memoria para los cerebros.
  // Ver MEMORY_SOURCES abajo: la primera es un CONECTOR REAL por endpoint;
  // la segunda es LOCAL/CLI y lo dice sin adornos.
  | "tencentdb"
  | "mempalace";

export interface MemoryFile {
  id: string;
  owner?: string;
  /** Cerebro al que pertenece (null = ficheros de cuenta / sin cerebro). */
  brain_id: string | null;
  name: string;
  content: string;
  source: MemorySource | string;
  /** Config del servidor/fuente: { endpoint, tokenRef, folderId, path, ... }. */
  server_config: Record<string, unknown>;
  /** { category, tags[], color, kind }. */
  meta: Record<string, unknown>;
  sync: boolean;
  updated_at?: string;
  created_at?: string;
  /** Solo si está cifrada. Con estado distinto de «abierto», `content` va vacío a propósito. */
  cifrado?: MarcaCifrado;
}

export interface MemorySourceDef {
  id: MemorySource;
  label: string;
  blurb: string;
  icon: string;
  /** ¿open-source / autoalojable? */
  oss: boolean;
  /** Campos del server_config que esta fuente necesita. */
  fields: { key: string; label: string; placeholder?: string }[];
}

/** Catálogo de fuentes (dónde se almacena/sincroniza cada fichero). */
export const MEMORY_SOURCES: MemorySourceDef[] = [
  {
    id: "starseed",
    label: "Servidor StarSeed",
    blurb:
      "Por defecto. El fichero vive en la red StarSeed (tabla con RLS y realtime). Tu propiedad, sincronizado.",
    icon: "✨",
    oss: true,
    fields: [],
  },
  {
    id: "gdrive",
    label: "Google Drive",
    blurb:
      "REAL (Ola 374): sincroniza el fichero con TU cuenta de Google Drive (OAuth propio del OS, no el bot externo) — se guarda en " +
      "«StarSeed/cerebros/<nombre del cerebro>» (o la carpeta que elijas) y se sincroniza al «Sincronizar ahora» del cerebro (gana el más reciente).",
    icon: "🟢",
    oss: false,
    fields: [
      { key: "folderId", label: "ID de folder de Drive (opcional)", placeholder: "se crea uno por defecto si se deja vacío" },
      { key: "fileId", label: "ID del archivo en Drive (se rellena al sincronizar)" },
    ],
  },
  {
    id: "external",
    label: "Servidor externo / personal",
    blurb:
      "Un servidor propio configurable (open-source, gratuito). Define el endpoint; tú controlas dónde se guardan tus memorias.",
    icon: "🛠️",
    oss: true,
    fields: [
      { key: "endpoint", label: "Endpoint del servidor", placeholder: "https://tu-servidor:8800/memory" },
      { key: "tokenRef", label: "Clave (nombre en la bóveda)", placeholder: "nunca el valor en claro" },
    ],
  },
  {
    id: "local",
    label: "Equipo local (este ordenador)",
    blurb:
      "Tu equipo actúa como servidor del cerebro (local_brain.py). Memorias locales, privadas y sincronizables.",
    icon: "💻",
    oss: true,
    fields: [
      { key: "endpoint", label: "URL local", placeholder: "http://localhost:8800/memory" },
      { key: "syncthingFolderId", label: "Folder Syncthing (opcional)" },
    ],
  },
  {
    id: "casaos",
    label: "CasaOS (neurona)",
    blurb:
      "El servidor casero CasaOS de una de tus neuronas guarda este fichero (Files/Nextcloud/Syncthing). Declara y prueba su URL en Cerebro → Neuronas.",
    icon: "🏠",
    oss: true,
    fields: [
      { key: "endpoint", label: "URL del CasaOS", placeholder: "http://192.168.1.50:80" },
      { key: "path", label: "Ruta/app de destino (opcional)", placeholder: "Files/starseed-memorias" },
    ],
  },
  // Adenda 63 §14: Raven y Skales como backends OPCIONALES de memoria/
  // inteligencia (misma pauta de conector por endpoint que CasaOS).
  {
    id: "raven",
    label: "Raven (memoria agéntica)",
    blurb:
      "Servidor open-source de memoria agéntica (EverMind-AI/Raven): este fichero se guarda/recupera como memoria de largo plazo del cerebro. Despliega Raven en una neurona propia y apunta aquí su endpoint.",
    icon: "🪶",
    oss: true,
    fields: [
      { key: "endpoint", label: "Endpoint de Raven", placeholder: "http://tu-neurona:8000" },
      { key: "tokenRef", label: "Clave (nombre en la bóveda, opcional)", placeholder: "nunca el valor en claro" },
      { key: "collection", label: "Colección/espacio (opcional)", placeholder: "cerebro-principal" },
    ],
  },
  {
    id: "skales",
    label: "Skales",
    blurb:
      "Backend/adaptador open-source (skalesapp/skales) de memoria e inteligencia para cerebros. Autoalojable; el fichero vive en tu servidor Skales y se sincroniza por endpoint.",
    icon: "🗂️",
    oss: true,
    fields: [
      { key: "endpoint", label: "Endpoint de Skales", placeholder: "http://tu-neurona:3000" },
      { key: "tokenRef", label: "Clave (nombre en la bóveda, opcional)", placeholder: "nunca el valor en claro" },
      { key: "space", label: "Espacio/folder (opcional)", placeholder: "memorias" },
    ],
  },
  /* ── Adenda 67 · P4-6 · Dos fuentes de memoria nuevas ──────────────────
   * IMPORTANTE, y la diferencia entre ellas es REAL, no cosmética:
   *   · TencentDB Agent Memory  → SÍ trae un Gateway HTTP (leído en su código:
   *     src/gateway/server.ts → /health · /recall · /capture · /search/memories
   *     · /search/conversations · /session/end · /seed). Es un CONECTOR de
   *     verdad: el OS lo llama y sincroniza. Cliente en
   *     src/lib/integrations/clients/tencentdb-memory.ts.
   *   · MemPalace              → NO tiene API HTTP. Es local-first: CLI +
   *     servidor MCP **por stdio** (verificado en su README y docker-compose:
   *     «The MCP server speaks JSON-RPC over stdio»). Desde el navegador NO se
   *     puede sincronizar con él. Se declara igualmente porque es una fuente de
   *     memoria REAL del usuario — pero se dice la verdad de qué puede y qué no.
   */
  {
    id: "tencentdb",
    label: "TencentDB Agent Memory (por capas)",
    blurb:
      "Memoria de largo plazo POR CAPAS para agentes (L0 conversación → L1 átomo → L2 escena → L3 persona) + memoria simbólica de corto plazo. 100% local por defecto (SQLite + sqlite-vec), sin APIs externas. Trae un Gateway HTTP propio: levántalo en tu neurona (Docker, puerto 8420), autoriza el origen del OS en su CORS y pega aquí su URL — el OS lo llama de verdad (/recall · /capture · /search/memories).",
    icon: "🧬",
    oss: true,
    fields: [
      { key: "endpoint", label: "Endpoint del Gateway", placeholder: "http://tu-neurona:8420" },
      { key: "tokenRef", label: "Clave (nombre en la bóveda, opcional)", placeholder: "TDAI_GATEWAY_API_KEY · nunca el valor en claro" },
      { key: "userId", label: "Id de usuario en la memoria (opcional)", placeholder: "starseed" },
      { key: "sessionId", label: "Id de sesión (opcional)", placeholder: "cerebro-principal" },
    ],
  },
  {
    id: "mempalace",
    label: "MemPalace (local · CLI y MCP)",
    blurb:
      "⚠️ HONESTIDAD: MemPalace es LOCAL-FIRST y NO expone API HTTP — su servidor MCP habla JSON-RPC por stdio (su propio docker-compose lo dice). El OS, desde el navegador, NO puede sincronizar con él. Declara aquí tu palacio para que Aurora sepa que tu memoria vive ahí y te guíe (`mempalace mine`, `mempalace search`, `mempalace wake-up`); la lectura/escritura real la hace tu agente local por MCP. Si TÚ has montado un puente HTTP delante, pega su URL en «Endpoint del puente» y entonces sí se sincroniza.",
    icon: "🏛️",
    oss: true,
    fields: [
      { key: "palacePath", label: "Ruta del palacio (en tu equipo)", placeholder: "~/.mempalace/palace" },
      { key: "wing", label: "Ala / proyecto (opcional)", placeholder: "starseed-os" },
      { key: "endpoint", label: "Endpoint del puente HTTP (solo si lo has montado tú)", placeholder: "vacío = sin sincronización desde el navegador" },
    ],
  },
];

export function memorySourceById(id: string): MemorySourceDef | undefined {
  return MEMORY_SOURCES.find((s) => s.id === id);
}

/** Iconos por nombre de fichero conocido (extensible). */
const FILE_ICONS: Record<string, LucideIcon> = {
  "soul.md": Sparkles,
  "memory.md": FileText,
  "dream.md": Moon,
  "skills.md": Wand2,
  "apis.md": Plug,
};

export function iconForFile(name: string): LucideIcon {
  return FILE_ICONS[name.toLowerCase()] ?? FileText;
}

/**
 * Ficheros base de un cerebro (se crean al inicializar). Cada uno con un
 * contenido semilla en español explicando su propósito dentro del programa del
 * cerebro. Son el "programa" que leen Astraura/Aurora.
 */
export interface SeedFileDef {
  name: string;
  blurb: string;
  content: string;
}

export const SEED_FILES: SeedFileDef[] = [
  {
    name: "soul.md",
    blurb: "Identidad, valores y reglas del cerebro (su 'alma').",
    content: `# soul.md — Alma del cerebro

Define QUIÉN es este cerebro: identidad, valores y reglas que rigen su comportamiento.
Este fichero es el programa raíz; las Habilidades (skills, plugins, claves, permisos,
agentes) se administran a partir de él.

## Identidad
- Nombre:
- Propósito:

## Valores
- Soberanía personal sobre los datos
- Transparencia y código abierto

## Reglas
- Sólo actúa con permiso explícito.
`,
  },
  {
    name: "memory.md",
    blurb: "Memoria de largo plazo: hechos, contexto y conocimiento.",
    content: `# memory.md — Memoria

Hechos, contexto y conocimiento persistente que el cerebro recuerda entre sesiones.

## Hechos clave

## Contexto actual
`,
  },
  {
    name: "dream.md",
    blurb: "Objetivos, ideas y programas en gestación ('sueños').",
    content: `# dream.md — Sueños

Objetivos, ideas y programas/archivos en gestación. Las Habilidades pueden
materializar lo que aquí se proponga.

## Objetivos

## Ideas
`,
  },
  {
    name: "skills.md",
    blurb: "Catálogo de habilidades y herramientas atadas al cerebro.",
    content: `# skills.md — Habilidades

Lista de skills, herramientas, MCPs y agentes que este cerebro puede usar.
Se sincroniza con el hub de Habilidades (ability_links).

## Activas
`,
  },
  {
    name: "apis.md",
    blurb: "APIs, claves (por referencia) y conexiones del cerebro.",
    content: `# apis.md — APIs y conexiones

APIs, plugins y conexiones disponibles para el cerebro. Las claves se referencian
por nombre de la bóveda — NUNCA se escribe el valor en claro aquí.

## Conexiones
`,
  },
];

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

async function uid(): Promise<string | null> {
  try {
    const sb = createClient();
    const { data } = await sb.auth.getUser();
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

function normalizeFile(row: Record<string, unknown>): MemoryFile {
  return {
    id: String(row.id ?? ""),
    owner: (row.owner as string) ?? undefined,
    brain_id: (row.brain_id as string) ?? null,
    name: (row.name as string) || "nota.md",
    content: (row.content as string) ?? "",
    source: (row.source as string) || "starseed",
    server_config: (row.server_config as Record<string, unknown>) || {},
    meta: (row.meta as Record<string, unknown>) || {},
    sync: !!row.sync,
    updated_at: (row.updated_at as string) ?? undefined,
    created_at: (row.created_at as string) ?? undefined,
  };
}

/* ------------------------------------------------------------------ */
/* CRUD                                                                */
/* ------------------------------------------------------------------ */

/**
 * Lista los ficheros de memoria de un cerebro (o de cuenta si brainId null).
 * `forma: "guardada"` los da tal como están en la tabla, sin abrir los cifrados:
 * es lo que deben usar las copias que salen de la cuenta (Drive, servidores, espejo).
 * `estricta` lanza si no se pudo leer: sin ella, «falló» y «no hay ninguna» devuelven lo mismo.
 */
export async function listMemoryFiles(
  brainId: string | null,
  opts?: { forma?: "abierta" | "guardada"; esencial?: boolean; estricta?: boolean },
): Promise<MemoryFile[]> {
  try {
    const sb = createClient();
    let q;
    if (brainId) {
      q = sb.from("brain_memory_files").select("*").eq("brain_id", brainId).order("name", { ascending: true });
    } else {
      const owner = await uid();
      if (!owner) return [];
      q = sb.from("brain_memory_files").select("*").eq("owner", owner).is("brain_id", null).order("name", { ascending: true });
    }
    // Esencial: una persona acaba de abrir Memorias; detrás de las lecturas de fondo tardaba unos 20 s.
    const { data, error } = await (opts?.esencial ? q.abortSignal(senalEsencial(20_000)) : q);
    if (error && opts?.estricta) throw new Error(error.message);
    const filas = ((data as Record<string, unknown>[]) || []).map(normalizeFile);
    if (opts?.forma === "guardada") return filas;
    const files = await abrirMemorias(filas);
    for (const f of files) recordarLeido(f);
    return files;
  } catch (e) {
    if (opts?.estricta) throw e;
    return [];
  }
}

/** Abre una fila que llega por realtime (viene como está guardada). */
export async function abrirFilaRealtime(fila: MemoryFile): Promise<MemoryFile> {
  const f = await abrirMemoria(normalizeFile(fila as unknown as Record<string, unknown>));
  recordarLeido(f);
  return f;
}

export async function saveMemoryFile(file: Partial<MemoryFile>): Promise<MemoryFile | null> {
  try {
    const owner = await uid();
    if (!owner) return null;
    const sb = createClient();
    const destino = {
      id: file.id,
      brain_id: file.brain_id ?? null,
      name: (file.name || "nota.md").trim(),
      meta: file.meta ?? {},
    };
    const forma = await formaGuardada(destino, file.content ?? "");
    if (!forma.ok) return null;
    const payload: Record<string, unknown> = {
      owner,
      brain_id: destino.brain_id,
      name: destino.name,
      content: forma.content,
      source: file.source || "starseed",
      server_config: file.server_config ?? {},
      meta: file.meta ?? {},
      sync: !!file.sync,
      updated_at: new Date().toISOString(),
    };
    if (file.id) payload.id = file.id;
    const { data } = await sb
      .from("brain_memory_files")
      .upsert(payload)
      .select("*")
      .single();
    if (!data) return null;
    const saved = await abrirMemoria(normalizeFile(data as Record<string, unknown>));
    recordarLeido(saved);
    return saved;
  } catch {
    return null;
  }
}

/** Actualiza sólo el contenido (autosave del editor). */
export async function updateMemoryContent(id: string, content: string): Promise<boolean> {
  // Sin cambios respecto a lo último leído/escrito → no sale ninguna petición.
  if (contenidoSinCambios(id, content)) return true;
  try {
    const owner = await uid();
    if (!owner) return false;
    const forma = await formaGuardadaPorId(id, content);
    if (!forma.ok) return false;
    const sb = createClient();
    const { error } = await sb
      .from("brain_memory_files")
      .update({ content: forma.content, updated_at: new Date().toISOString() })
      .eq("owner", owner)
      .eq("id", id);
    if (!error) {
      anotarEscritura(id, forma.content);
      // Un texto que ya llegó cifrado (Drive, cola) no dice qué hay dentro: se olvida la huella.
      if (forma.content === content && forma.cifrada) ultimaHuella.delete(id);
      else recordarContenido(id, content);
    }
    return !error;
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Escrituras: nunca sin cambios, y agrupadas (CON1011B)               */
/* ------------------------------------------------------------------ */
/* Medido 2026-10-11: una pestaña abierta mandaba ~30 GET + 30 PATCH cada
 * 30 min a `brain_memory_files` sin que nadie hiciera nada. Dos frenos:
 *   1) la huella del contenido: lo que ya está en la tabla no se reenvía;
 *   2) `escribirAgrupado`: como mucho una escritura por fichero cada 5 min
 *      (la primera sale ya; las siguientes se juntan en una) y lo pendiente
 *      sale al cerrar la pestaña. */

/** Huella FNV-1a (32 bits) del contenido: barata, síncrona y suficiente para "¿cambió?". */
export function huellaContenido(content: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < content.length; i++) {
    h ^= content.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${content.length}:${(h >>> 0).toString(16)}`;
}

/** Huella de lo último leído o escrito por fichero (id → huella). */
const ultimaHuella = new Map<string, string>();

function recordarContenido(id: string, content: string): void {
  if (id) ultimaHuella.set(id, huellaContenido(content ?? ""));
}

/** Lo leído cuenta como «ya guardado», salvo lo que no se pudo abrir (su contenido no se conoce). */
function recordarLeido(f: MemoryFile): void {
  if (f.cifrado && f.cifrado.estado !== "abierto") ultimaHuella.delete(f.id);
  else recordarContenido(f.id, f.content);
}

/** ¿Coincide `content` con lo último leído/escrito de ese fichero? */
export function contenidoSinCambios(id: string, content: string): boolean {
  return !!id && ultimaHuella.get(id) === huellaContenido(content ?? "");
}

/** Intervalo mínimo entre dos escrituras agrupadas del mismo fichero. */
export const INTERVALO_ESCRITURA_AGRUPADA_MS = 5 * 60_000;

interface EscrituraPendiente {
  content: string;
  escribir: (content: string) => Promise<unknown>;
}

const ultimaSalida = new Map<string, number>();
const pendientes = new Map<string, EscrituraPendiente>();
const temporizadores = new Map<string, ReturnType<typeof setTimeout>>();
let cierreEscuchado = false;

function salir(id: string, p: EscrituraPendiente): void {
  if (contenidoSinCambios(id, p.content)) return;
  ultimaSalida.set(id, Date.now());
  try {
    void Promise.resolve(p.escribir(p.content)).catch(() => undefined);
  } catch {
    /* nunca lanza */
  }
}

function vaciarUno(id: string): void {
  const t = temporizadores.get(id);
  if (t) clearTimeout(t);
  temporizadores.delete(id);
  const p = pendientes.get(id);
  pendientes.delete(id);
  if (p) salir(id, p);
}

/** Saca YA todas las escrituras agrupadas pendientes (al cerrar la pestaña). */
export function vaciarEscriturasAgrupadas(): void {
  for (const id of [...pendientes.keys()]) vaciarUno(id);
}

function escucharCierre(): void {
  if (cierreEscuchado || typeof window === "undefined") return;
  cierreEscuchado = true;
  try {
    window.addEventListener("pagehide", vaciarEscriturasAgrupadas);
  } catch {
    /* */
  }
}

/**
 * Programa la escritura de `content` en el fichero `id` con `escribir`:
 * nada si no cambió; ya si hace ≥ 5 min de la última; si no, se junta con
 * las siguientes y sale UNA al cumplirse el intervalo (o al cerrar la pestaña).
 */
export function escribirAgrupado(
  id: string,
  content: string,
  escribir: (content: string) => Promise<unknown>,
): void {
  try {
    if (!id) return;
    escucharCierre();
    if (!pendientes.has(id) && contenidoSinCambios(id, content)) return;
    const desde = Date.now() - (ultimaSalida.get(id) ?? -Infinity);
    if (!temporizadores.has(id) && desde >= INTERVALO_ESCRITURA_AGRUPADA_MS) {
      salir(id, { content, escribir });
      return;
    }
    pendientes.set(id, { content, escribir });
    if (!temporizadores.has(id)) {
      temporizadores.set(
        id,
        setTimeout(() => vaciarUno(id), Math.max(0, INTERVALO_ESCRITURA_AGRUPADA_MS - desde)),
      );
    }
  } catch {
    /* nunca lanza */
  }
}

/** Solo pruebas: olvida huellas, pendientes y temporizadores. */
export function _reiniciarEscriturasMemoria(): void {
  for (const t of temporizadores.values()) clearTimeout(t);
  temporizadores.clear();
  pendientes.clear();
  ultimaSalida.clear();
  ultimaHuella.clear();
}

/** Cambia la fuente/servidor y su config para un fichero. */
export async function setMemorySource(
  id: string,
  source: MemorySource,
  serverConfig: Record<string, unknown>,
  sync: boolean,
): Promise<boolean> {
  try {
    const owner = await uid();
    if (!owner) return false;
    const sb = createClient();
    const { error } = await sb
      .from("brain_memory_files")
      .update({
        source,
        server_config: serverConfig,
        sync,
        updated_at: new Date().toISOString(),
      })
      .eq("owner", owner)
      .eq("id", id);
    return !error;
  } catch {
    return false;
  }
}

export async function deleteMemoryFile(id: string): Promise<boolean> {
  try {
    const owner = await uid();
    if (!owner) return false;
    const sb = createClient();
    await sb.from("brain_memory_files").delete().eq("owner", owner).eq("id", id);
    return true;
  } catch {
    return false;
  }
}

/**
 * Garantiza los ficheros base de un cerebro: si no existe ninguno, crea
 * soul.md / memory.md / dream.md / skills.md / apis.md con su semilla. Devuelve
 * la lista resultante. Idempotente.
 */
export async function ensureSeedFiles(brainId: string | null): Promise<MemoryFile[]> {
  try {
    const existing = await listMemoryFiles(brainId, { esencial: true });
    if (existing.length > 0) return existing;
    const owner = await uid();
    if (!owner) return existing;
    const sb = createClient();
    const rows: Record<string, unknown>[] = [];
    for (const f of SEED_FILES) {
      const meta = { kind: "core", blurb: f.blurb };
      const forma = await formaGuardada({ brain_id: brainId ?? null, name: f.name, meta }, f.content);
      if (!forma.ok) continue;
      rows.push({
        owner,
        brain_id: brainId ?? null,
        name: f.name,
        content: forma.content,
        source: "starseed",
        server_config: {},
        meta,
        sync: false,
        updated_at: new Date().toISOString(),
      });
    }
    if (rows.length === 0) return existing;
    // upsert respeta el índice único (owner, brain_id, name) → no duplica.
    await sb.from("brain_memory_files").upsert(rows, { ignoreDuplicates: true });
    return await listMemoryFiles(brainId, { esencial: true });
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ */
/* Seguridad al exportar/compartir (Adenda 63 §13)                     */
/* ------------------------------------------------------------------ */
/* Mismo patrón que biblioteca (saveItemSecure) y personalidades
 * (importPersonalityJson): SIEMPRE se escanea antes de sacar una memoria
 * del ámbito privado; los hallazgos `critical` se REDACTAN por defecto,
 * con opción explícita `allowCritical` ("compartir igualmente"). Nunca
 * bloquea en silencio: la UI recibe los findings y confirma. */

import { redactText, scanDeep, scanText, summarize, type Finding } from "@/lib/security/scanner";

/** Escanea un fichero de memoria completo (nombre + contenido + config del servidor). */
export function scanMemoryFile(file: Pick<MemoryFile, "name" | "content" | "server_config">): Finding[] {
  try {
    return scanDeep({
      name: file?.name ?? "",
      content: file?.content ?? "",
      server_config: file?.server_config ?? {},
    });
  } catch {
    return [];
  }
}

export interface MemoryExportResult {
  /** Nombre del fichero exportado. */
  name: string;
  /** Contenido listo para compartir (critical redactado salvo allowCritical). */
  content: string;
  /** TODOS los hallazgos detectados (redactados o no). */
  findings: Finding[];
  /** Nº de secretos redactados en `content`. */
  redactedCount: number;
  /** Aviso en español si hubo hallazgos (para mostrar antes de compartir). */
  aviso?: string;
}

/**
 * EXPORTAR/COMPARTIR una memoria con verificación de seguridad: devuelve el
 * contenido con los hallazgos `critical` redactados por defecto. Pasa
 * `allowCritical: true` (decisión explícita del usuario, "compartir
 * igualmente") para exportar el contenido intacto. Nunca lanza.
 */
export function exportMemoryFileSecure(
  file: Pick<MemoryFile, "name" | "content" | "server_config">,
  opts?: { allowCritical?: boolean },
): MemoryExportResult {
  const name = file?.name || "memoria.md";
  const original = file?.content ?? "";
  try {
    if (opts?.allowCritical) {
      const findings = scanText(original);
      const s = summarize(findings);
      return {
        name,
        content: original,
        findings,
        redactedCount: 0,
        aviso: s.clean ? undefined : `Compartes esta memoria SIN redactar: ${s.message}`,
      };
    }
    const r = redactText(original, { minSeverity: "critical" });
    const s = summarize(r.findings);
    return {
      name,
      content: r.text,
      findings: r.findings,
      redactedCount: r.redactedCount,
      aviso: s.clean
        ? undefined
        : r.redactedCount > 0
          ? `Se redactaron ${r.redactedCount} dato(s) crítico(s) antes de exportar. ${s.message}`
          : `Esta memoria contiene datos sensibles no críticos: ${s.message}`,
    };
  } catch {
    return { name, content: original, findings: [], redactedCount: 0 };
  }
}
