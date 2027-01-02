"use client";

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * ChatSurface — cuerpo COMPARTIDO del chat de Astraura (Adenda 76 · G1)
 * ---------------------------------------------------------------------------
 * Extrae íntegramente el pipeline y la interfaz del chat que antes vivían
 * inline en `/agent` (tab «Chats») para poder REUTILIZARLOS, sin duplicar, en:
 *   · el tab «Chats» de `/agent`         → variant "embedded"
 *   · la página a pantalla completa       → variant "fullscreen" (/agent/chat)
 *
 * Es autocontenido (posee su propia conversación unificada, proveedor y estado
 * de envío), así que funciona igual en ambas rutas (árboles React distintos).
 * Comparte el MISMO almacén unificado (`aurora_conversations` + carpetas) que el
 * orbe, el mini-reproductor y el Exocórtex: en tiempo real y entre dispositivos.
 *
 * Extras de esta adenda:
 *   · Botón «Abrir en pantalla completa» (Maximize2) en el tab «Chats».
 *   · En móvil, un botón hamburguesa abre un DRAWER lateral con el panel de
 *     navegación (Espacios + Folders + Chats). En ≥lg se mantiene la barra.
 *   · En pantalla completa, una barra lateral COLAPSABLE con ese mismo panel.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import VoiceProcessingIndicator from "@/components/aurora/voice-processing-indicator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Bot, Send, Square, Lock, Plus, Sparkles, LayoutDashboard, Maximize2, Menu, X,
  PanelLeftClose, PanelLeftOpen, ArrowLeft, SlidersHorizontal, Cpu, Cloud,
} from "lucide-react";
import { toast } from "sonner";

import { MessageRenderer } from "@/components/aurora/message-renderer";
import { MessageActionBar } from "@/components/aurora/message-action-bar";
import { MessageProcessModal } from "@/components/aurora/message-process-modal";
import { VoiceNoteBar } from "@/components/aurora/voice-note-bar";
import { registerActiveAuroraChat, listPersonalityProfiles, getPersonalityProfile } from "@/lib/aurora/personalities";
import { initVoiceNotesCapture } from "@/lib/aurora/voice-notes";
import { readCodeRuntimePrefs } from "@/lib/aurora/code-runtime";
import { leerAparato, peticionDesdeUrl } from "@/lib/creacion/escenas-guiadas";
import { useAurora } from "@/components/aurora/aurora-provider";
import { ChatHeaderOptions } from "@/components/aurora/chat-header-options";
import { ChatAttachButton, PendingAttachmentChips, MessageAttachmentChips } from "@/components/aurora/chat-attach-button";
import { ChatVoiceButtons } from "@/components/aurora/chat-voice-buttons";
import { ConfigChangeNotice, isConfigChangeMessage } from "@/components/aurora/config-change-notice";
import { ChatNeuralSidebar } from "@/components/agent/chat-neural-sidebar";
import { ChatNavPanel } from "@/components/agent/chat-nav-panel";
import { ChatMessageActions } from "@/components/agent/chat-message-actions";
import {
  ChatPersonalityTray,
  readAstraura158Selection,
  astraura158MentionHint,
  type Astraura158Selection,
} from "@/components/agent/chat-personality-tray";
import {
  AjustesRespuestaPopover,
  AjustesRespuestaBadge,
  readAjustesRespuestaChat,
  persistAjustesRespuestaChat,
} from "@/components/aurora/ajustes-respuesta-popover";
import {
  ajustesAutomaticosPorDefecto,
  esTodoAutomatico,
  resolverAjustes,
  type AjustesManualRespuesta,
} from "@/lib/astraura/ajustes-respuesta";

import {
  useAiConversations,
  useAiMessages,
  appendMessage as appendUnifiedMessage,
  ensureActiveConversation,
  titleFromText,
  setActiveChatLogEnabled,
} from "@/lib/aurora/conversations";
import { astrauraChat, type RouteRecord } from "@/ai/astraura/router";
import { ProcessLine } from "@/components/aurora/process-line";
import { composeAuroraSystem, getChatConfig, resolveTurnPersona } from "@/lib/aurora/turn";
import { patchChatConfig } from "@/lib/aurora/config-change";
import { buildAttachmentsContext, summarizeAttachments, type UniversalAttachment } from "@/lib/aurora/attachments";
import type { AuroraMessageMeta } from "@/lib/aurora/engine";
import { parseDirectives } from "@/lib/aurora/actions";
import { llevaDirectivaBot } from "@/lib/astraura-bots/directiva-bot";
import { formatAssistantText } from "@/lib/aurora/chat-format";
import { loadConfigs, getActiveProviderId } from "@/ai/client/providerStore";
import { PROVIDERS } from "@/ai/providers";
import type { ProviderConfig, ChatMessage } from "@/ai/providers/types";
import { persona158For } from "@/ai/providers/astraura-158";
import { createStreamingVoice, type StreamingVoicePersona } from "@/lib/aurora/streaming-voice";
import { emitirVectorPorClausula } from "@/lib/aurora/vector-por-clausula";
import { buildSystemContext, snapshotToSystemPrompt } from "@/hermes-integration/system-context";
import { getLivingGraphStore } from "@/hermes-integration/living-graph-store";
import { getOpenHumanEngine } from "@/hermes-integration/openhuman-bridge";
import { useCalendar, eventDateTimeMs } from "@/contexts/calendar-context";

// ─────────────────────────────────────────────────────────────────────────────
// Agente y reglas por defecto para el ENVÍO (antes eran datos mock editables en
// las pestañas Foundry/Reglas del estudio). El grueso del system prompt lo
// componen `composeAuroraSystem` + snapshot del sistema + personalidad, así que
// esta semilla es mínima. Se mantiene aquí para que la superficie sea
// autocontenida y funcione igual en `/agent` y en `/agent/chat`.
// ─────────────────────────────────────────────────────────────────────────────
const DEFAULT_AGENT = {
  name: "Núcleo StarSeed",
  systemPrompt: "Eres el núcleo operativo de StarSeed...",
  temperature: 0.7,
};
const DEFAULT_RULES = [
  { name: "Código Abierto", content: "Todo código generado debe ser Open Source (MIT)." },
  { name: "Tono Pacífico", content: "Mantener un tono diplomático y constructivo." },
];

/**
 * Metadatos HONESTOS de una respuesta (Adenda 149 · ola 3 · idea 2.13:180).
 * Si el router adjuntó su `RouteRecord`, el chip de proceso dice la fuente y el
 * modelo que respondieron DE VERDAD (y si hubo failover, cuántos intentos).
 * Sin ruta —fuente directa del proveedor, error, respuesta cacheada…— se
 * conserva el comportamiento previo: el proveedor configurado.
 */
