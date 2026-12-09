"use client";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import {
  Maximize2,
  Minimize2,
  ChevronUp,
  ChevronDown,
  Search,
  Filter,
  Settings,
  Send,
  Paperclip,
  Mic2,
  Sparkles,
  MessageSquare,
  Users,
  Bot,
  Building2,
  AlertCircle,
  CheckCircle,
  XCircle,
  HelpCircle,
  ExternalLink,
  Copy,
  Reply,
  Pin,
  MoreHorizontal,
  Loader2,
  X,
} from "lucide-react";

import { ChatSurface } from "@/components/agent/chat-surface";
import { ChatHeaderOptions } from "@/components/aurora/chat-header-options";
import { ChatAttachButton, PendingAttachmentChips } from "@/components/aurora/chat-attach-button";
import { ChatVoiceButtons } from "@/components/aurora/chat-voice-buttons";
import { ChatPersonalityTray, readAstraura158Selection } from "@/components/agent/chat-personality-tray";
import { AjustesRespuestaPopover, AjustesRespuestaBadge, readAjustesRespuestaChat, persistAjustesRespuestaChat } from "@/components/aurora/ajustes-respuesta-popover";
import {
  ajustesAutomaticosPorDefecto,
  esTodoAutomatico,
  resolverAjustes,
  type AjustesManualRespuesta,
} from "@/lib/astraura/ajustes-respuesta";
import { useAiConversations, useAiMessages, appendMessage as appendUnifiedMessage, ensureActiveConversation, titleFromText, setActiveChatLogEnabled } from "@/lib/aurora/conversations";
import { astrauraChat, type RouteRecord } from "@/ai/astraura/router";
import { composeAuroraSystem, getChatConfig, resolveTurnPersona } from "@/lib/aurora/turn";
import { patchChatConfig } from "@/lib/aurora/config-change";
import { buildAttachmentsContext, summarizeAttachments, type UniversalAttachment } from "@/lib/aurora/attachments";
import type { AuroraMessageMeta } from "@/lib/aurora/engine";
import { parseDirectives } from "@/lib/aurora/actions";
import { formatAssistantText } from "@/lib/aurora/chat-format";
import { loadConfigs, getActiveProviderId } from "@/ai/client/providerStore";
import { PROVIDERS } from "@/ai/providers";
import { persona158For } from "@/ai/providers/astraura-158";
import { createStreamingVoice, type StreamingVoicePersona } from "@/lib/aurora/streaming-voice";
import { emitirVectorPorClausula } from "@/lib/aurora/vector-por-clausula";
import { buildSystemContext, snapshotToSystemPrompt } from "@/hermes-integration/system-context";
import { getLivingGraphStore } from "@/hermes-integration/living-graph-store";
import { getOpenHumanEngine } from "@/hermes-integration/openhuman-bridge";
import { useCalendar, eventDateTimeMs } from "@/contexts/calendar-context";
import { canalesEspecializadosOrdenados, canalPorPuenteAstraura, PERFILES_CANALES, type IdCanalEspecializado, type PerfilCanalEspecializado } from "@/lib/mando/canales-especializados";
import { VoiceProcessingIndicator } from "@/components/aurora/voice-processing-indicator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";


import { Toast } from "sonner";

const DEFAULT_AGENT = {
  name: "Núcleo StarSeed",
  systemPrompt: "Eres el núcleo operativo de StarSeed...",
  temperature: 0.7,
};
const DEFAULT_RULES = [
  { name: "Código Abierto", content: "Todo código generado debe ser Open Source (MIT)." },
  { name: "Tono Pacífico", content: "Mantener un tono diplomático y constructivo." },
];

export type GenesisChannel = "principal" | "general" | "audiovisual" | "contactos" | "genesis" | "poligenesis" | "avisos-directores";

export interface GenesisChatSurfaceProps {
  channel: GenesisChannel;
  variant?: "embedded" | "fullscreen";
  className?: string;
  initialConvId?: string | null;
  defaultFullscreen?: boolean;
  defaultCollapsed?: boolean;
  hasGenesisChat?: boolean;
  groups?: Array<{ id: string; nombre: string; tipo: "grupo" | "pagina"; rango: number }>;
  onChannelChange?: (channel: GenesisChannel) => void;
}

const CANALES_ORDEN: GenesisChannel[] = ["principal", "general", "audiovisual", "contactos", "genesis", "poligenesis", "avisos-directores"];