function metaFromRoute(
  route: RouteRecord | undefined,
  fallback: ProviderConfig | undefined,
  ms: number,
): AuroraMessageMeta {
  if (!route) {
    return { provider: fallback?.label, model: fallback?.defaultModel, ms };
  }
  return {
    provider: route.sourceLabel || fallback?.label,
    model: route.modelLabel || route.model || fallback?.defaultModel,
    free: route.free,
    local: route.local,
    attempts: route.attempts,
    ms: typeof route.ms === "number" && route.ms > 0 ? route.ms : ms,
    reason: route.reason,
    difficulty: route.difficulty,
    route,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// VOZ EN VIVO (Tarea 1) — helpers PUROS, sin estado de React, reutilizables
// tanto por un envío nuevo como por «Regenerar».
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Normaliza un nombre de personalidad para comparar de forma tolerante: sin
 * tildes, sin mayúsculas, y sólo el nombre corto antes del paréntesis (p.ej.
 * "Aurora (Alma Viva)" compara como "aurora", igual que la cabecera
 * `### 🌸 Aurora (Alma Viva):` que puede traer el streaming).
 */
function foldPersonaName(raw: string): string {
  return raw
    .split("(")[0]
    // Diacríticos (tildes) sueltos tras NFD — referenciados por escape Unicode
    // (no como caracteres sueltos) para no dejar un combining character
    // ilegible en el código, mismo criterio que `streaming-voice.ts`.
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * `resolvePersona` de `createStreamingVoice`: resuelve el nombre de una
 * cabecera detectada a mitad de respuesta (`### 💬 [Nombre]:`) contra las
 * personalidades REALES del OS (`listPersonalityProfiles()`) — no contra el
 * catálogo del backend 1.58: son dos rosters distintos, y sólo el del OS
 * tiene voz configurada. Sin match ⇒ null: la cabecera se trata como texto
 * normal (no corta la voz esperando un cambio que no va a llegar).
 */
function resolveStreamingPersona(name: string): StreamingVoicePersona | null {
  const target = foldPersonaName(name);
  if (!target) return null;
  const hit = listPersonalityProfiles().find((p) => foldPersonaName(p.name) === target);
  return hit ? { id: hit.id, name: hit.name } : null;
}

/**
 * ¿Debe sonar la voz de este chat? Misma lógica que usaba `speakAuroraReply`
 * (retirada de aquí — ver el porqué en `runAssistantTurn`): si el chat
 * desactivó la voz a mano gana esa preferencia; si no dijo nada, suena sólo
 * si la personalidad efectiva del turno tiene voz configurada.
 */
function computeVoiceEnabled(convId: string | null | undefined): boolean {
  const cfg = getChatConfig(convId);
  if (cfg.voice === false) return false;
  // (2026-09-05) Por defecto el chat HABLA: el menú de ajustes enseña «Voz» activa
  // por defecto y el motor único siempre tiene un timbre (Aurora si la
  // personalidad no fija género/idioma). Antes se exigía `persona.hasVoice`
  // (generoVoz + idioma en la ficha) y la mayoría de chats quedaban mudos sin
  // que ningún ajuste lo dijera.
  return true;
}

// ─────────────────────────────────────────────────────────────────────────────
// PREFERENCIAS 1.58 (Tarea 3) — inyección en la petición + snapshot por turno
// (Tarea 2: lo que «Regenerar» necesita para conservarlas).
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Añade la selección de la bandeja de personalidades al ÚLTIMO turno de
 * usuario como menciones `@id` (+ "coral" en síntesis coral): es el ÚNICO
 * canal que de verdad llega hasta `preferences.selected_personalities` /
 * `multi_personality_mode` en el proveedor 1.58 (`detectMentions158`,
 * `astraura-158.ts`) sin tocar ese fichero. Pura: devuelve un array nuevo: no
 * muta `messages` ni lo que ya se guardó/mostró (sólo lo que se ENVÍA).
 */
function withAstraura158Hint(messages: ChatMessage[], sel: Astraura158Selection | null): ChatMessage[] {
  const hint = astraura158MentionHint(sel);
  if (!hint) return messages;
  let lastUserIdx = -1;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  if (lastUserIdx === -1) return messages;
  const next = messages.slice();
  next[lastUserIdx] = { ...next[lastUserIdx], content: `${next[lastUserIdx].content}\n\n${hint}` };
  return next;
}

/**
 * Antepone la instrucción del «Tipo de respuesta» elegido (Breve/Paso a
 * paso/Código/…) al mensaje `system` del turno — mismo canal que ya usan las
 * reglas del agente y el resto de "extras" (`buildSystemPieces`). `""` (tipo
 * automático) devuelve `messages` intacto: no hay instrucción que anteponer.
 * Pura: nunca muta el array de entrada.
 */
/** Formatea un plazo en ms a una etiqueta corta en español ("30 s", "1 min"). */
function formatMsAprox(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

function withResponseInstruction(messages: ChatMessage[], instruccion: string): ChatMessage[] {
  if (!instruccion) return messages;
  if (!messages.length || messages[0].role !== "system") {
    return [{ role: "system", content: instruccion }, ...messages];
  }
  const copy = messages.slice();
  copy[0] = { ...copy[0], content: `${copy[0].content}\n\n${instruccion}` };
  return copy;
}

/** Lee, sin `any`, el snapshot 1.58 guardado en `meta.astr158Turn` de un mensaje. */
function turnSelectionFromMeta(meta: AuroraMessageMeta | null | undefined): Astraura158Selection | null {
  return (meta as (AuroraMessageMeta & { astr158Turn?: Astraura158Selection }) | null | undefined)?.astr158Turn ?? null;
}

/**
 * Lee el snapshot de «Más ajustes» (esfuerzo/tipo/tiempo) guardado en
 * `meta.ajustesTurno` de una respuesta ya enviada — mismo patrón que
 * `turnSelectionFromMeta` arriba: así «Ajustar y regenerar» parte de LO QUE
 * de verdad se usó en ese turno, no de lo que el compositor tenga ahora.
 * `null` si ese turno fue 100% automático (no se guardó nada, ver `runAssistantTurn`).
 */
function turnAjustesFromMeta(meta: AuroraMessageMeta | null | undefined): AjustesManualRespuesta | null {
  return (meta as (AuroraMessageMeta & { ajustesTurno?: AjustesManualRespuesta }) | null | undefined)?.ajustesTurno ?? null;
}

interface AgentRenderMsg {
  id: string;
  role: "agent" | "user" | "system";
  content: string;
  ts: number;
  meta?: AuroraMessageMeta | null;
  history: { role: string; text: string; ts: number }[];
  timestamp: string;
  pending?: boolean;
  configChange?: boolean;
  attachments?: unknown[] | null;
}

export interface ChatSurfaceProps {
  /** "embedded" = dentro del tab «Chats». "fullscreen" = página /agent/chat. */
  variant?: "embedded" | "fullscreen";
  className?: string;
  /** Conversación a activar al montar (deep-link `/agent/chat?id=…`). */
  initialConvId?: string | null;
}

export function ChatSurface({ variant = "embedded", className, initialConvId }: ChatSurfaceProps) {
  const fullscreen = variant === "fullscreen";
  const router = useRouter();
  const calendar = useCalendar();
  const aurora = useAurora();

  // Conversación unificada (misma que orbe/mini-reproductor/Exocórtex).
  const conv = useAiConversations();
  const cloudMessages = useAiMessages(conv.activeId);

  const [streamText, setStreamText] = useState("");
  const [inputValue, setInputValue] = useState("");
  // AST1113A: el chip «motor · modelo» se corta en móvil; tocarlo lo despliega entero.
  const [chipMotorAbierto, setChipMotorAbierto] = useState(false);
  // (2026-09-26 · móvil) Texto guía corto en pantallas chicas: el largo no cabía en una línea.
  const [pantallaChica, setPantallaChica] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 639px)");
    const aplicar = () => setPantallaChica(mq.matches);
    aplicar();
    mq.addEventListener?.("change", aplicar);
    return () => mq.removeEventListener?.("change", aplicar);
  }, []);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  /** El área de texto crece con el contenido (hasta ~6 líneas) y vuelve a una al vaciarse. */
  const ajustarAlturaComposer = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(176, Math.max(44, el.scrollHeight))}px`;
  };
  const scrollRef = useRef<HTMLDivElement>(null);

  // Proveedor de IA (capa multi-proveedor).
  const [configs, setConfigs] = useState<ProviderConfig[]>([]);
  const [activeProviderId, setActiveProviderIdState] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  // «Más ajustes» (Adenda ajustes-respuesta): true justo entre que el temporizador
  // del plazo aproximado dispara `abort()` y el `catch` de `runAssistantTurn` lo
  // lee — distingue "se acabó el tiempo" de "el usuario pulsó Detener" para la
  // nota honesta que acompaña a la respuesta parcial.
  const deadlineHitRef = useRef(false);
  const [process, setProcess] = useState<{ open: boolean; meta?: unknown }>({ open: false });
  const [streaming, setStreaming] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<UniversalAttachment[]>([]);
  const removeAttachment = useCallback((i: number) => {
    setPendingAttachments((prev) => prev.filter((_, idx) => idx !== i));
  }, []);

  // ── «Más ajustes» (esfuerzo · tipo de respuesta · tiempo máximo) ───────────
  // Por defecto rigen SÓLO el próximo mensaje (se resetean a automático justo
  // después de enviarlo, ver `handleSend`). Si el usuario marca «Recordar para
  // este chat», se persisten en `meta.config.ajustesRespuesta` (mismo almacén
  // que el resto de ajustes por chat) y siguen aplicándose turno a turno — ver
  // el porqué de este diseño en el JSDoc de cabecera de `ajustes-respuesta.ts`.
  const [ajustesManual, setAjustesManual] = useState<AjustesManualRespuesta>(ajustesAutomaticosPorDefecto);
  const [recordarAjustes, setRecordarAjustes] = useState(false);
  // «Ajustar y regenerar» (Tarea 2 del popover): ajustes en edición para UN
  // mensaje concreto del historial, antes de confirmar la regeneración.
  const [ajustarMsg, setAjustarMsg] = useState<{ id: string; valor: AjustesManualRespuesta } | null>(null);

  // Al cambiar de conversación: adopta lo recordado para ESTE chat, o vuelve a
  // automático si el usuario nunca marcó «Recordar» aquí (nunca hereda lo que
  // haya quedado puesto para el chat anterior).
  useEffect(() => {
    const recordado = readAjustesRespuestaChat(conv.activeId);
    setAjustesManual(recordado ?? ajustesAutomaticosPorDefecto());
    setRecordarAjustes(!!recordado);
    setAjustarMsg(null);
  }, [conv.activeId]);

  const handleAjustesChange = useCallback(
    (next: AjustesManualRespuesta) => {
      setAjustesManual(next);
      // Recordado: cada cambio se sincroniza al instante (mismo patrón que
      // `ChatPersonalityTray`), así el ajuste "recordado" nunca queda desfasado
      // de lo que el popover muestra.
      if (recordarAjustes) void persistAjustesRespuestaChat(conv.activeId, next);
    },
    [recordarAjustes, conv.activeId],
  );

  const handleRecordarChange = useCallback(
    (next: boolean) => {
      setRecordarAjustes(next);
      void persistAjustesRespuestaChat(conv.activeId, next ? ajustesManual : null);
    },
    [conv.activeId, ajustesManual],
  );

  const handleResetAjustes = useCallback(() => {
    const auto = ajustesAutomaticosPorDefecto();
    setAjustesManual(auto);
    // Si estaba "recordado", se sigue recordando — ahora que es automático.
    if (recordarAjustes) void persistAjustesRespuestaChat(conv.activeId, auto);
  }, [recordarAjustes, conv.activeId]);

  const badgeAjustes = resolverAjustes(false, ajustesManual).badge;

  // Navegación lateral: drawer móvil + colapso en pantalla completa.
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);

  useEffect(() => {
    setConfigs(loadConfigs());
    setActiveProviderIdState(getActiveProviderId());
  }, []);

  // Captura de NOTAS DE VOZ (Adenda 87): instala UNA sola vez el oyente que guarda
  // el audio neural generado (evento `starseed:voice-note`) para adjuntarlo a cada
  // mensaje. Idempotente (guard interno): se queda vivo toda la sesión aunque se
  // navegue entre el chat embebido y el de pantalla completa (no se desinstala).
  useEffect(() => {
    initVoiceNotesCapture();
  }, []);

  // Registra la conversación ACTIVA como el chat de Aurora en curso (Adenda 93).
  // Sin esto, en /agent nadie llamaba a registerActiveAuroraChat → `emitVoiceNote`
  // recibía convId=null → `syncVoiceNote` NUNCA se disparaba → los audios de voz
  // no se guardaban ni sincronizaban. Mismo patrón que aurora-mini-player y el
  // Exocórtex. Defensivo: nunca lanza.
  useEffect(() => {
    try { registerActiveAuroraChat(conv.activeId ?? null); } catch { /* defensivo */ }
    return () => { try { registerActiveAuroraChat(null); } catch { /* defensivo */ } };
  }, [conv.activeId]);

  // Deep-link `/agent/chat?id=…`: activa la conversación indicada al montar.
  useEffect(() => {
    if (initialConvId && initialConvId !== conv.activeId) conv.setActive(initialConvId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialConvId]);

  // `/agent/chat?escena=…` (Centro de Creación): deja escrita la petición de esa técnica, ajustada a este aparato.
  useEffect(() => {
    if (!fullscreen) return;
    const texto = peticionDesdeUrl(window.location.search, () => leerAparato(readCodeRuntimePrefs().allowCdn));
    if (!texto) return;
    setInputValue((previo) => (previo.trim() ? previo : texto));
    requestAnimationFrame(() => ajustarAlturaComposer(composerRef.current));
  }, [fullscreen]);

  // Sincroniza el flag 'Registro' por chat (el grabador respeta el toggle).
  useEffect(() => {
    const cfg = (conv.conversations.find((c) => c.id === conv.activeId)?.meta as { config?: { log?: boolean } } | undefined)?.config;
    setActiveChatLogEnabled(cfg ? cfg.log !== false : true);
  }, [conv.activeId, conv.conversations]);

  const activeProviderConfig = useMemo(
    () => configs.find((c) => c.enabled && c.id === activeProviderId) ?? configs.find((c) => c.enabled),
    [configs, activeProviderId],
  );

  const activePersona = useMemo(() => {
    try {
      return resolveTurnPersona({ convId: conv.activeId, route: "/agent" })?.profile ?? null;
    } catch {
      return null;
    }
  }, [conv.activeId, conv.conversations]);

  // Personalidad 1.58 que se usaría HOY sin tocar la bandeja de la Tarea 3
  // (deriva de `activePersona`, igual que hace el router internamente). Es lo
  // que la bandeja muestra activo mientras el usuario no eligió nada explícito.
  const astr158DefaultPersonaId = useMemo(() => {
    try {
      return persona158For(activePersona);
    } catch {
      return "astraura_prime";
    }
  }, [activePersona]);

  /**
   * System prompt COMPLETO de un turno (agente + reglas + adjuntos + snapshot
   * del sistema + grafo vivo + calendario + extras del orbe). Compartido por
   * un envío nuevo y por «Regenerar» (mismas piezas; distinto historial).
   */
  async function buildSystemPieces(atts: UniversalAttachment[]): Promise<string[]> {
    const systemPieces: string[] = [DEFAULT_AGENT.systemPrompt];
    DEFAULT_RULES.forEach((r) => systemPieces.push(`Regla "${r.name}": ${r.content}`));

    if (atts.length) {
      try {
        const ac = await buildAttachmentsContext(atts);
        if (ac) systemPieces.push(ac);
      } catch { /* sin contexto: responde igual */ }
    }

    try {
      const upcomingEvents = calendar.items
        .filter((it) => eventDateTimeMs(it) >= Date.now())
        .sort((a, b) => eventDateTimeMs(a) - eventDateTimeMs(b))
        .slice(0, 10)
        .map((it) => `[${it.date}${it.time ? " " + it.time : ""}] (${it.layer}) ${it.title}`);
      const snapshot = buildSystemContext({ upcomingEvents });
      systemPieces.push(snapshotToSystemPrompt(snapshot));
      systemPieces.push(getLivingGraphStore().textualSummary());
      systemPieces.push(calendar.aiContextSnapshot());
      try {
        const extras = await composeAuroraSystem({
          route: typeof window !== "undefined" ? window.location.pathname : "/agent",
        });
        if (extras) systemPieces.push(extras);
      } catch { /* defensivo */ }
    } catch (e) {
      console.warn("[ChatSurface] No se pudo construir contexto completo:", e);
    }
    return systemPieces;
  }

  /**
   * `speak` de `createStreamingVoice`: resuelve el id de personalidad (si lo
   * hay) a su ficha completa y delega en el puente de Aurora — pero por
   * `aurora.speakQueued`, NO `aurora.speak`. `speak` CANCELA lo que suene en
   * cada llamada (correcto para "lee esto YA" — `MessageActionBar`, alertas
   * de la malla); aquí se llama UNA VEZ POR CLÁUSULA de la MISMA respuesta
   * mientras Astraura sigue escribiendo, así que cancelar en cada llamada
   * mataba a la cláusula anterior a mitad de palabra antes de que pudiera
   * completarse (arranca, se corta, reinicia en bucle — la regresión que
   * este cambio corrige). `speakQueued` encola: cada cláusula suena entera y
   * la ventana anti-eco se mantiene abierta hasta que la cola completa
   * termina de verdad (ver `advanceTtsQueue` en engine.ts).
   */
  function speakStreamingClause(text: string, personaId?: string) {
    // Vector visual por cláusula (Dream 2026-11-13): cada cláusula hablada
    // publica su expresión (`turbulence`, `spikiness`, `symmetry`, `hueShift`,
    // `breath`) en el canal `params` del bus de la orbe, que `aurora-orb.tsx`
    // ya consume. Nunca lanza ni toca la voz.
    emitirVectorPorClausula(text);
    const profile = personaId ? getPersonalityProfile(personaId) : null;
    try {
      aurora?.speakQueued?.(text, profile ?? undefined);
    } catch {
      /* la voz nunca debe romper el turno */
    }
  }

  /**
   * Núcleo COMPARTIDO de generación de una respuesta de Astraura: llama al
   * proveedor activo con streaming, alimenta la VOZ EN VIVO cláusula a
   * cláusula y persiste el resultado. Lo usan tanto un envío nuevo
   * (`handleSend`) como «Regenerar» (`handleRegenerate`) — mismo núcleo,
   * distinto historial de entrada — para que ambos se comporten igual.
   */
  async function runAssistantTurn(
    convId: string,
    messagesForModel: ChatMessage[],
    turnSel: Astraura158Selection | null,
    ajustesTurno: AjustesManualRespuesta,
  ) {
    const provider = activeProviderConfig;
    if (!provider) return; // defensivo: los llamantes ya lo comprueban antes de invocar esto

    // La bandeja de personalidades (Tarea 3) sólo tiene efecto con el
    // proveedor Astraura 1.58-bit activo: con cualquier otro se ignora sin
    // más (ni se inyecta la mención ni se guarda el snapshot del turno).
    const effectiveSel = provider.id === "astraura-158" ? turnSel : null;
    // «Más ajustes»: traduce la selección (esfuerzo/tipo/tiempo) a señales
    // REALES — maxTokens, sesgo de ruta, instrucción de system prompt y plazo
    // aproximado (lib/astraura/ajustes-respuesta.ts, módulo puro y probado).
    // Automático en los tres controles ⇒ exactamente el comportamiento de
    // siempre (todo `undefined`/""/0).
    const resuelto = resolverAjustes(false, ajustesTurno);
    const messagesWithInstruction = withResponseInstruction(messagesForModel, resuelto.instruccion);
    const messagesToSend = withAstraura158Hint(messagesWithInstruction, effectiveSel);

    abortRef.current = new AbortController();
    deadlineHitRef.current = false;
    setStreaming(true);
    setStreamText("");
    let acc = "";
    const startedAt = Date.now();

    // Tiempo máximo aproximado (elegido a mano, o automático = sin plazo):
    // reutiliza el MISMO abort que el botón «Detener» — al streaming no le
    // importa POR QUÉ se cortó, sólo que se cortó; la nota honesta de abajo
    // (catch) es la que distingue "se acabó el tiempo" de "detenido a mano".
    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;
    if (typeof resuelto.plazoMs === "number" && resuelto.plazoMs > 0) {
      deadlineTimer = setTimeout(() => {
        deadlineHitRef.current = true;
        try { abortRef.current?.abort(); } catch { /* defensivo */ }
      }, resuelto.plazoMs);
    }

    // VOZ EN VIVO: antes `speakAuroraReply(acc, …)` se llamaba DESPUÉS de que
    // el streaming terminara — el mensaje aparecía entero y la voz arrancaba
    // a leerlo de un tirón («la voz se separa» del texto, el síntoma que
    // reportó el usuario). Ahora el motor recibe cada token EN VIVO
    // (`voice.feed` dentro de `onChunk`, abajo) y habla cláusula a cláusula
    // mientras Astraura sigue escribiendo, cambiando de personalidad al vuelo
    // si el texto trae una cabecera de diálogo/coral (`### 💬 [Nombre]:`) a
    // mitad de respuesta — igual que hacía el programa original.
    const voice = createStreamingVoice({
      speak: speakStreamingClause,
      resolvePersona: resolveStreamingPersona,
      enabled: computeVoiceEnabled(convId),
    });

    try {
      // El retorno de `astrauraChat` trae la RUTA REAL elegida por el router
      // (Adenda 149 · ola 3): antes se descartaba y el chip de proceso decía
      // siempre el proveedor configurado, respondiera quien respondiera.
      const res = await astrauraChat({
        chatId: convId,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        chatConfig: (conv.conversations.find((c) => c.id === convId)?.meta as any)?.config,
        messages: messagesToSend,
        temperature: DEFAULT_AGENT.temperature,
        // «Más ajustes»: tope de tokens del nivel de Esfuerzo (`AstrauraChatRequest.maxTokens`,
        // ya reenviado a CUALQUIER proveedor por `runCandidate`) y sesgo de
        // dificultad para el ranking de candidatos (sólo afecta al modo "auto"
        // del router; ver el JSDoc de `effortDifficultyDelta` en router.ts).
        // Ambos `undefined`/0 con Esfuerzo en automático: sin cambios.
        maxTokens: resuelto.maxTokens,
        effortDifficultyDelta: resuelto.pistaDeRuta.difficultyDelta,
        signal: abortRef.current.signal,
        onChunk: (delta) => {
          acc += delta;
          // Saneado EN VIVO (adenda formato de chat): antes se intentaba
          // detectar una directiva completa DENTRO de un único `delta` (un
          // trozo de unos pocos tokens) — algo que casi nunca ocurre, porque
          // una directiva real (`[[ACCION: nombre {json}]]`) se reparte entre
          // muchos chunks. Como el chequeo casi siempre fallaba, el texto
          // crudo (JSON de la directiva incluido) se iba mostrando tal cual
          // llegaba. `formatAssistantText` es la misma función que sanea lo
          // que se GUARDA (más abajo): quita las directivas ya cerradas y
          // OCULTA la que esté a medio escribir (ver `hideIncompleteDirective`
          // en `chat-format.ts`) hasta que su `]]` de cierre llega — así la
          // burbuja nunca enseña JSON a medias mientras Astraura sigue
          // generando.
          setStreamText(formatAssistantText(acc));
          // Alimenta la voz con el TOKEN CRUDO (no el saneado): el motor de
          // voz (`streaming-voice.ts`) tiene su PROPIA higiene — cabeceras,
          // bloques de código y directivas — y necesita ver los tokens en el
          // orden real en que llegan para trocear cláusulas correctamente.
          voice.feed(delta);
        },
      });

      // Vacía lo que quedó pendiente en el buffer (la última cláusula, que no
      // cerró con puntuación antes de que el stream terminara).
      voice.flush();

      // Las directivas se ejecutan SIEMPRE sobre el texto CRUDO (`acc`), antes
      // de sanear nada — el saneado de abajo es solo para lo que se MUESTRA y
      // se GUARDA, nunca debe afectar a qué se ejecuta.
      const directives = parseDirectives(acc);
      if ((directives.length > 0 || llevaDirectivaBot(acc)) && aurora) {
        await aurora.runDirectives(acc);
      }
      // Texto saneado para GUARDAR: sin directivas (ya ejecutadas arriba),
      // sin cabeceras de personalidad duplicadas, sin "\n" literales sueltos
      // (ver `chat-format.ts`). Se comprueba ESTO (no `acc.trim()`) porque una
      // respuesta que sea SOLO una directiva (p.ej. "[[ACCION: abrir_pizarra
      // {}]]" sin ninguna frase alrededor) no debe dejar una burbuja vacía en
      // el chat — la acción ya se ejecutó arriba, no hay nada más que mostrar.
      const cleanText = formatAssistantText(acc);
      if (cleanText) {
        const meta = metaFromRoute(res?.route, provider, Date.now() - startedAt);
        // Snapshot de las preferencias 1.58 de ESTE turno (Tareas 2+3): así
        // «Regenerar» puede reproducir EXACTAMENTE esta selección más
        // adelante aunque la bandeja, para entonces, ya haya cambiado — el
        // bug del original era justo el contrario (regenerar la perdía).
        const metaToSave: AuroraMessageMeta & { astr158Turn?: Astraura158Selection; ajustesTurno?: AjustesManualRespuesta } = {
          ...meta,
          ...(effectiveSel ? { astr158Turn: effectiveSel } : {}),
          // Snapshot de «Más ajustes» de ESTE turno (mismo motivo que astr158Turn
          // arriba): sólo si algo era manual — 100% automático no deja rastro,
          // que es justo lo que `turnAjustesFromMeta` espera para ese caso.
          ...(!esTodoAutomatico(ajustesTurno) ? { ajustesTurno } : {}),
        };
        await appendUnifiedMessage({
          role: "assistant",
          text: cleanText,
          convId,
          kind: "aurora",
          surface: "agent",
          source: meta.provider ?? provider.label,
          meta: metaToSave,
        });
        // NOTA: aquí YA NO se llama a `speakAuroraReply(acc, …)`. La voz ya
        // sonó EN VIVO arriba (`voice.feed`/`voice.flush`); volver a leer el
        // texto completo ahora la duplicaría (y volvería a "separarse").
      }
    } catch (err) {
      // Se detuvo a mitad (botón «Detener», o el plazo máximo aproximado del
      // popover «Más ajustes») o falló: no se lee en voz alta un mensaje roto
      // o incompleto — se descarta lo que quedó en el buffer.
      voice.stop();
      // «Más ajustes» — tiempo máximo aproximado (Tarea 3): distingue "se
      // acabó el plazo elegido" de un «Detener» manual o un fallo real, para
      // una nota honesta en vez del mensaje crudo del AbortError.
      const porPlazo = deadlineHitRef.current;
      const msg = porPlazo
        ? `Se alcanzó el tiempo máximo aproximado elegido (≤${formatMsAprox(resuelto.plazoMs ?? 0)}): esta es la respuesta parcial obtenida hasta ese punto.`
        : (err as Error).message;
      // Mismo saneado que el camino feliz (ver arriba): si el corte llegó a
      // mitad de una directiva, el fragmento crudo (JSON sin cerrar incluido)
      // no debe quedar pegado al aviso de error.
      const cleanText = formatAssistantText(acc);
      const notaIcono = porPlazo ? "⏱" : "⚠";
      if (cleanText) {
        await appendUnifiedMessage({
          role: "assistant",
          text: `${cleanText}\n\n${notaIcono} ${msg}`,
          convId,
          kind: "aurora",
          surface: "agent",
          source: provider.label,
          meta: { provider: provider.label, model: provider.defaultModel },
        });
      } else {
        await appendUnifiedMessage({
          role: "assistant",
          text: `${notaIcono} ${msg}`,
          convId,
          kind: "aurora",
          surface: "agent",
          meta: { local: true, provider: "Astraura (error)" },
        });
      }
      if (porPlazo) toast.info(msg);
      else toast.error(`Error: ${msg}`);
    } finally {
      if (deadlineTimer) clearTimeout(deadlineTimer);
      deadlineHitRef.current = false;
      setStreaming(false);
      setStreamText("");
      abortRef.current = null;
    }
  }

  async function handleSend(override?: string) {
    const typed = (override ?? inputValue).trim();
    const atts = pendingAttachments;
    const text = typed || (atts.length ? summarizeAttachments(atts) : "");
    if (!text || streaming) return;

    setInputValue("");
    setPendingAttachments([]);
    if (composerRef.current) composerRef.current.style.height = "44px";

    let convId = conv.activeId;
    if (!convId) {
      const created = await ensureActiveConversation({
        title: titleFromText(text),
        kind: "aurora",
        surface: "agent",
      });
      convId = created.id;
      conv.setActive(created.id);
    }

    await appendUnifiedMessage({
      role: "user",
      text,
      convId,
      kind: "aurora",
      surface: "agent",
      attachments: atts.length ? atts : undefined,
    });

    if (!activeProviderConfig) {
      await appendUnifiedMessage({
        role: "assistant",
        text: "Aún no tienes un proveedor de IA configurado. Ve a Ajustes → IA & Modelos y añade Ollama (local) u otro proveedor con tu propia clave.",
        convId,
        kind: "aurora",
        surface: "agent",
        meta: { local: true, provider: "Astraura (respuesta local)" },
      });
      return;
    }

    const systemPieces = await buildSystemPieces(atts);
    try {
      getOpenHumanEngine().ingest(text, "chat", `chat-${Date.now()}`);
    } catch { /* defensivo: la ingesta nunca debe romper el envío */ }

    const history: ChatMessage[] = [
      { role: "system", content: systemPieces.join("\n\n---\n\n") },
      ...cloudMessages
        .filter((m) => m.role !== "system" && m.text.trim() && m.text !== text)
        .map<ChatMessage>((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.text,
        })),
      { role: "user", content: text },
    ];

    // «Más ajustes»: se aplican a ESTE turno tal cual están en el popover del
    // compositor. Salvo «Recordar para este chat», rigen sólo el PRÓXIMO
    // mensaje — se resetean a automático justo después de enviarlo (ver el
    // JSDoc de cabecera de `ajustes-respuesta.ts` para el porqué de este
    // diseño). El badge desaparece del compositor en el mismo momento en que
    // el usuario ve que "ya se aplicaron".
    const ajustesDeEsteTurno = ajustesManual;
    await runAssistantTurn(convId, history, readAstraura158Selection(convId), ajustesDeEsteTurno);
    if (!recordarAjustes) setAjustesManual(ajustesAutomaticosPorDefecto());
  }

  /**
   * «Regenerar» (Tarea 2): vuelve a pedir la respuesta al MISMO mensaje de
   * usuario que disparó `msg`, con el MISMO historial previo — pero
   * conservando las preferencias 1.58 de AQUEL turno (`turnSelectionFromMeta`),
   * no las que estén activas ahora mismo en la bandeja. El bug del original
   * era justo el contrario: regenerar perdía la configuración del turno.
   *
   * `ajustesOverride` (Tarea 2 del popover «Ajustar»): cuando viene de
   * «Ajustar y regenerar», usa la selección que el usuario acaba de elegir en
   * ESE popover en vez de la de aquel turno. Sin override, conserva el mismo
   * criterio que ya usaba `turnSel` para 1.58: lo que aquel turno guardó
   * (`turnAjustesFromMeta`), o automático si fue 100% automático.
   */
  async function handleRegenerate(msg: AgentRenderMsg, ajustesOverride?: AjustesManualRespuesta) {
    if (streaming) return;
    const convId = conv.activeId;
    if (!convId) return;

    // El turno de usuario que disparó ESTA respuesta: el último "user" antes
    // de ella en su propio historial (mismo criterio que ya usa
    // `MessageActionBar.handleRetry` para "Reintentar").
    const upto = msg.history.slice(0, -1);
    let userText = "";
    let cutIdx = upto.length;
    for (let i = upto.length - 1; i >= 0; i--) {
      if (upto[i].role === "user") {
        userText = upto[i].text;
        cutIdx = i;
        break;
      }
    }
    if (!userText) {
      toast.error("No se encontró el mensaje de usuario de este turno.");
      return;
    }
    if (!activeProviderConfig) {
      toast.error("Aún no tienes un proveedor de IA configurado.");
      return;
    }

    const ajustesTurno = ajustesOverride ?? turnAjustesFromMeta(msg.meta) ?? ajustesAutomaticosPorDefecto();
    toast.success(
      ajustesOverride
        ? "Regenerando con los ajustes elegidos…"
        : "Regenerando con las preferencias de aquel turno…",
    );

    const systemPieces = await buildSystemPieces([]);
    const messagesForModel: ChatMessage[] = [
      { role: "system", content: systemPieces.join("\n\n---\n\n") },
      ...upto
        .slice(0, cutIdx)
        .filter((h) => h.text?.trim())
        .map<ChatMessage>((h) => ({ role: h.role === "aurora" ? "assistant" : "user", content: h.text })),
      { role: "user", content: userText },
    ];

    await runAssistantTurn(convId, messagesForModel, turnSelectionFromMeta(msg.meta), ajustesTurno);
  }

  /**
   * «Bifurcar en un chat nuevo» (Tarea 2): crea una conversación nueva con el
   * historial hasta `msg` incluido (ya viene así en `msg.history`) y navega a
   * ella. Reutiliza las funciones del OS para conversaciones — nada de
   * almacenamiento propio.
   */
  async function handleBranch(msg: AgentRenderMsg) {
    if (streaming) return;
    const entries = msg.history.filter((h) => h.text?.trim());
    if (!entries.length) return;
    const sourceConvId = conv.activeId;

    try {
      const firstUserText = entries.find((h) => h.role === "user")?.text || msg.content;
      const created = await conv.create({
        title: titleFromText(firstUserText),
        kind: "aurora",
        surface: "agent",
      });

      // Timestamps NUEVOS y crecientes — NO los originales: `client_id` sale
      // de (rol, ts, texto) SIN el id de conversación (`clientIdFor` en
      // conversations.ts); reusar el `ts` de origen generaría el MISMO
      // client_id que el mensaje de la conversación fuente, y el upsert
      // (`onConflict: user_id,client_id`) lo descartaría como "ya existe" —
      // nunca llegaría a guardarse en la rama nueva.
      const baseTs = Date.now();
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        // eslint-disable-next-line no-await-in-loop
        await appendUnifiedMessage({
          role: e.role === "aurora" ? "assistant" : "user",
          text: e.text,
          ts: baseTs + i,
          convId: created.id,
          kind: "aurora",
          surface: "agent",
        });
      }
      if (sourceConvId) await patchChatConfig(created.id, { branchedFrom: sourceConvId });

      toast.success("Chat bifurcado: continúas esta conversación en un hilo nuevo.");
    } catch (e) {
      toast.error(`No se pudo bifurcar el chat: ${(e as Error).message}`);
    }
  }

  function handleStop() {
    abortRef.current?.abort();
    // Detener la generación también vacía la COLA de voz encolada: si no, las
    // cláusulas que ya se habían encolado de la respuesta cortada seguirían
    // sonando después del corte — la generación de texto se detuvo, pero la
    // voz seguiría "terminando" un mensaje que ya no va a completarse.
    // `interrupt()` vacía la cola entera y cancela lo que esté sonando (ver
    // engine.ts); la voz nunca debe romper el botón «Detener».
    try { aurora?.interrupt?.(); } catch { /* */ }
  }

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [cloudMessages, streamText]);

  const messages = useMemo<AgentRenderMsg[]>(() => {
    const base: AgentRenderMsg[] = cloudMessages
      .filter((m) => m.role !== "system" || isConfigChangeMessage(m.role, m.text, m.meta))
      .map((m, i, arr) => {
        if (isConfigChangeMessage(m.role, m.text, m.meta)) {
          return { id: m.id, role: "system", content: m.text, ts: m.ts, meta: m.meta, history: [], timestamp: "", configChange: true };
        }
        return {
          id: m.id,
          role: (m.role === "assistant" ? "agent" : "user") as AgentRenderMsg["role"],
          content: m.text,
          ts: m.ts,
          meta: m.meta,
          attachments: m.attachments,
          history: arr.slice(0, i + 1).map((e) => ({ role: e.role === "assistant" ? "aurora" : "user", text: e.text, ts: e.ts })),
          timestamp: (() => {
            try { return new Date(m.ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }); }
            catch { return ""; }
          })(),
        };
      });
    if (base.length === 0 && !streaming) {
      base.push({
        id: "placeholder",
        role: "agent",
        content: "Sistemas neurales activos. Escribe aquí o háblale a Aurora desde el orbe: es la **misma conversación**. Elige un proveedor de IA en Ajustes → IA & Modelos para conversar de verdad.",
        timestamp: "Ahora",
        ts: Date.now(),
        meta: undefined,
        history: [],
      });
    }
    if (streaming) {
      base.push({ id: "streaming", role: "agent", content: streamText, timestamp: "", ts: Date.now(), pending: true, meta: undefined, history: [] });
    }
    return base;
  }, [cloudMessages, streaming, streamText]);

  const fullscreenHref = `/agent/chat${conv.activeId ? `?id=${conv.activeId}` : ""}`;

  // ── Interfaz del chat (idéntica en ambas variantes) ──
  const chatColumn = (
    // min-h-0 (además de min-w-0): esta columna es hermana de ChatNeuralSidebar
    // dentro de una fila (`md:flex-row` en el wrapper de más abajo). Sin
    // min-h-0, el alto "auto" por defecto de un hijo flex se calcula por su
    // CONTENIDO (aquí, el hilo de mensajes) en vez de por el hueco que le
    // corresponde al estirarse (`align-items:stretch`) — con una conversación
    // larga eso empuja la columna (y de paso la fila entera) más alta de lo
    // que cabe, y el `overflow-hidden` del TabsContent que la envuelve
    // (TAB_FILL, agent/page.tsx) recorta el sobrante en vez de dejar que el
    // ScrollArea de abajo, que sí es quien debe scrollear, lo resuelva.
    <div className="flex-1 flex flex-col rounded-xl border bg-background/50 overflow-hidden shadow-sm relative min-w-0 min-h-0 w-full max-w-full box-border">
      {/* Indicador ANIMADO de procesamiento de voz (Adenda V2-VOZ): flota sobre el
          hilo mientras el sistema de voz da voz a la respuesta. */}
      <VoiceProcessingIndicator variant="float" />
      {/* (2026-09-26 · móvil) Una sola fila: botones de 36 px y sin saltos de línea. */}
      <div className="absolute top-2 right-2 left-2 sm:top-3 sm:right-3 sm:left-auto z-10 flex flex-nowrap sm:flex-wrap items-center justify-end gap-1.5 sm:gap-2 max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-1.5rem)] max-sm:[&>button]:size-9 max-sm:[&>a]:size-9">
        {/* AST1113A: el motor y el modelo con los que habla ESTE chat, junto al chat (antes era un chip en la
            cabecera de /agent, lejos de la conversación). Es el proveedor que se usará en el próximo envío; lo
            que respondió de verdad cada mensaje lo dice su línea de proceso. */}
        {activeProviderConfig ? (
          <span
            role="button"
            tabIndex={0}
            data-testid="chip-motor-chat"
            aria-expanded={chipMotorAbierto}
            aria-label={`Motor de este chat: ${activeProviderConfig.label} · modelo ${activeProviderConfig.defaultModel}. ${chipMotorAbierto ? "Toca para recogerlo" : "Toca para verlo entero"}`}
            title={`${activeProviderConfig.label} · ${activeProviderConfig.defaultModel}`}
            onClick={() => setChipMotorAbierto((v) => !v)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setChipMotorAbierto((v) => !v); }
            }}
            className={cn(
              "mr-auto inline-flex min-w-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/40",
              chipMotorAbierto ? "whitespace-normal" : "whitespace-nowrap",
              PROVIDERS[activeProviderConfig.id]?.info.local
                ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                : "border-blue-500/50 bg-blue-500/10 text-blue-300",
            )}
          >
            {PROVIDERS[activeProviderConfig.id]?.info.local ? <Cpu className="h-3 w-3 shrink-0" /> : <Cloud className="h-3 w-3 shrink-0" />}
            <span className={chipMotorAbierto ? "min-w-0 break-words [overflow-wrap:anywhere]" : "truncate"}>
              {activeProviderConfig.label} · {activeProviderConfig.defaultModel}
            </span>
          </span>
        ) : (
          <Link
            href="/settings"
            data-testid="chip-motor-chat"
            className="mr-auto inline-flex min-w-0 items-center rounded-full border border-amber-500/50 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20 max-sm:!size-auto"
          >
            <span className="truncate">Configura un proveedor de IA →</span>
          </Link>
        )}
        {fullscreen ? (
          <>
            {/* Volver al estudio */}
            <Button asChild variant="outline" size="icon" className="shrink-0 bg-card/60 backdrop-blur border-border/50 cursor-pointer" title="Volver al estudio Astraura">
              <Link href="/agent"><ArrowLeft className="w-4 h-4" /></Link>
            </Button>
            {/* Menú lateral en móvil */}
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 bg-card/60 backdrop-blur border-border/50 cursor-pointer md:hidden"
              title="Navegación (espacios, folders y chats)"
              aria-label="Abrir navegación"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </Button>
          </>
        ) : (
          <>
            {/* Móvil: hamburguesa → drawer (sustituye al selector de conversación). */}
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 bg-card/60 backdrop-blur border-border/50 cursor-pointer lg:hidden"
              title="Navegación (espacios, folders y chats)"
              aria-label="Abrir navegación"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </Button>
            {/* Nueva conversación (rápido, móvil). */}
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 bg-card/60 backdrop-blur border-border/50 cursor-pointer lg:hidden"
              title="Nueva conversación"
              onClick={() => void conv.create({ kind: "aurora", surface: "agent" })}
            >
              <Plus className="w-4 h-4" />
            </Button>
            {/* Abrir en pantalla completa. */}
            <Button
              variant="outline"
              size="icon"
              className="shrink-0 bg-card/60 backdrop-blur border-border/50 cursor-pointer"
              title="Abrir el chat actual en pantalla completa"
              aria-label="Abrir en pantalla completa"
              onClick={() => router.push(fullscreenHref)}
            >
              <Maximize2 className="w-4 h-4" />
            </Button>
            {/* Ir al panel Nexus (uso del sistema). */}
            <Button asChild variant="outline" size="icon" className="shrink-0 bg-card/60 backdrop-blur border-border/50 cursor-pointer" title="Panel Nexus · uso del sistema">
              <Link href="/agent?tab=nexus"><LayoutDashboard className="w-4 h-4" /></Link>
            </Button>
          </>
        )}
        {activePersona && (
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-medium text-fuchsia-100" title="Personalidad activa de Astraura en este chat">
            <Sparkles className="h-3 w-3 text-fuchsia-300" /> {activePersona.name}
          </span>
        )}
        <ChatHeaderOptions context="astraura" convId={conv.activeId ?? null} />
      </div>

      <ScrollArea className="flex-1 p-2.5 sm:p-4" ref={scrollRef}>
        <div className="flex flex-col gap-3 sm:gap-4 max-w-3xl mx-auto pt-14 sm:pt-12">
          {!conv.activeId ? (
            // GEN1114F (revisión del 13-11, 360×640): más compacto en móvil y con aire debajo, para que
            // «Abrir navegación» no quede cortado por el borde del hilo.
            <div data-testid="chat-sin-conversacion" className="flex flex-col items-center text-center gap-3 sm:gap-4 pt-2 pb-6 sm:py-14 px-2">
              <span className="grid place-items-center h-11 w-11 sm:h-14 sm:w-14 rounded-2xl bg-gradient-to-tr from-primary/25 to-fuchsia-500/25 border border-white/10">
                <Bot className="w-6 h-6 sm:w-7 sm:h-7 text-primary" />
              </span>
              <div className="space-y-1">
                <h3 className="text-base font-semibold text-white">Sin conversación activa</h3>
                <p className="max-w-md text-[13px] sm:text-sm leading-snug text-white/50">
                  Escribe abajo para empezar un chat nuevo con Astraura, o abre la navegación para elegir un espacio de trabajo, una carpeta o un chat.
                </p>
              </div>
              <Button variant="outline" className="min-h-11 shrink-0 gap-2 border-white/15 bg-white/[0.03] cursor-pointer" onClick={() => setDrawerOpen(true)}>
                <Menu className="w-4 h-4" /> Abrir navegación
              </Button>
            </div>
          ) : messages.map((msg, i) => (
            msg.configChange ? (
              <ConfigChangeNotice key={msg.id ?? i} text={msg.content} />
            ) : (
              <div key={msg.id ?? i} className={`flex gap-3 max-sm:gap-2 ${msg.role === "user" ? "flex-row-reverse" : ""}`}>
                <Avatar className="w-8 h-8 border border-white/10 max-sm:hidden">
                  {msg.role === "agent" ? (
                    <AvatarFallback className="bg-primary/20 text-primary"><Bot className="w-4 h-4" /></AvatarFallback>
                  ) : (
                    <AvatarFallback className="bg-muted/40 text-xs">Tú</AvatarFallback>
                  )}
                </Avatar>
                <div className={`group relative p-3 rounded-2xl max-w-[86%] max-sm:max-w-[94%] [overflow-wrap:anywhere] sm:max-w-[80%] min-w-0 break-words text-sm shadow-sm ${msg.role === "user" ? "bg-primary text-primary-foreground rounded-tr-none" : "bg-card border rounded-tl-none"}`}>
                  <MessageRenderer text={msg.content} compact={msg.role === "user"} />
                  <MessageAttachmentChips attachments={msg.attachments} />
                  {msg.pending && <span className="inline-block w-2 h-4 ml-1 bg-primary/70 animate-pulse align-middle" />}
                  {/* Chip «proceso» honesto: qué fuente/modelo respondió de
                      verdad (llega del RouteRecord del router, no del proveedor
                      configurado). Solo en respuestas de Astraura. */}
                  {!msg.pending && msg.role === "agent" && msg.meta && (
                    <ProcessLine
                      meta={msg.meta}
                      onOpenFull={() => setProcess({ open: true, meta: msg.meta ?? undefined })}
                    />
                  )}
                  {!msg.pending && msg.meta && (
                    <MessageActionBar
                      payload={{
                        role: msg.role === "user" ? "user" : "aurora",
                        text: msg.content,
                        ts: msg.ts ?? Date.now(),
                        meta: msg.meta,
                        history: [],
                      }}
                      onViewProcess={(meta) => setProcess({ open: true, meta })}
                    />
                  )}
                  {/* Regenerar / bifurcar (Tarea 2): sólo en respuestas REALES de
                      Astraura (msg.meta descarta el placeholder de bienvenida y el
                      streaming en curso, igual que MessageActionBar arriba). */}
                  {!msg.pending && msg.role === "agent" && msg.meta && (
                    <div
                      className={cn(
                        "mt-1 flex items-center gap-1 transition-opacity",
                        ajustarMsg?.id === msg.id ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                      )}
                    >
                      <ChatMessageActions
                        onRegenerate={() => void handleRegenerate(msg)}
                        onBranch={() => void handleBranch(msg)}
                        busy={streaming}
                      />
                      {/* «Ajustar y regenerar» (Tarea 2): reutiliza el MISMO popover
                          del compositor, precargado con lo que aquel turno usó de
                          verdad (`turnAjustesFromMeta`) — o automático si lo fue. */}
                      <AjustesRespuestaPopover
                        open={ajustarMsg?.id === msg.id}
                        onOpenChange={(o) =>
                          setAjustarMsg(o ? { id: msg.id, valor: turnAjustesFromMeta(msg.meta) ?? ajustesAutomaticosPorDefecto() } : null)
                        }
                        value={ajustarMsg?.id === msg.id ? ajustarMsg.valor : (turnAjustesFromMeta(msg.meta) ?? ajustesAutomaticosPorDefecto())}
                        onChange={(next) => setAjustarMsg({ id: msg.id, valor: next })}
                        disabled={streaming}
                        title="Ajustar y regenerar esta respuesta"
                        triggerLabel="Ajustar y regenerar esta respuesta"
                        triggerClassName="h-6 w-6 rounded-md border-none bg-transparent text-muted-foreground hover:bg-white/10 hover:text-white"
                        triggerChildren={<SlidersHorizontal className="h-3.5 w-3.5" />}
                        footer={
                          <Button
                            size="sm"
                            className="w-full"
                            disabled={streaming}
                            onClick={() => {
                              const elegido = ajustarMsg?.id === msg.id ? ajustarMsg.valor : ajustesAutomaticosPorDefecto();
                              setAjustarMsg(null);
                              void handleRegenerate(msg, elegido);
                            }}
                          >
                            Regenerar con estos ajustes
                          </Button>
                        }
                      />
                    </div>
                  )}
                  {/* Nota de voz (Adenda 87): mini reproductor del audio que sonó +
                      «Regenerar voz». Solo en respuestas de Astraura con contenido.
                      `convId` (Adenda 87-bis): permite encontrar el audio en la
                      nube si esta neurona no lo generó ella misma (sync en cuenta). */}
                  {!msg.pending && msg.role === "agent" && msg.content.trim() && (
                    <VoiceNoteBar text={msg.content} convId={conv.activeId} />
                  )}
                </div>
              </div>
            )
          ))}
        </div>
        <MessageProcessModal
          open={process.open}
          meta={process.meta as never}
          onOpenChange={(o) => setProcess((p) => ({ ...p, open: o }))}
        />
      </ScrollArea>

      <div className="p-2.5 sm:p-4 border-t bg-background/40 backdrop-blur-md space-y-2">
        {activeProviderConfig?.encryptedKey && (
          <div className="flex gap-2 max-w-3xl mx-auto items-center">
            <Lock className="w-3 h-3 text-amber-400 shrink-0" />
            <Input
              type="password"
              placeholder="Frase de paso (descifra tu clave de API)"
              className="flex-1 bg-background/50 text-xs h-8"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
          </div>
        )}
        {pendingAttachments.length > 0 && (
          <div className="max-w-3xl mx-auto">
            <PendingAttachmentChips items={pendingAttachments} onRemove={removeAttachment} />
          </div>
        )}
        {/* Bandeja de personalidades activas (Tarea 3): colapsable, sobre el
            cuadro de escritura. Su selección viaja como menciones ocultas al
            proveedor Astraura 1.58-bit (ver `withAstraura158Hint`); con
            cualquier otro proveedor activo simplemente no hace nada. */}
        <div className="max-w-3xl mx-auto w-full">
          <ChatPersonalityTray
            convId={conv.activeId}
            activeProviderId={activeProviderConfig?.id ?? null}
            defaultPersonaId={astr158DefaultPersonaId}
          />
        </div>
        {/* Insignia de «Más ajustes» (sólo si algo NO es automático): un clic la
            resetea. Fila propia sobre el compositor — mismo patrón que la fila
            de adjuntos pendientes de arriba (`space-y-2` del contenedor). */}
        {badgeAjustes && (
          <div className="mx-auto flex w-full max-w-4xl justify-end">
            <AjustesRespuestaBadge texto={badgeAjustes} onReset={handleResetAjustes} />
          </div>
        )}
        {/* Cuadro de escritura (2026-09-05): a tamaño de conversación —área de texto que
            crece hasta seis líneas (Enter envía, Mayús+Enter salta de línea), botones de
            40 px y letra de 15 px— en vez del input de una línea de 36 px que se veía
            «reducido» al pie de la página. */}
        {/* pb extra bajo el compositor (Ola 278 · CH1): garantiza 8 px + zona segura
            inferior aunque el dock aparezca por debajo en algunas configuraciones. */}
        {/* (2026-09-26 · móvil) Bajo 640 px el cuadro de texto ocupa su propia fila a todo el
            ancho y los botones van debajo, con «Enviar» a la derecha: antes quedaba en 60 px. */}
        <div className="mx-auto flex w-full max-w-4xl flex-wrap sm:flex-nowrap items-end gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 pb-[calc(env(safe-area-inset-bottom)+8px)] backdrop-blur-sm" data-testid="chat-composer">
          <ChatAttachButton
            onPick={(picked) => setPendingAttachments((prev) => [...prev, ...picked])}
            folder="aurora"
            className="mb-0.5 size-10 shrink-0 rounded-full border border-white/12 bg-white/[0.03] text-white/70 hover:border-white/25 hover:text-white"
          />
          <ChatVoiceButtons
            convId={conv.activeId ?? null}
            onInterim={(t) => setInputValue(t)}
            onFinal={(t) => { setInputValue(""); void handleSend(t); }}
            className="mb-0.5 shrink-0"
            buttonClassName="size-10"
          />
          <textarea
            ref={composerRef}
            rows={1}
            placeholder={pantallaChica ? `Escribe a ${DEFAULT_AGENT.name}…` : `Conversando con ${DEFAULT_AGENT.name}${activeProviderConfig ? ` vía ${activeProviderConfig.label}` : ""}...`}
            className="max-sm:order-first max-sm:basis-full max-sm:w-full max-h-44 min-h-[44px] flex-1 resize-none rounded-xl border border-white/10 bg-background/50 px-4 py-3 text-[15px] leading-6 text-white placeholder:text-white/40 focus:border-violet-400/50 focus:outline-none focus:ring-2 focus:ring-violet-500/30 disabled:opacity-60"
            value={inputValue}
            onChange={(e) => { setInputValue(e.target.value); ajustarAlturaComposer(e.target); }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (!streaming) void handleSend();
              }
            }}
            disabled={streaming}
            aria-label="Mensaje para Astraura"
          />
          {/* «Más ajustes» — esfuerzo, tipo de respuesta y tiempo máximo
              aproximado de la PRÓXIMA respuesta (o de las siguientes, si se
              marca «Recordar para este chat»). Ver `resolverAjustes` para cómo
              se traduce a maxTokens/sesgo de ruta/instrucción/plazo. */}
          <AjustesRespuestaPopover
            value={ajustesManual}
            onChange={handleAjustesChange}
            remember={recordarAjustes}
            onRememberChange={handleRecordarChange}
            canRemember={!!conv.activeId}
            disabled={streaming}
          />
          {streaming ? (
            <Button onClick={handleStop} variant="destructive" className="mb-0.5 h-10 shrink-0 gap-2 px-4 max-sm:ml-auto">
              <Square className="w-4 h-4" /> Detener
            </Button>
          ) : (
            <Button onClick={() => handleSend()} className="mb-0.5 h-10 w-12 shrink-0 gap-2 max-sm:ml-auto" disabled={!inputValue.trim() && pendingAttachments.length === 0} aria-label="Enviar">
              <Send className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  // ── Drawer lateral móvil (compartido por ambas variantes) ──
  const drawer = drawerOpen ? (
    <div className="fixed inset-0 z-[80] flex" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
      <div className="relative z-10 h-full w-[86vw] max-w-sm border-r border-white/10 bg-background/95 p-3 shadow-2xl flex flex-col">
        <div className="mb-2 flex items-center justify-between shrink-0">
          <span className="text-sm font-semibold text-white">Navegación</span>
          <button onClick={() => setDrawerOpen(false)} className="rounded-md p-1 text-white/50 hover:text-white" aria-label="Cerrar">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <ChatNavPanel onNavigate={() => setDrawerOpen(false)} />
        </div>
      </div>
    </div>
  ) : null;

  // ── PANTALLA COMPLETA: barra lateral colapsable + chat ──
  if (fullscreen) {
    return (
      // h-full min-h-0 (Ola 278 · CH1): el contenedor raíz debe llenar el alto que
      // el layout de la página mida (page.tsx), y solo el ScrollArea interior hace
      // scroll. Sin min-h-0 el alto por contenido empujaría el compositor fuera.
      <div className={cn("flex h-full min-h-0 w-full gap-3", className)}>
        {navCollapsed ? (
          <button
            onClick={() => setNavCollapsed(false)}
            title="Mostrar navegación"
            aria-label="Mostrar navegación"
            className="hidden md:flex h-9 w-9 shrink-0 items-center justify-center self-start rounded-lg border border-white/10 bg-white/[0.03] text-white/70 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <PanelLeftOpen className="w-4 h-4" />
          </button>
        ) : (
          <div className="hidden md:flex w-72 shrink-0 flex-col gap-2 rounded-xl border border-white/10 bg-background/40 p-2 min-h-0">
            <div className="flex items-center justify-between px-1 shrink-0">
              <span className="text-xs font-semibold text-cyan-100">Navegación</span>
              <button
                onClick={() => setNavCollapsed(true)}
                title="Colapsar navegación"
                aria-label="Colapsar navegación"
                className="rounded-md p-1 text-white/50 hover:text-white cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <ChatNavPanel />
            </div>
          </div>
        )}
        {chatColumn}
        {drawer}
      </div>
    );
  }

  // ── EMBEBIDO: barra fija (≥lg) + chat + drawer móvil ──
  return (
    <div className={cn("flex-1 flex flex-col md:flex-row gap-4 md:gap-6 min-h-0 w-full max-w-full box-border", className)}>
      <ChatNeuralSidebar />
      {chatColumn}
      {drawer}
    </div>
  );
}

export default ChatSurface;