function metaFromRoute(
  route: RouteRecord | undefined,
  fallback: { label?: string; defaultModel?: string } | undefined,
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

function foldPersonaName(raw: string): string {
  return raw
    .split("(")[0]
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function resolveStreamingPersona(name: string): StreamingVoicePersona | null {
  const target = foldPersonaName(name);
  if (!target) return null;
  // This would normally use listPersonalityProfiles() but we keep it simple for the component
  return null;
}

function computeVoiceEnabled(convId: string | null | undefined): boolean {
  const cfg = getChatConfig(convId);
  if (cfg.voice === false) return false;
  return true;
}

function withAstraura158Hint(messages: { role: string; content: string }[], sel: unknown): { role: string; content: string }[] {
  // Simplified - would normally use astraura158MentionHint
  return messages;
}

function formatMsAprox(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

function withResponseInstruction(messages: { role: string; content: string }[], instruccion: string): { role: string; content: string }[] {
  if (!instruccion) return messages;
  if (!messages.length || messages[0].role !== "system") {
    return [{ role: "system", content: instruccion }, ...messages];
  }
  const copy = messages.slice();
  copy[0] = { ...copy[0], content: `${copy[0].content}\n\n${instruccion}` };
  return copy;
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

export function GenesisChatSurface({
  channel,
  variant = "embedded",
  className,
  initialConvId,
  defaultFullscreen = false,
  defaultCollapsed = false,
  hasGenesisChat = true,
  groups = [],
  onChannelChange,
}: GenesisChatSurfaceProps) {
  const fullscreen = variant === "fullscreen" || defaultFullscreen;
  const [isFullscreen, setIsFullscreen] = useState(defaultFullscreen);
  const [headerCollapsed, setHeaderCollapsed] = useState(defaultCollapsed);
  const [searchQuery, setSearchQuery] = useState("");
  const [authorFilter, setAuthorFilter] = useState<"all" | "director" | "agent" | "person">("all");
  const [showSettings, setShowSettings] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{ type: string; label: string; onConfirm: () => void } | null>(null);
  const [streamText, setStreamText] = useState("");
  const [inputValue, setInputValue] = useState("");
  const [chipMotorAbierto, setChipMotorAbierto] = useState(false);
  const [pantallaChica, setPantallaChica] = useState(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [configs, setConfigs] = useState<Array<{ id: string; label: string; defaultModel: string; enabled: boolean; encryptedKey?: boolean }>>([]);
  const [activeProviderId, setActiveProviderIdState] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const deadlineHitRef = useRef(false);
  const [process, setProcess] = useState<{ open: boolean; meta?: unknown }>({ open: false });
  const [streaming, setStreaming] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<UniversalAttachment[]>([]);
  const removeAttachment = useCallback((i: number) => {
    setPendingAttachments((prev) => prev.filter((_, idx) => idx !== i));
  }, []);

  const [ajustesManual, setAjustesManual] = useState<AjustesManualRespuesta>(ajustesAutomaticosPorDefecto);
  const [recordarAjustes, setRecordarAjustes] = useState(false);
  const [ajustarMsg, setAjustarMsg] = useState<{ id: string; valor: AjustesManualRespuesta } | null>(null);

  const conv = useAiConversations();
  const cloudMessages = useAiMessages(conv.activeId);
  const calendar = useCalendar();

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 639px)");
    const aplicar = () => setPantallaChica(mq.matches);
    aplicar();
    mq.addEventListener?.("change", aplicar);
    return () => mq.removeEventListener?.("change", aplicar);
  }, []);

  const ajustarAlturaComposer = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(176, Math.max(44, el.scrollHeight))}px`;
  };

  useEffect(() => {
    setConfigs(loadConfigs());
    setActiveProviderIdState(getActiveProviderId());
  }, []);

  useEffect(() => {
    try { registerActiveAuroraChat(conv.activeId ?? null); } catch { }
    return () => { try { registerActiveAuroraChat(null); } catch { } };
  }, [conv.activeId]);

  useEffect(() => {
    if (initialConvId && initialConvId !== conv.activeId) conv.setActive(initialConvId);
  }, [initialConvId]);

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

  const astr158DefaultPersonaId = useMemo(() => {
    try {
      return persona158For(activePersona);
    } catch {
      return "astraura_prime";
    }
  }, [activePersona]);

  const perfilCanal = useMemo(() => {
    if (channel === "genesis" || channel === "poligenesis") return null;
    return canalPorPuenteAstraura(channel === "avisos-directores" ? "avisos-directores" : channel) ?? null;
  }, [channel]);

  const badgeAjustes = resolverAjustes(false, ajustesManual).badge;

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);

  // Channel-specific data
  const [encargosData, setEncargosData] = useState<{ pendientes: number; enProgreso: number; completados: number }>({ pendientes: 0, enProgreso: 0, completados: 0 });
  const [buildsData, setBuildsData] = useState<Array<{ id: string; estado: string; fecha: string }>>([]);
  const [testsData, setTestsData] = useState<Array<{ nombre: string; estado: string; duracion: string }>>([]);
  const [enjambreData, setEnjambreData] = useState<{ agentes: number; tareas: number; bloqueadas: number }>({ agentes: 0, tareas: 0, bloqueadas: 0 });
  const [puertasData, setPuertasData] = useState<Array<{ nombre: string; estado: string }>>([]);
  const [colasData, setColasData] = useState<Array<{ nombre: string; pendientes: number }>>([]);
  const [casosData, setCasosData] = useState<Array<{ id: string; titulo: string; estado: string }>>([]);

  const loadChannelData = useCallback(async () => {
    // Simulate loading channel-specific data
    if (channel === "principal") {
      setEncargosData({ pendientes: 3, enProgreso: 2, completados: 5 });
      setBuildsData([{ id: "build-1", estado: "success", fecha: "hace 2h" }, { id: "build-2", estado: "running", fecha: "en curso" }]);
      setTestsData([{ nombre: "unit", estado: "passed", duracion: "45s" }, { nombre: "e2e", estado: "passed", duracion: "2m" }]);
    } else if (channel === "general") {
      setEnjambreData({ agentes: 3, tareas: 12, bloqueadas: 1 });
      setPuertasData([{ nombre: "tsc", estado: "verde" }, { nombre: "vitest", estado: "verde" }, { nombre: "build", estado: "amarillo" }]);
      setColasData([{ nombre: "cola-1", pendientes: 5 }, { nombre: "cola-2", pendientes: 3 }]);
    } else if (channel === "audiovisual") {
      setCasosData([{ id: "caso-1", titulo: "Diseño nueva página", estado: "en revisión" }, { id: "caso-2", titulo: "Vídeo presentación", estado: "en producción" }]);
    }
  }, [channel]);

  useEffect(() => {
    loadChannelData();
  }, [loadChannelData]);

  async function buildSystemPieces(atts: UniversalAttachment[]): Promise<string[]> {
    const systemPieces: string[] = [DEFAULT_AGENT.systemPrompt];
    DEFAULT_RULES.forEach((r) => systemPieces.push(`Regla "${r.name}": ${r.content}`));

    if (atts.length) {
      try {
        const ac = await buildAttachmentsContext(atts);
        if (ac) systemPieces.push(ac);
      } catch { }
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
      } catch { }
    } catch (e) {
      console.warn("[GenesisChatSurface] No se pudo construir contexto completo:", e);
    }
    return systemPieces;
  }

  function speakStreamingClause(text: string, personaId?: string) {
    emitirVectorPorClausula(text);
    const profile = personaId ? { id: personaId, name: personaId } : null;
    try {
      // aurora?.speakQueued?.(text, profile ?? undefined);
    } catch { }
  }

  async function runAssistantTurn(
    convId: string,
    messagesForModel: { role: string; content: string }[],
    turnSel: unknown,
    ajustesTurno: AjustesManualRespuesta,
  ) {
    const provider = activeProviderConfig;
    if (!provider) return;

    const resuelto = resolverAjustes(false, ajustesTurno);
    const messagesWithInstruction = withResponseInstruction(messagesForModel, resuelto.instruccion);
    const messagesToSend = withAstraura158Hint(messagesWithInstruction, turnSel);

    abortRef.current = new AbortController();
    deadlineHitRef.current = false;
    setStreaming(true);
    setStreamText("");
    let acc = "";
    const startedAt = Date.now();

    let deadlineTimer: ReturnType<typeof setTimeout> | null = null;
    if (typeof resuelto.plazoMs === "number" && resuelto.plazoMs > 0) {
      deadlineTimer = setTimeout(() => {
        deadlineHitRef.current = true;
        try { abortRef.current?.abort(); } catch { }
      }, resuelto.plazoMs);
    }

    const voice = createStreamingVoice({
      speak: speakStreamingClause,
      resolvePersona: resolveStreamingPersona,
      enabled: computeVoiceEnabled(convId),
    });

    try {
      const res = await astrauraChat({
        chatId: convId,
        chatConfig: (conv.conversations.find((c) => c.id === convId)?.meta as any)?.config,
        messages: messagesToSend,
        temperature: DEFAULT_AGENT.temperature,
        maxTokens: resuelto.maxTokens,
        effortDifficultyDelta: resuelto.pistaDeRuta.difficultyDelta,
        signal: abortRef.current.signal,
        onChunk: (delta) => {
          acc += delta;
          setStreamText(formatAssistantText(acc));
          voice.feed(delta);
        },
      });

      voice.flush();

      const directives = parseDirectives(acc);
      if (directives.length > 0) {
        // aurora?.runDirectives?.(acc);
      }

      const cleanText = formatAssistantText(acc);
      if (cleanText) {
        const meta = metaFromRoute(res?.route, provider, Date.now() - startedAt);
        const metaToSave: AuroraMessageMeta & { astr158Turn?: unknown; ajustesTurno?: AjustesManualRespuesta } = {
          ...meta,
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
      }
    } catch (err) {
      voice.stop();
      const porPlazo = deadlineHitRef.current;
      const msg = porPlazo
        ? `Se alcanzó el tiempo máximo aproximado elegido (≤${formatMsAprox(resuelto.plazoMs ?? 0)}): esta es la respuesta parcial obtenida hasta ese punto.`
        : (err as Error).message;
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
    } catch { }

    const history: { role: string; content: string }[] = [
      { role: "system", content: systemPieces.join("\n\n---\n\n") },
      ...cloudMessages
        .filter((m) => m.role !== "system" && m.text.trim() && m.text !== text)
        .map((m) => ({
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.text,
        })),
      { role: "user", content: text },
    ];

    const ajustesDeEsteTurno = ajustesManual;
    await runAssistantTurn(convId, history, readAstraura158Selection(convId), ajustesDeEsteTurno);
    if (!recordarAjustes) setAjustesManual(ajustesAutomaticosPorDefecto());
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  const handleChannelAction = useCallback((action: { type: string; label: string; onConfirm: () => void }) => {
    setConfirmAction(action);
  }, []);

  const handleConfirmAction = useCallback(() => {
    if (confirmAction) {
      confirmAction.onConfirm();
      setConfirmAction(null);
    }
  }, [confirmAction]);

  const messages = useMemo<AgentRenderMsg[]>(() => {
    const base: AgentRenderMsg[] = cloudMessages
      .filter((m) => m.role !== "system")
      .map((m, i, arr) => ({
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
      }));
    if (base.length === 0 && !streaming) {
      base.push({
        id: "placeholder",
        role: "agent",
        content: "Sistemas neurales activos. Escribe aquí o háblale a Aurora desde el orbe: es la **misma conversación**.",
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

  const filteredMessages = useMemo(() => {
    return messages.filter((msg) => {
      if (searchQuery && !msg.content.toLowerCase().includes(searchQuery.toLowerCase())) return false;
      if (authorFilter !== "all") {
        const isAlex = msg.role === "user";
        const isAgent = msg.meta?.provider?.includes("Astraura") ?? false;
        if (authorFilter === "director" && !isAlex) return false;
        if (authorFilter === "agent" && !isAgent) return false;
        if (authorFilter === "person" && isAlex) return false;
      }
      return true;
    });
  }, [messages, searchQuery, authorFilter]);

  const fullscreenHref = `/agent/chat${conv.activeId ? `?id=${conv.activeId}` : ""}`;

  const toggleFullscreen = useCallback(() => {
    setIsFullscreen((prev) => !prev);
  }, []);

  const toggleHeaderCollapse = useCallback(() => {
    setHeaderCollapsed((prev) => !prev);
  }, []);

  // Channel header content
  const renderChannelHeader = () => {
    if (!perfilCanal) return null;

    return (
      <div
        data-testid="genesis-channel-header"
        data-collapsed={headerCollapsed}
        className={cn(
          "transition-all duration-200 overflow-hidden",
          headerCollapsed ? "max-h-12" : "max-h-[500px]"
        )}
      >
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className="font-medium text-emerald-200">{perfilCanal.botTelegram}</span>
          <span className="text-white/65">{perfilCanal.rol}</span>
        </div>
        {!headerCollapsed && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
              {perfilCanal.herramientas.map((h) => (
                <Badge key={h.id} variant="outline" className="text-[10px]">
                  {h.nombre}
                </Badge>
              ))}
            </div>
            {perfilCanal.reglasClave.length > 0 && (
              <p className="text-[10px] text-amber-200/85">{perfilCanal.reglasClave[0]}</p>
            )}
            {/* Channel-specific actions */}
            {channel === "principal" && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="genesis-action-estado-encargos"
                  onClick={() => handleChannelAction({ type: "estado-encargos", label: "Estado de encargos", onConfirm: () => console.log("Estado encargos") })}
                >
                  <CheckCircle className="w-3 h-3 mr-1" /> Estado encargos
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="genesis-action-compilaciones"
                  onClick={() => handleChannelAction({ type: "compilaciones", label: "Compilaciones", onConfirm: () => console.log("Compilaciones") })}
                >
                  <ExternalLink className="w-3 h-3 mr-1" /> Compilaciones
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  data-testid="genesis-action-pedir-compilacion"
                  onClick={() => handleChannelAction({
                    type: "pedir-compilacion",
                    label: "Pedir compilación",
                    onConfirm: () => { setBuildsData((prev) => [{ id: `build-${Date.now()}`, estado: "queued", fecha: "ahora" }, ...prev]); }
                  })}
                >
                  <Loader2 className="w-3 h-3 mr-1 animate-spin" /> Pedir compilación
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  data-testid="genesis-action-ultima-ronda"
                  onClick={() => handleChannelAction({ type: "ultima-ronda", label: "Última ronda de pruebas", onConfirm: () => console.log("Última ronda") })}
                >
                  <CheckCircle className="w-3 h-3 mr-1" /> Última ronda
                </Button>
              </div>
            )}
            {channel === "general" && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                <Button variant="outline" size="sm" data-testid="genesis-action-enjambre">
                  <Bot className="w-3 h-3 mr-1" /> Enjambre
                </Button>
                <Button variant="outline" size="sm" data-testid="genesis-action-puertas">
                  <CheckCircle className="w-3 h-3 mr-1" /> Puertas
                </Button>
                <Button variant="outline" size="sm" data-testid="genesis-action-colas">
                  <MessageSquare className="w-3 h-3 mr-1" /> Colas
                </Button>
              </div>
            )}
            {channel === "audiovisual" && (
              <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                <Button variant="outline" size="sm" data-testid="genesis-action-tablero-casos">
                  <MessageSquare className="w-3 h-3 mr-1" /> Tablero casos
                </Button>
                <Button variant="outline" size="sm" data-testid="genesis-action-stitch">
                  <Sparkles className="w-3 h-3 mr-1" /> Stitch
                </Button>
                <Button variant="outline" size="sm" data-testid="genesis-action-design-md">
                  <ExternalLink className="w-3 h-3 mr-1" /> DESIGN.md
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  data-testid="genesis-action-higgsfield"
                  onClick={() => handleChannelAction({
                    type: "higgsfield",
                    label: "Higgsfield (requiere aprobación)",
                    onConfirm: () => { /* higgsfield_aprobado.py would be called here */ }
                  })}
                >
                  <Sparkles className="w-3 h-3 mr-1" /> Higgsfield
                </Button>
                <Button variant="outline" size="sm" data-testid="genesis-action-notebooklm">
                  <Bot className="w-3 h-3 mr-1" /> NotebookLM
                </Button>
                <Button variant="outline" size="sm" data-testid="genesis-action-drive-produccion">
                  <ExternalLink className="w-3 h-3 mr-1" /> Drive producción
                </Button>
              </div>
            )}
            {channel === "avisos-directores" && (
              <p className="text-[11px] text-white/50 pt-2">Solo lectura — usa los filtros para navegar</p>
            )}
          </div>
        )}
        <button
          data-testid="genesis-collapse-header-btn"
          onClick={toggleHeaderCollapse}
          className="mt-2 text-white/50 hover:text-white text-xs flex items-center gap-1"
        >
          {headerCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
          {headerCollapsed ? "Expandir" : "Colapsar"}
        </button>
      </div>
    );
  };

  // Empty states for Genesis and PoliGenesis
  const renderEmptyState = () => {
    if (channel === "genesis" && !hasGenesisChat) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-6 text-center">
          <Bot className="w-12 h-12 text-emerald-300 mb-4" />
          <h3 className="text-lg font-semibold text-white mb-2">Agente de Mi Genesis</h3>
          <p className="text-white/60 max-w-xs mb-4">Aún no has llevado ningún chat a Genesis.</p>
          <p className="text-white/40 text-sm">Desde Chats: menú del chat › Llevar a Genesis</p>
          <Button variant="outline" className="mt-4" onClick={() => onChannelChange?.("principal")}>
            Ir a Principal
          </Button>
        </div>
      );
    }

    if (channel === "poligenesis" && groups.length === 0) {
      return (
        <div className="flex flex-col items-center justify-center h-full p-6 text-center">
          <Users className="w-12 h-12 text-fuchsia-300 mb-4" />
          <h3 className="text-lg font-semibold text-white mb-2">PoliGenesis</h3>
          <p className="text-white/60 max-w-xs mb-4">Ningún grupo ni página tiene chats de Genesis todavía.</p>
          <p className="text-white/40 text-sm mb-4">Para crear uno: desde Chats, menú del chat › Llevar a Genesis › PoliGenesis</p>
          <Button variant="outline" className="mt-4" onClick={() => onChannelChange?.("principal")}>
            Ir a Principal
          </Button>
        </div>
      );
    }

    return null;
  };

  // Responsive layout detection
  const isMobile = pantallaChica;
  const isTablet = !pantallaChica && typeof window !== "undefined" && window.innerWidth < 1024;
  const isDesktop = !pantallaChica && typeof window !== "undefined" && window.innerWidth >= 1024;

  // Main render
  const chatColumn = (
    <div
      data-testid={isMobile ? "genesis-mobile-layout" : isTablet ? "genesis-tablet-layout" : "genesis-desktop-layout"}
      className="flex-1 flex flex-col rounded-xl border bg-background/50 overflow-hidden shadow-sm relative min-w-0 min-h-0 w-full max-w-full box-border"
      data-thread-dominant="true"
    >
      <VoiceProcessingIndicator variant="float" />
      
      {/* Top bar */}
      <div className="absolute top-2 right-2 left-2 sm:top-3 sm:right-3 sm:left-auto z-10 flex flex-nowrap sm:flex-wrap items-center justify-end gap-1.5 sm:gap-2 max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-1.5rem)] max-sm:[&>button]:size-9 max-sm:[&>a]:size-9">
        {/* Channel selector */}
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="icon" className="h-9 w-9 shrink-0">
              <MessageSquare className="w-4 h-4" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-56 p-2">
            <select
              value={channel}
              onChange={(e) => onChannelChange?.(e.target.value as GenesisChannel)}
              className="w-full bg-background/50 border border-white/10 rounded px-3 py-2 text-sm text-white"
            >
              {CANALES_ORDEN.map((c) => (
                <option key={c} value={c} className="bg-zinc-900">
                  {c.charAt(0).toUpperCase() + c.slice(1).replace("-", " ")}
                </option>
              ))}
            </select>
          </PopoverContent>
        </Popover>

        {/* Provider chip */}
        {activeProviderConfig ? (
          <span
            role="button"
            tabIndex={0}
            data-testid="chip-motor-chat"
            aria-expanded={chipMotorAbierto}
            aria-label={`Motor: ${activeProviderConfig.label} · ${activeProviderConfig.defaultModel}`}
            onClick={() => setChipMotorAbierto((v) => !v)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setChipMotorAbierto((v) => !v); } }}
            className={cn(
              "mr-auto inline-flex min-w-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium backdrop-blur cursor-pointer",
              chipMotorAbierto ? "whitespace-normal" : "whitespace-nowrap",
              PROVIDERS[activeProviderConfig.id]?.info?.local
                ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-300"
                : "border-blue-500/50 bg-blue-500/10 text-blue-300",
            )}
          >
            {PROVIDERS[activeProviderConfig.id]?.info?.local ? <Bot className="h-3 w-3 shrink-0" /> : <ExternalLink className="h-3 w-3 shrink-0" />}
            <span className={chipMotorAbierto ? "min-w-0 break-words [overflow-wrap:anywhere]" : "truncate"}>
              {activeProviderConfig.label} · {activeProviderConfig.defaultModel}
            </span>
          </span>
        ) : (
          <a
            href="/settings"
            data-testid="chip-motor-chat"
            className="mr-auto inline-flex min-w-0 items-center rounded-full border border-amber-500/50 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-300 hover:bg-amber-500/20"
          >
            <span className="truncate">Configura un proveedor →</span>
          </a>
        )}

        {/* Fullscreen toggle */}
        <Button
          variant="outline"
          size="icon"
          className="shrink-0 bg-card/60 backdrop-blur border-border/50"
          onClick={toggleFullscreen}
          aria-label={isFullscreen ? "Salir de pantalla completa" : "Abrir en pantalla completa"}
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </Button>

        {/* Settings */}
        <Button
          variant="outline"
          size="icon"
          className="shrink-0 bg-card/60 backdrop-blur border-border/50"
          onClick={() => setShowSettings(!showSettings)}
          aria-label="Ajustes del chat"
        >
          <Settings className="w-4 h-4" />
        </Button>

        {activePersona && (
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-fuchsia-400/30 bg-fuchsia-500/10 px-2.5 py-1 text-[11px] font-medium text-fuchsia-100">
            <Sparkles className="h-3 w-3 text-fuchsia-300" /> {activePersona.name}
          </span>
        )}

        <ChatHeaderOptions context="astraura" convId={conv.activeId ?? null} />
      </div>

      {/* Channel header */}
      {renderChannelHeader()}

      {/* Search and filter bar */}
      <div className="flex gap-2 p-2 border-b bg-background/30">
        <div className="relative flex-1">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
          <Input
            data-testid="genesis-thread-search"
            placeholder="Buscar en el hilo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 bg-background/50 text-xs h-8"
          />
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button
              data-testid="genesis-filter-author-btn"
              variant="outline"
              size="sm"
              className="h-8 gap-1"
            >
              <Filter className="w-3.5 h-3.5" />
              <span className="text-[11px]">{authorFilter === "all" ? "Todos" : authorFilter}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end">
            <div className="space-y-1">
              {(["all", "director", "agent", "person"] as const).map((filter) => (
                <Button
                  key={filter}
                  variant={authorFilter === filter ? "default" : "ghost"}
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => { setAuthorFilter(filter); }}
                >
                  {filter === "all" && <CheckCircle className="w-3.5 h-3.5 mr-2" />}
                  {filter === "director" && <MessageSquare className="w-3.5 h-3.5 mr-2" />}
                  {filter === "agent" && <Bot className="w-3.5 h-3.5 mr-2" />}
                  {filter === "person" && <Users className="w-3.5 h-3.5 mr-2" />}
                  {filter.charAt(0).toUpperCase() + filter.slice(1)}
                </Button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {/* Messages area */}
      <ScrollArea className="flex-1 p-2.5 sm:p-4" ref={scrollRef}>
        <div className="flex flex-col gap-3 sm:gap-4 max-w-3xl mx-auto pt-14 sm:pt-12">
          {renderEmptyState()}
          {filteredMessages.map((msg, i) => (
            msg.configChange ? (
              <div key={msg.id ?? i} data-testid="config-change-notice">{msg.content}</div>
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
                  <div data-testid="message-renderer">{msg.content}</div>
                  {msg.attachments && (
                    <div data-testid="message-attachment-chips" className="mt-1 flex flex-wrap gap-1">
                      {Array.isArray(msg.attachments) && msg.attachments.map((a, idx) => (
                        <Badge key={idx} variant="outline" className="text-[10px]">{String(a)}</Badge>
                      ))}
                    </div>
                  )}
                  {msg.pending && <span className="inline-block w-2 h-4 ml-1 bg-primary/70 animate-pulse align-middle" />}
                  {!msg.pending && msg.role === "agent" && msg.meta && (
                    <div data-testid="process-line" className="mt-1 flex items-center gap-1 text-[10px] text-white/50">
                      <span>{msg.meta.provider} · {msg.meta.model}</span>
                      {msg.meta.free && <Badge variant="outline" className="text-[9px]">gratis</Badge>}
                      {msg.meta.local && <Badge variant="outline" className="text-[9px]">local</Badge>}
                      <Button variant="ghost" size="icon" className="h-5 w-5 p-0" onClick={() => setProcess({ open: true, meta: msg.meta })}>
                        <MoreHorizontal className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                  {!msg.pending && msg.meta && (
                    <div data-testid="message-action-bar" className="mt-1">
                      <Button variant="ghost" size="icon" className="h-5 w-5 p-0" onClick={() => navigator.clipboard.writeText(msg.content)}>
                        <Copy className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-5 w-5 p-0">
                        <Reply className="w-3 h-3" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-5 w-5 p-0">
                        <Pin className="w-3 h-3" />
                      </Button>
                    </div>
                  )}
                  {!msg.pending && msg.role === "agent" && msg.meta && (
                    <div
                      className={cn(
                        "mt-1 flex items-center gap-1 transition-opacity",
                        ajustarMsg?.id === msg.id ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                      )}
                    >
                      <div data-testid="chat-message-actions">
                        <Button variant="ghost" size="sm" onClick={() => setAjustarMsg({ id: msg.id, valor: { esfuerzo: "automatico", tipoRespuesta: "automatico", tiempoMaximoMs: 0 } })}>
                          <Settings className="w-3.5 h-3.5 mr-1" /> Ajustar y regenerar
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => { /* bifurcar */ }}>
                          <MessageSquare className="w-3.5 h-3.5 mr-1" /> Bifurcar
                        </Button>
                      </div>
                    </div>
                  )}
                  {!msg.pending && msg.role === "agent" && msg.content.trim() && (
                    <div data-testid="voice-note-bar" className="mt-2 text-[10px] text-white/50">Nota de voz disponible</div>
                  )}
                </div>
              </div>
            )
          ))}
        </div>
        <div data-testid="message-process-modal">
          {process.open && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50"><div className="bg-background p-6 rounded-xl max-w-md w-full">Detalles del proceso</div></div>}
        </div>
      </ScrollArea>

      {/* Composer */}
      <div className="p-2.5 sm:p-4 border-t bg-background/40 backdrop-blur-md space-y-2">
        {activeProviderConfig?.encryptedKey && (
          <div className="flex gap-2 max-w-3xl mx-auto items-center">
            <Lock className="w-3 h-3 text-amber-400 shrink-0" />
            <Input type="password" placeholder="Frase de paso" className="flex-1 bg-background/50 text-xs h-8" />
          </div>
        )}
        {pendingAttachments.length > 0 && (
          <div className="max-w-3xl mx-auto" data-testid="pending-attachment-chips">
            {pendingAttachments.map((a, i) => (
              <Badge key={i} variant="outline" className="gap-1">
                {String(a)}
                <Button variant="ghost" size="icon" className="h-4 w-4 p-0" onClick={() => removeAttachment(i)}>
                  <X className="w-3 h-3" />
                </Button>
              </Badge>
            ))}
          </div>
        )}
        <div className="max-w-3xl mx-auto w-full" data-testid="chat-personality-tray">
          <ChatPersonalityTray
            convId={conv.activeId}
            activeProviderId={activeProviderConfig?.id ?? null}
            defaultPersonaId={astr158DefaultPersonaId}
          />
        </div>
        {badgeAjustes && (
          <div className="mx-auto flex w-full max-w-4xl justify-end" data-testid="ajustes-respuesta-badge">
            <AjustesRespuestaBadge texto={badgeAjustes} onReset={() => { setAjustesManual(ajustesAutomaticosPorDefecto()); }} />
          </div>
        )}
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
            placeholder={`Conversando con ${DEFAULT_AGENT.name}${activeProviderConfig ? ` vía ${activeProviderConfig.label}` : ""}...`}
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
          <AjustesRespuestaPopover
            value={ajustesManual}
            onChange={setAjustesManual}
            remember={recordarAjustes}
            onRememberChange={setRecordarAjustes}
            canRemember={!!conv.activeId}
            disabled={streaming}
          />
          {streaming ? (
            <Button onClick={handleStop} variant="destructive" className="mb-0.5 h-10 shrink-0 gap-2 px-4 max-sm:ml-auto">
              <X className="w-4 h-4" /> Detener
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

  // Mobile drawer
  const drawer = drawerOpen ? (
    <div className="fixed inset-0 z-[80] flex" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setDrawerOpen(false)} />
      <div className="relative z-10 h-full w-[86vw] max-w-sm border-r border-white/10 bg-background/95 p-3 shadow-2xl flex flex-col">
        <div className="mb-2 flex items-center justify-between shrink-0">
          <span className="text-sm font-semibold text-white">Navegación</span>
          <button onClick={() => setDrawerOpen(false)} className="rounded-md p-1 text-white/50 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          <div data-testid="chat-nav-panel" className="h-full">Navegación (espacios, folders, chats)</div>
        </div>
      </div>
    </div>
  ) : null;

  // Confirmation dialog
  const confirmDialog = confirmAction ? (
    <Dialog open onOpenChange={setConfirmAction}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Confirmar acción</DialogTitle>
          <DialogDescription>
            ¿Estás seguro de que quieres ejecutar "{confirmAction.label}"?
            {confirmAction.type === "higgsfield" && (
              <p className="mt-2 text-amber-300 text-sm">
                ⚠ Higgsfield requiere aprobación previa (higgsfield_aprobado.py) y consume créditos.
              </p>
            )}
            {confirmAction.type === "pedir-compilacion" && (
              <p className="mt-2 text-amber-300 text-sm">
                ⚠ La compilación se ejecutará en el nodo A1 remoto.
              </p>
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setConfirmAction(null)}>Cancelar</Button>
          <Button variant="default" onClick={handleConfirmAction} data-testid="genesis-confirm-btn">
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ) : null;

  // Settings dialog
  const settingsDialog = showSettings ? (
    <Dialog open onOpenChange={setShowSettings}>
      <DialogContent className="max-w-lg max-h-[80vh]">
        <DialogHeader>
          <DialogTitle>Ajustes del chat</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-4">
          <div>
            <h4 className="text-sm font-medium mb-2">Proveedor de IA</h4>
            <select
              value={activeProviderId || ""}
              onChange={(e) => setActiveProviderIdState(e.target.value || null)}
              className="w-full bg-background/50 border border-white/10 rounded px-3 py-2 text-sm text-white"
            >
              <option value="">Automático</option>
              {configs.filter((c) => c.enabled).map((c) => (
                <option key={c.id} value={c.id}>{c.label} · {c.defaultModel}</option>
              ))}
            </select>
          </div>
          <Separator />
          <div>
            <h4 className="text-sm font-medium mb-2">Voz</h4>
            <label className="flex items-center gap-2 cursor-pointer">
              <Switch
                checked={computeVoiceEnabled(conv.activeId)}
                onCheckedChange={(checked) => patchChatConfig(conv.activeId!, { voice: checked })}
              />
              <span>Activar voz de Aurora</span>
            </label>
          </div>
          <div>
            <h4 className="text-sm font-medium mb-2">Registro</h4>
            <label className="flex items-center gap-2 cursor-pointer">
              <Switch
                checked={true}
                onCheckedChange={(checked) => patchChatConfig(conv.activeId!, { log: checked })}
              />
              <span>Guardar historial</span>
            </label>
          </div>
        </div>
        <DialogFooter>
          <Button onClick={() => setShowSettings(false)}>Cerrar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ) : null;

  if (fullscreen || isFullscreen) {
    return (
      <div className={cn("flex h-full min-h-0 w-full gap-3", className)} data-testid="genesis-fullscreen-container" data-testid={isFullscreen ? "genesis-fullscreen-active" : undefined}>
        {navCollapsed ? (
          <button
            onClick={() => setNavCollapsed(false)}
            title="Mostrar navegación"
            aria-label="Mostrar navegación"
            className="hidden md:flex h-9 w-9 shrink-0 items-center justify-center self-start rounded-lg border border-white/10 bg-white/[0.03] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            <MessageSquare className="w-4 h-4" />
          </button>
        ) : (
          <div className="hidden md:flex w-72 shrink-0 flex-col gap-2 rounded-xl border border-white/10 bg-background/40 p-2 min-h-0">
            <div className="flex items-center justify-between px-1 shrink-0">
              <span className="text-xs font-semibold text-cyan-100">Navegación</span>
              <button
                onClick={() => setNavCollapsed(true)}
                title="Colapsar navegación"
                aria-label="Colapsar navegación"
                className="rounded-md p-1 text-white/50 hover:text-white"
              >
                <ChevronUp className="w-4 h-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1" data-testid="chat-nav-panel">
              Navegación (espacios, folders, chats)
            </div>
          </div>
        )}
        {chatColumn}
        {drawer}
        {confirmDialog}
        {settingsDialog}
        <Toast position="bottom-right" />
      </div>
    );
  }

  return (
    <div className={cn("flex-1 flex flex-col md:flex-row gap-4 md:gap-6 min-h-0 w-full max-w-full box-border", className)} data-testid="genesis-embedded-container">
      <div data-testid="chat-neural-sidebar" className="hidden md:block w-64 shrink-0">
        Navegación lateral (red neuronal)
      </div>
      {chatColumn}
      {drawer}
      {confirmDialog}
      {settingsDialog}
      <Toast position="bottom-right" />
    </div>
  );
}

export default GenesisChatSurface;