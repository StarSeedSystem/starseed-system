"use client";

/**
 * BrainsPanel — gestor de Cerebros. Un cerebro empaqueta TODO tu contexto
 * (memorias, baúles, conexiones, sistemas de IA con sus configs y adaptaciones
 * a Astraura y Aurora, permisos, accesos, ficheros, APIs, cuentas, fuentes y
 * servidores) y es seleccionable por contexto. Conéctalo a Higgsfield, a
 * cualquier servidor online, o a un servidor local que actúe como cerebro.
 *
 * Sigue los patrones de storage-panel.tsx y aurora-studio.tsx.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { chat, chatSmart } from "@/ai/client/chat";
import { loadConfigs } from "@/ai/client/providerStore";
import type { ChatMessage } from "@/ai/providers/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Brain as BrainIcon,
  Plus,
  Trash2,
  Copy,
  Download,
  Upload,
  Server,
  Plug,
  Save,
  X,
  Sparkles,
  Wand2,
  Settings2,
  Check,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
  Cpu,
  Layers,
  RefreshCw,
  Play,
  UploadCloud,
  BookOpen,
  Terminal,
  Link2,
  Network,
  Image as ImageIcon,
  Bot,
  GitBranch,
  GitMerge,
  Workflow,
  Rocket,
  HardDrive,
  Database,
  Laptop,
  Globe2,
  Library,
  FolderSync,
} from "lucide-react";
import { claveLugar, leerLugares } from "@/lib/servidores-starseed/lugares";
import {
  SERVER_KINDS,
  serverKindById,
  listBrains,
  saveBrain,
  deleteBrain,
  duplicateBrain,
  addServer,
  removeServer,
  updateServer,
  selectBrainForContext,
  getSelection,
  listSelections,
  assembleBrainBundle,
  importBrainBundle,
  loadBrainCatalog,
  brainFromTemplate,
  BRAIN_TEMPLATES,
  brainAppsKey,
  brainRuntimesKey,
  brainServersCfgKey,
  brainStorageKey,
  defaultBrainSelections,
  type Brain,
  type BrainServer,
  type BrainIncludes,
  type BrainCatalog,
  type BrainPermission,
  type BrainSelection,
  type BrainOssSelection,
  type BrainSourceOrigin,
  type NamedRef,
} from "@/lib/brains/brains";
import { nombreBotonEliminarCerebro } from "@/lib/brains/nombre-accesible";
import {
  runOnServer,
  syncToServer,
  pingServer as pingServerRuntime,
} from "@/lib/brains/runtime";
import {
  serversForBrain,
  listServers,
  linkServer,
  unlinkServer,
  LINK_ROLES,
  SYNC_DIRECTIONS,
  linkRoleById,
  type RegistryServer,
  type LinkedServer,
} from "@/lib/brains/servers";
import {
  GEN_PRESETS,
  applyPreset,
  type GenAdapter,
} from "@/lib/brains/adapters";
import {
  mergeBrains,
  previewMergeBrains,
  type BrainMergePreview,
  type MergeBrainsOptions,
} from "@/lib/brains/merge-duplicate";
import { useRealtime } from "@/lib/realtime/realtime";
import { OssLibraryBrowser } from "@/components/settings/ai/oss-library-browser";
import MemoryMergePanel from "@/components/brains/memory-merge-panel";
import AutoUpdatePanel from "@/components/brains/auto-update-panel";
// Panel de vínculos externos por ámbito (Ola 281 · E5): monta el panel de APIs
// con token `ssk_…` para ESTE cerebro en su ficha de edición.
import { PanelExternos } from "@/components/externos/panel-externos";
import IntegrationsPanel from "@/components/integrations/integrations-panel";
// Terminal integrada + dispositivos como servidores: antes eran una página/botón
// suelto (/terminal). Ahora viven DENTRO de Cerebros como una sección propia.
import TerminalConsole from "@/components/terminal/terminal-console";
import DevicesPanel from "@/components/terminal/devices-panel";
import type { MoaMode } from "@/components/settings/ai/mixture-of-agents-panel";
import { findOption, type OssCategory } from "@/lib/oss-library";
// Contrato COMPARTIDO Librería↔Cerebros (owned por el agente de Librería). Lo
// CONSUMIMOS aquí para configurar, por cerebro, su acceso/sync a las bibliotecas.
import {
  getLibraryBrainLink,
  setLibraryBrainLink,
  loadLibraryStorageConfig,
  subscribeLibraryLinks,
  LIBRARY_BRAIN_ACCESS_META,
  LIBRARY_STORAGE_META,
  type LibraryBrainAccess,
  type LibraryStorageConfig,
} from "@/lib/library/brain-links";

const BOT_BASE = "https://starseed-neurocortex.vercel.app";

const SCOPES: { id: string; label: string }[] = [
  { id: "account", label: "Cuenta" },
  { id: "profile", label: "Perfil" },
  { id: "group", label: "Grupo" },
  { id: "page", label: "Página" },
];

const CONTEXTS: { id: string; label: string }[] = [
  { id: "global", label: "Global" },
  { id: "profile", label: "Perfil" },
  { id: "group", label: "Grupo" },
  { id: "page", label: "Página" },
  { id: "chat", label: "Chat" },
];

const PERM_LEVELS = ["lectura", "escritura", "admin"];

type IncKey = "vaults" | "backends" | "personalities" | "runtimes" | "tokens" | "memories";

const INC_SECTIONS: { key: IncKey; label: string; icon: string }[] = [
  { key: "vaults", label: "Baúles", icon: "🗄️" },
  { key: "backends", label: "Almacenes", icon: "📦" },
  { key: "personalities", label: "Personalidades Aurora", icon: "🌸" },
  { key: "runtimes", label: "Runtimes / Agentes", icon: "🤖" },
  { key: "tokens", label: "Tokens de proveedor", icon: "🔐" },
  { key: "memories", label: "Memorias", icon: "🧠" },
];

export default function BrainsPanel() {
  const confirm = useConfirm();
  const [userId, setUserId] = useState<string | null>(null);
  const [brains, setBrains] = useState<Brain[]>([]);
  const [catalog, setCatalog] = useState<BrainCatalog | null>(null);
  const [selections, setSelections] = useState<BrainSelection[]>([]);
  const [loading, setLoading] = useState(true); // hasta la primera lectura no se sabe si hay sesión

  const [editId, setEditId] = useState<string | null>(null); // brain.id being edited, or "__new__"
  const [draft, setDraft] = useState<Brain | null>(null);

  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState("");

  const fileRef = useRef<HTMLInputElement | null>(null);

  const providers = useMemo(() => {
    try {
      return loadConfigs();
    } catch {
      return [];
    }
  }, []);
  const hasProvider = providers.some((c) => c.enabled);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sb = createClient();
      const { data: au } = await sb.auth.getUser();
      const uid = au?.user?.id ?? null;
      setUserId(uid);
      if (uid) {
        const [list, cat, sels] = await Promise.all([listBrains(), loadBrainCatalog(), listSelections()]);
        setBrains(list);
        setCatalog(cat);
        setSelections(sels);
      }
    } catch {
      /* */
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // TIEMPO REAL: recarga la lista de cerebros (y catálogo/selecciones) cuando
  // cambian los cerebros del usuario en cualquier dispositivo. RLS por owner.
  useRealtime("brains", { filter: userId ? `owner=eq.${userId}` : undefined }, () => {
    void load();
  });

  /* ---------------------------- editor helpers ---------------------------- */

  function startNew() {
    setEditId("__new__");
    setDraft({
      id: "",
      name: "",
      scope: "account",
      scope_ref: null,
      description: "",
      config: {},
      includes: {
        vaults: [],
        backends: [],
        personalities: [],
        runtimes: [],
        tokens: [],
        memories: [],
        connections: [],
        bindScope: false,
        permissions: [],
        aiProvider: undefined,
      },
      servers: [],
    });
  }

  function startFromTemplate(tid: string) {
    const t = BRAIN_TEMPLATES.find((x) => x.id === tid);
    if (!t) return;
    const partial = brainFromTemplate(t);
    setEditId("__new__");
    setDraft({
      id: "",
      name: partial.name || "",
      scope: partial.scope || "account",
      scope_ref: null,
      description: partial.description || "",
      config: partial.config || {},
      includes: partial.includes as BrainIncludes,
      servers: partial.servers || [],
    });
  }

  function startEdit(b: Brain) {
    setEditId(b.id);
    setDraft(JSON.parse(JSON.stringify(b)));
  }

  function closeEditor() {
    setEditId(null);
    setDraft(null);
  }

  function patchDraft(patch: Partial<Brain>) {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  }
  function patchIncludes(patch: Partial<BrainIncludes>) {
    setDraft((d) => (d ? { ...d, includes: { ...d.includes, ...patch } } : d));
  }

  function toggleInc(key: IncKey, id: string) {
    setDraft((d) => {
      if (!d) return d;
      const cur = d.includes[key] as string[];
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      return { ...d, includes: { ...d.includes, [key]: next } };
    });
  }

  async function onSaveDraft() {
    if (!draft) return;
    if (!draft.name.trim()) {
      toast.error("Ponle un nombre al cerebro.");
      return;
    }
    const saved = await saveBrain(draft);
    if (saved) {
      toast.success(`Cerebro «${saved.name}» guardado.`);
      closeEditor();
      await load();
    } else {
      toast.error("No se pudo guardar. ¿Has iniciado sesión?");
    }
  }

  async function onDelete(b: Brain) {
    const enServidor = !!leerLugares()[claveLugar("cerebro", b.id)];
    if (!(await confirm({
      title: "Eliminar cerebro",
      description: `¿Eliminar el cerebro «${b.name}»? Esto no borra tus memorias ni subsistemas, sólo el cerebro.${enServidor ? " También se quitan su copia y su enlace del servidor StarSeed." : ""}`,
      destructive: true,
    }))) return;
    const ok = await deleteBrain(b.id);
    if (ok) {
      toast.success("Cerebro eliminado.");
      if (editId === b.id) closeEditor();
      await load();
    } else {
      toast.error(enServidor ? "No se eliminó: su servidor StarSeed no está disponible. Prueba en un momento." : "No se pudo eliminar el cerebro. Prueba otra vez.");
    }
  }

  async function onDuplicate(b: Brain) {
    const copy = await duplicateBrain(b);
    if (copy) {
      toast.success("Cerebro duplicado.");
      await load();
    }
  }

  /* ---------------------------- fusionar cerebros ---------------------------- */

  // Cerebro de origen A para la fusión (se abre el diálogo desde su tarjeta).
  const [mergeA, setMergeA] = useState<Brain | null>(null);

  function openMerge(b: Brain) {
    setMergeA(b);
  }
  function closeMerge() {
    setMergeA(null);
  }

  async function onMergeConfirm(idA: string, idB: string, opts: MergeBrainsOptions) {
    const created = await mergeBrains(idA, idB, opts);
    if (created) {
      toast.success(`Cerebro «${created.name}» creado por fusión.`);
      closeMerge();
      await load();
    } else {
      toast.error("No se pudo fusionar. Revisa que ambos cerebros existan.");
    }
  }

  /* ---------------------------- permissions ---------------------------- */

  function permList(): BrainPermission[] {
    const p = draft?.includes.permissions;
    return Array.isArray(p) ? (p as BrainPermission[]) : [];
  }
  function addPerm() {
    patchIncludes({ permissions: [...permList(), { who: "", level: "lectura" }] });
  }
  function updatePerm(i: number, patch: Partial<BrainPermission>) {
    const next = permList().map((p, idx) => (idx === i ? { ...p, ...patch } : p));
    patchIncludes({ permissions: next });
  }
  function removePerm(i: number) {
    patchIncludes({ permissions: permList().filter((_, idx) => idx !== i) });
  }

  /* ---------------------------- servers ---------------------------- */

  const [newSrvKind, setNewSrvKind] = useState<string>("local");
  const [newSrvName, setNewSrvName] = useState("");
  const [newSrvFields, setNewSrvFields] = useState<Record<string, string>>({});

  async function onAddServer() {
    if (!draft) return;
    const kindDef = serverKindById(newSrvKind);
    const server: Partial<BrainServer> = {
      kind: newSrvKind,
      name: newSrvName.trim() || kindDef?.label || "Servidor",
      ...newSrvFields,
    };
    // Persist immediately if the brain already exists; otherwise stage in draft.
    if (draft.id) {
      const updated = await addServer(draft, server);
      if (updated) {
        setDraft(updated);
        toast.success("Servidor añadido.");
      }
    } else {
      const next: BrainServer = {
        id: `srv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        kind: newSrvKind,
        name: server.name as string,
        status: "pendiente",
        ...newSrvFields,
      };
      patchDraft({ servers: [...draft.servers, next] });
    }
    setNewSrvName("");
    setNewSrvFields({});
  }

  async function onRemoveServer(s: BrainServer) {
    if (!draft) return;
    if (draft.id) {
      const updated = await removeServer(draft, s.id);
      if (updated) setDraft(updated);
    } else {
      patchDraft({ servers: draft.servers.filter((x) => x.id !== s.id) });
    }
  }

  /**
   * Aplica un parche a un servidor (p.ej. su `adapter` de generación) y lo
   * persiste si el cerebro ya existe; si es nuevo, lo guarda en el borrador.
   * Mismo patrón que pingServer/onAddServer.
   */
  async function patchServer(serverId: string, patch: Partial<BrainServer>) {
    if (!draft) return;
    if (draft.id) {
      const updated = await updateServer(draft, serverId, patch);
      if (updated) setDraft(updated);
    } else {
      setDraft((d) =>
        d ? { ...d, servers: d.servers.map((x) => (x.id === serverId ? { ...x, ...patch, id: x.id } : x)) } : d,
      );
    }
  }

  async function pingServer(s: BrainServer) {
    setDraft((d) =>
      d ? { ...d, servers: d.servers.map((x) => (x.id === s.id ? { ...x, status: "probando" } : x)) } : d,
    );
    // Enrutado automático local-vs-remoto dentro de runtime.ts.
    const r = await pingServerRuntime(s, userId);
    const status = r.ok ? "ok" : r.reachable ? "error" : "pendiente";
    toast[r.ok ? "success" : "message"](r.detail || (r.ok ? "Servidor disponible." : "El servidor no respondió."));
    if (draft?.id) {
      const updated = await updateServer(draft, s.id, { status });
      if (updated) setDraft(updated);
    } else {
      setDraft((d) =>
        d ? { ...d, servers: d.servers.map((x) => (x.id === s.id ? { ...x, status } : x)) } : d,
      );
    }
  }

  /* ---- ejecutar / sincronizar contra el servidor (local o remoto) ---- */

  const [taskByServer, setTaskByServer] = useState<Record<string, string>>({});
  const [busyServer, setBusyServer] = useState<string | null>(null);
  const [resultByServer, setResultByServer] = useState<Record<string, string>>({});

  function setTaskFor(id: string, v: string) {
    setTaskByServer((m) => ({ ...m, [id]: v }));
  }

  async function runServer(s: BrainServer) {
    const task = (taskByServer[s.id] || "").trim();
    if (!task) {
      toast.error("Escribe una tarea para ejecutar.");
      return;
    }
    setBusyServer(s.id);
    try {
      const r = await runOnServer(s, task, { brain: draft?.name, scope: draft?.scope }, userId);
      if (r.ok) {
        const text = typeof r.result === "string" ? r.result : JSON.stringify(r.result, null, 2);
        setResultByServer((m) => ({ ...m, [s.id]: text }));
        toast.success(`Ejecutado (${r.via === "local" ? "directo" : "vía proxy"}).`);
      } else {
        setResultByServer((m) => ({ ...m, [s.id]: `Error: ${r.error ?? "desconocido"}` }));
        toast.message(r.error || "No se pudo ejecutar.");
      }
    } finally {
      setBusyServer(null);
    }
  }

  async function syncServer(s: BrainServer) {
    if (!draft?.id) {
      toast.error("Guarda el cerebro antes de sincronizar.");
      return;
    }
    setBusyServer(s.id);
    try {
      const bundle = await assembleBrainBundle(draft.id);
      if (!bundle) {
        toast.error("No se pudo ensamblar el cerebro.");
        return;
      }
      const r = await syncToServer(s, bundle, userId);
      if (r.ok) {
        const text =
          typeof r.stored === "string" ? r.stored : JSON.stringify(r.stored, null, 2);
        setResultByServer((m) => ({ ...m, [s.id]: text }));
        toast.success(`Sincronizado (${r.via === "local" ? "directo" : "vía proxy"}).`);
      } else {
        setResultByServer((m) => ({ ...m, [s.id]: `Error: ${r.error ?? "desconocido"}` }));
        toast.message(r.error || "No se pudo sincronizar.");
      }
    } finally {
      setBusyServer(null);
    }
  }

  /* ---------------------------- export / import ---------------------------- */

  async function onExport(b: Brain) {
    if (typeof window === "undefined") return;
    const bundle = await assembleBrainBundle(b.id);
    if (!bundle) {
      toast.error("No se pudo ensamblar el cerebro.");
      return;
    }
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    const slug = (b.name || "cerebro").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "cerebro";
    a.download = `${slug}.brain.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function onImport(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      const created = await importBrainBundle(json);
      if (created) {
        toast.success(`Cerebro «${created.name}» importado.`);
        await load();
      } else {
        toast.error("Archivo .brain.json no válido.");
      }
    } catch {
      toast.error("No se pudo leer el archivo.");
    }
    e.target.value = "";
  }

  /* ---------------------------- context selection ---------------------------- */

  const [selContext, setSelContext] = useState("global");
  const [selRef, setSelRef] = useState("");
  const [selBrain, setSelBrain] = useState("");
  const [selServers, setSelServers] = useState<string[]>([]);

  const selBrainObj = useMemo(() => brains.find((b) => b.id === selBrain) || null, [brains, selBrain]);

  async function applySelection() {
    if (!selBrain) {
      toast.error("Elige un cerebro para este contexto.");
      return;
    }
    const ok = await selectBrainForContext(selContext, selContext === "global" ? "" : selRef || "", selBrain, selServers);
    if (ok) {
      toast.success("Cerebro asignado a este contexto.");
      await load();
    } else {
      toast.error("No se pudo asignar.");
    }
  }

  function brainName(id: string) {
    return brains.find((b) => b.id === id)?.name ?? id.slice(0, 8);
  }

  /* ---------------------------- astraura ---------------------------- */

  async function suggest() {
    if (!hasProvider) {
      toast.error("Activa un proveedor de IA en Ajustes → IA & Modelos para que Astraura sugiera.");
      return;
    }
    setSuggesting(true);
    setSuggestion("");
    try {
      const summary = brains
        .map(
          (b) =>
            `- ${b.name} (alcance ${b.scope}, ${
              (b.includes.vaults.length || 0) +
              (b.includes.backends.length || 0) +
              (b.includes.personalities.length || 0) +
              (b.includes.runtimes.length || 0) +
              (b.includes.tokens.length || 0) +
              (b.includes.memories.length || 0)
            } elementos, ${b.servers.length} servidores${b.includes.bindScope ? ", vincula todo el alcance" : ""})`,
        )
        .join("\n");
      const content = `Eres Astraura, guía de StarSeed OS. Un "cerebro" es el contenedor maestro y portable que empaqueta TODO el contexto del usuario: memorias, baúles y folders, conexiones, sistemas de IA (configs y adaptaciones a Astraura y Aurora), permisos, accesos, ficheros, APIs, cuentas, fuentes y servidores. Un cerebro puede conectarse a Higgsfield, a cualquier servidor online o a un servidor local. Los usuarios eligen cerebros por contexto (global, perfil, grupo, página, chat) y qué servidor(es) usar.
Cerebros actuales del usuario:
${summary || "(ninguno todavía)"}
Sugiere en español, breve y accionable, cómo organizar sus cerebros: qué cerebros conviene tener, qué incluir en cada uno, qué servidores conectar y qué cerebro usar en cada contexto. Máximo 8 líneas.`;
      const messages: ChatMessage[] = [{ role: "user", content }];
      const r = await chatSmart({ messages, temperature: 0.5 });
      setSuggestion(r.text);
    } catch {
      toast.error("Astraura no pudo responder. Revisa tu proveedor de IA.");
    }
    setSuggesting(false);
  }

  /* ---------------------------- render ---------------------------- */

  if (!userId && !loading) {
    return (
      <div className="m-1 rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-white/60">
        Inicia sesión para crear y administrar tus cerebros.
      </div>
    );
  }

  return (
    <div className="space-y-6 p-1">
      {/* Header / concepto */}
      <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-cyan-500 to-fuchsia-600">
            <BrainIcon className="h-5 w-5 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-cyan-50">Cerebros · tu contexto portable</span>
            <span className="max-w-2xl text-[11px] text-cyan-300/70">
              Un cerebro empaqueta TODO: memorias, baúles y folders, conexiones, sistemas de IA con sus configs y
              adaptaciones a Astraura y Aurora, permisos, accesos, ficheros, APIs, cuentas, fuentes y servidores.
              Conéctalo a Higgsfield, a cualquier servidor online o a un servidor local, y elígelo por contexto.
            </span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="gap-2 border-cyan-500/30 text-cyan-100" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Actualizar
            </Button>
            <label>
              <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={onImport} />
              <span className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-cyan-500/30 px-3 py-1.5 text-sm text-cyan-100 hover:bg-cyan-500/10">
                <Upload className="h-4 w-4" /> Importar
              </span>
            </label>
            <Link
              href="/servidores"
              className="inline-flex items-center gap-2 rounded-md border border-cyan-500/30 px-3 py-1.5 text-sm text-cyan-100 hover:bg-cyan-500/10"
            >
              <Network className="h-4 w-4" /> Servidores (registro N:N)
            </Link>
            <Button size="sm" className="gap-2 bg-cyan-600 text-white hover:bg-cyan-500" onClick={startNew}>
              <Plus className="h-4 w-4" /> Nuevo cerebro
            </Button>
          </div>
        </div>
      </div>

      {/* Plantillas */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[11px] uppercase tracking-widest text-cyan-300/60">Plantillas</span>
        {BRAIN_TEMPLATES.map((t) => (
          <button
            key={t.id}
            onClick={() => startFromTemplate(t.id)}
            title={t.description}
            className="rounded-full border border-white/10 px-3 py-1 text-xs text-white/60 hover:border-cyan-400/40 hover:text-cyan-100"
          >
            {t.name}
          </button>
        ))}
      </div>

      {/* Editor */}
      {draft && (
        <BrainEditor
          draft={draft}
          isNew={editId === "__new__"}
          catalog={catalog}
          providers={providers}
          incSections={INC_SECTIONS}
          onClose={closeEditor}
          onSave={onSaveDraft}
          patchDraft={patchDraft}
          patchIncludes={patchIncludes}
          toggleInc={toggleInc}
          permList={permList}
          addPerm={addPerm}
          updatePerm={updatePerm}
          removePerm={removePerm}
          newSrvKind={newSrvKind}
          setNewSrvKind={setNewSrvKind}
          newSrvName={newSrvName}
          setNewSrvName={setNewSrvName}
          newSrvFields={newSrvFields}
          setNewSrvFields={setNewSrvFields}
          onAddServer={onAddServer}
          onRemoveServer={onRemoveServer}
          patchServer={patchServer}
          pingServer={pingServer}
          runServer={runServer}
          syncServer={syncServer}
          taskByServer={taskByServer}
          setTaskFor={setTaskFor}
          busyServer={busyServer}
          resultByServer={resultByServer}
          onExport={() => draft.id && onExport(draft)}
        />
      )}

      {/* Diálogo de fusión de cerebros */}
      {mergeA && (
        <BrainMergeDialog
          brainA={mergeA}
          brains={brains}
          onClose={closeMerge}
          onConfirm={onMergeConfirm}
        />
      )}

      {/* Lista de cerebros */}
      <div className="space-y-2">
        <span className="text-[11px] uppercase tracking-widest text-cyan-300/60">
          Tus cerebros ({brains.length})
        </span>
        {brains.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-white/50">
            Aún no tienes cerebros. Crea uno desde cero o usa una plantilla para empaquetar tu contexto.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {brains.map((b) => {
              const incCount =
                b.includes.vaults.length +
                b.includes.backends.length +
                b.includes.personalities.length +
                b.includes.runtimes.length +
                b.includes.tokens.length +
                b.includes.memories.length +
                b.includes.connections.length;
              return (
                <div key={b.id} className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="flex items-start gap-2">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-cyan-500/30 to-fuchsia-500/30">
                      <BrainIcon className="h-4 w-4 text-cyan-200" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-white">{b.name}</span>
                        <Badge variant="outline" className="border-white/15 text-[9px] text-white/50">
                          {SCOPES.find((s) => s.id === b.scope)?.label ?? b.scope}
                        </Badge>
                        {b.includes.bindScope && (
                          <Badge variant="outline" className="border-cyan-400/40 text-[9px] text-cyan-300">
                            todo el alcance
                          </Badge>
                        )}
                      </div>
                      {b.description && <p className="mt-0.5 line-clamp-2 text-[11px] text-white/45">{b.description}</p>}
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="gap-1 border-white/15 text-[10px] text-white/60">
                      <Layers className="h-3 w-3" /> {incCount} incluidos
                    </Badge>
                    <Badge variant="outline" className="gap-1 border-white/15 text-[10px] text-white/60">
                      <Server className="h-3 w-3" /> {b.servers.length} servidores
                    </Badge>
                    {b.includes.aiProvider && (
                      <Badge variant="outline" className="gap-1 border-fuchsia-400/30 text-[10px] text-fuchsia-200">
                        <Sparkles className="h-3 w-3" /> {b.includes.aiProvider}
                      </Badge>
                    )}
                    {b.servers.slice(0, 3).map((s) => (
                      <ServerStatusChip key={s.id} status={s.status} />
                    ))}
                  </div>

                  <LinkedRegistryServers brainId={b.id} brainName={b.name} />

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 gap-1.5 border-white/15 text-white/80" onClick={() => startEdit(b)}>
                      <Settings2 className="h-3.5 w-3.5" /> Editar
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-white/60" onClick={() => onDuplicate(b)}>
                      <Copy className="h-3.5 w-3.5" /> Duplicar
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1.5 text-fuchsia-200/80 hover:text-fuchsia-100"
                      onClick={() => openMerge(b)}
                      disabled={brains.length < 2}
                      title={brains.length < 2 ? "Necesitas al menos dos cerebros" : "Fusionar con otro cerebro"}
                    >
                      <GitMerge className="h-3.5 w-3.5" /> Fusionar
                    </Button>
                    <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-white/60" onClick={() => onExport(b)}>
                      <Download className="h-3.5 w-3.5" /> Exportar
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="ml-auto h-11 w-11 shrink-0 text-white/60 hover:text-red-400 focus-visible:text-red-400 motion-reduce:transition-none motion-reduce:active:scale-100 sm:h-8 sm:w-8"
                      onClick={() => onDelete(b)}
                      aria-label={nombreBotonEliminarCerebro(b.name)}
                      title={nombreBotonEliminarCerebro(b.name)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Selección por contexto */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <div className="mb-3 flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
          <BrainIcon className="h-3.5 w-3.5" /> Usar este cerebro en…
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-white/50">Contexto</span>
            <div className="flex flex-wrap gap-1.5">
              {CONTEXTS.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelContext(c.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs",
                    selContext === c.id
                      ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                      : "border-white/10 text-white/50 hover:text-white/80",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </label>
          {selContext !== "global" && (
            <label className="flex flex-col gap-1">
              <span className="text-xs text-white/50">Referencia (id de {selContext})</span>
              <Input
                value={selRef}
                onChange={(e) => setSelRef(e.target.value)}
                placeholder="ID del perfil/grupo/página/chat"
                className="border-white/15 bg-black/30 text-white placeholder:text-white/30"
              />
            </label>
          )}
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-white/50">Cerebro</span>
            <select
              value={selBrain}
              onChange={(e) => {
                setSelBrain(e.target.value);
                const b = brains.find((x) => x.id === e.target.value);
                setSelServers((b?.servers || []).map((s) => s.id));
              }}
              className="rounded-md border border-white/15 bg-black/30 px-2 py-2 text-sm text-white"
            >
              <option value="">— elige un cerebro —</option>
              {brains.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
          {selBrainObj && selBrainObj.servers.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-white/50">Servidor(es)</span>
              <div className="flex flex-wrap gap-1.5">
                {selBrainObj.servers.map((s) => {
                  const on = selServers.includes(s.id);
                  return (
                    <button
                      key={s.id}
                      onClick={() => setSelServers((cur) => (cur.includes(s.id) ? cur.filter((x) => x !== s.id) : [...cur, s.id]))}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px]",
                        on ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200" : "border-white/10 text-white/50",
                      )}
                    >
                      {on ? <Check className="h-3 w-3" /> : <Server className="h-3 w-3" />}
                      {serverKindById(String(s.kind))?.icon ?? ""} {s.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        <div className="mt-3">
          <Button size="sm" className="gap-2 bg-cyan-600 text-white hover:bg-cyan-500" onClick={applySelection}>
            <Check className="h-4 w-4" /> Usar aquí
          </Button>
        </div>

        {selections.length > 0 && (
          <div className="mt-4">
            <div className="mb-1 text-[10px] uppercase tracking-widest text-cyan-300/50">Selecciones actuales</div>
            <div className="space-y-1">
              {selections.map((s, i) => (
                <div
                  key={`${s.context}:${s.context_ref}:${i}`}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5 text-[11px] text-white/70"
                >
                  <Badge variant="outline" className="border-cyan-400/30 text-[9px] text-cyan-200">
                    {CONTEXTS.find((c) => c.id === s.context)?.label ?? s.context}
                    {s.context_ref ? ` · ${s.context_ref}` : ""}
                  </Badge>
                  <BrainIcon className="h-3 w-3 text-cyan-300/70" />
                  <span className="text-white/85">{brainName(s.brain_id)}</span>
                  {s.server_ids.length > 0 && (
                    <span className="text-white/40">· {s.server_ids.length} servidor(es)</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Convertir este equipo en cerebro */}
      <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/10 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Terminal className="h-4 w-4 text-emerald-300" />
          <span className="text-sm font-semibold text-emerald-50">Convierte este equipo en cerebro</span>
          <span className="text-[11px] text-emerald-300/70">
            Un pequeño servidor local (sin dependencias) que actúa como cerebro.
          </span>
        </div>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12px] text-emerald-100/80">
          <li>
            Descarga el servidor de referencia{" "}
            <a href="/brain/local_brain.py" download className="text-emerald-200 underline hover:text-emerald-100">
              local_brain.py
            </a>{" "}
            (Python 3, sin dependencias).
          </li>
          <li>
            Ejecútalo: <code className="rounded bg-black/40 px-1 text-emerald-100">python3 local_brain.py</code> — escuchará en{" "}
            <code className="rounded bg-black/40 px-1 text-emerald-100">http://127.0.0.1:8800</code>.
          </li>
          <li>
            En un cerebro, añade un servidor de tipo «Servidor local» con la URL{" "}
            <code className="rounded bg-black/40 px-1 text-emerald-100">http://localhost:8800</code> y pulsa Probar.
          </li>
          <li>Apunta un folder de Syncthing a ./starseed_brain para sincronizar entre dispositivos.</li>
        </ol>
        <div className="mt-2 flex flex-wrap gap-2">
          <a
            href="/brain/local_brain.py"
            download
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-500/10"
          >
            <Download className="h-3.5 w-3.5" /> Descargar local_brain.py
          </a>
          <a
            href="/brain/README.md"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-100 hover:bg-emerald-500/10"
          >
            <BookOpen className="h-3.5 w-3.5" /> Guía y contrato
          </a>
        </div>
      </div>

      {/* Terminal y dispositivos (integrada dentro de Cerebros) */}
      <BrainsTerminalSection />

      {/* Fusionar y duplicar memorias (Bóveda del Exocórtex) */}
      <MemoryMergePanel />

      {/* Astraura */}
      <div className="rounded-xl border border-fuchsia-500/20 bg-fuchsia-950/10 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="h-4 w-4 text-fuchsia-300" />
          <span className="text-sm font-semibold text-fuchsia-50">Astraura</span>
          <span className="text-[11px] text-fuchsia-300/70">Sugiere cómo organizar tus cerebros.</span>
          <Button size="sm" className="ml-auto gap-2 bg-fuchsia-600 text-white hover:bg-fuchsia-500" onClick={suggest} disabled={suggesting}>
            <Wand2 className={cn("h-4 w-4", suggesting && "animate-pulse")} /> Sugerir cómo organizar mis cerebros
          </Button>
        </div>
        {!hasProvider && (
          <p className="mt-2 text-[11px] text-fuchsia-200/60">
            Activa un proveedor de IA en Ajustes → IA & Modelos para usar a Astraura.
          </p>
        )}
        {suggestion && (
          <pre className="mt-3 whitespace-pre-wrap rounded-lg border border-fuchsia-500/20 bg-black/30 p-3 text-[12px] leading-relaxed text-fuchsia-100">
            {suggestion}
          </pre>
        )}
      </div>
    </div>
  );
}

/* ====================================================================== */
/* Diálogo de fusión de cerebros (A + B → resultado)                       */
/* ====================================================================== */

/**
 * BrainMergeDialog — overlay para fusionar el cerebro A con otro (B). Muestra
 * un selector del segundo cerebro y una PREVISUALIZACIÓN en vivo de lo que
 * resultará (unión deduplicada de incluidos + servidores, con conteos). Por
 * defecto NO destruye los originales; el usuario puede optar por reemplazarlos.
 * Crystal Liquid Glass, responsive y con reduced-motion.
 */
function BrainMergeDialog({
  brainA,
  brains,
  onClose,
  onConfirm,
}: {
  brainA: Brain;
  brains: Brain[];
  onClose: () => void;
  onConfirm: (idA: string, idB: string, opts: MergeBrainsOptions) => void;
}) {
  const confirm = useConfirm();
  const others = useMemo(() => brains.filter((b) => b.id !== brainA.id), [brains, brainA.id]);
  const [idB, setIdB] = useState<string>(others[0]?.id ?? "");
  const [name, setName] = useState("");
  const [replaceSources, setReplaceSources] = useState(false);
  const [preview, setPreview] = useState<BrainMergePreview | null>(null);
  const [loading, setLoading] = useState(false);

  const brainB = useMemo(() => brains.find((b) => b.id === idB) || null, [brains, idB]);

  useEffect(() => {
    let alive = true;
    if (!idB) {
      setPreview(null);
      return;
    }
    setLoading(true);
    previewMergeBrains(brainA.id, idB, { name: name || undefined })
      .then((p) => {
        if (alive) setPreview(p);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [brainA.id, idB, name]);

  const COUNT_LABELS: { key: string; label: string; icon: string }[] = [
    { key: "memories", label: "Memorias", icon: "🧠" },
    { key: "vaults", label: "Baúles", icon: "🗄️" },
    { key: "backends", label: "Almacenes", icon: "📦" },
    { key: "personalities", label: "Personalidades", icon: "🌸" },
    { key: "runtimes", label: "Runtimes", icon: "🤖" },
    { key: "tokens", label: "Tokens", icon: "🔐" },
    { key: "connections", label: "Conexiones", icon: "🔌" },
    { key: "servers", label: "Servidores", icon: "🖥️" },
  ];

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Fusionar cerebros"
        className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,44rem)] max-h-[88vh] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border border-fuchsia-500/30 bg-black/85 p-5 shadow-2xl backdrop-blur-2xl"
      >
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-fuchsia-500 to-cyan-500">
            <GitMerge className="h-4 w-4 text-white" />
          </div>
          <span className="text-sm font-semibold text-fuchsia-50">Fusionar cerebros</span>
          <button
            onClick={onClose}
            className="ml-auto cursor-pointer rounded-md p-1 text-white/50 transition-colors motion-reduce:transition-none hover:bg-white/10 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* A + B → resultado */}
        <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-1 text-cyan-100">
            <BrainIcon className="h-3.5 w-3.5" />
            <span className="max-w-[12rem] truncate">{brainA.name}</span>
          </span>
          <span className="text-fuchsia-300">+</span>
          <select
            value={idB}
            onChange={(e) => setIdB(e.target.value)}
            className="rounded-full border border-fuchsia-400/40 bg-fuchsia-500/10 px-3 py-1 text-fuchsia-100"
          >
            {others.length === 0 && <option value="">— no hay otro cerebro —</option>}
            {others.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          <span className="text-fuchsia-300">→</span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-3 py-1 text-emerald-100">
            <Sparkles className="h-3.5 w-3.5" />
            <span className="max-w-[14rem] truncate">
              {name.trim() || (brainB ? `${brainA.name} + ${brainB.name}` : "resultado")}
            </span>
          </span>
        </div>

        {/* Nombre del resultado */}
        <label className="mt-4 flex flex-col gap-1">
          <span className="text-[11px] text-white/50">Nombre del cerebro resultante</span>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={brainB ? `${brainA.name} + ${brainB.name}` : "Nombre de la fusión"}
            className="h-8 border-white/15 bg-black/30 text-white placeholder:text-white/30"
          />
        </label>

        {/* Previsualización de conteos */}
        <div className="mt-4 rounded-lg border border-white/10 bg-black/25 p-3">
          <div className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-widest text-fuchsia-300/60">
            <Layers className="h-3.5 w-3.5" /> Vista previa de la unión
            {loading && <RefreshCw className="ml-1 h-3 w-3 animate-spin text-white/40 motion-reduce:animate-none" />}
          </div>
          {!brainB ? (
            <p className="text-[11px] text-white/40">Elige un segundo cerebro para previsualizar.</p>
          ) : preview ? (
            <>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                {COUNT_LABELS.map((c) => {
                  const n = preview.counts[c.key] ?? 0;
                  return (
                    <div
                      key={c.key}
                      className={cn(
                        "flex flex-col items-center rounded-lg border px-2 py-1.5",
                        n > 0 ? "border-fuchsia-400/30 bg-fuchsia-500/5" : "border-white/10 bg-black/20",
                      )}
                    >
                      <span className="text-base leading-none">{c.icon}</span>
                      <span className="mt-0.5 text-sm font-semibold text-white">{n}</span>
                      <span className="text-[9px] text-white/45">{c.label}</span>
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-[10px] text-white/45">
                Unión deduplicada. {brainA.name} aporta {preview.sourceTotals.a} elementos y{" "}
                {brainB.name} aporta {preview.sourceTotals.b}; el resultado combina sin duplicar.
                {preview.includes.bindScope && " El resultado vincula todo el alcance."}
              </p>
            </>
          ) : (
            <p className="text-[11px] text-white/40">No se pudo previsualizar.</p>
          )}
        </div>

        {/* Reemplazar originales */}
        <label className="mt-4 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
          <div className="flex flex-col">
            <span className="text-[11px] font-medium text-white/80">Reemplazar los cerebros originales</span>
            <span className="text-[10px] text-white/40">
              Por defecto se conservan A y B. Actívalo sólo si quieres eliminarlos tras fusionar.
            </span>
          </div>
          <Switch checked={replaceSources} onCheckedChange={setReplaceSources} />
        </label>

        {/* Acciones */}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button size="sm" variant="ghost" className="gap-1.5 text-white/60" onClick={onClose}>
            <X className="h-4 w-4" /> Cancelar
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-fuchsia-600 text-white hover:bg-fuchsia-500"
            disabled={!idB}
            onClick={async () => {
              const msg = replaceSources
                ? `Se creará la fusión y se ELIMINARÁN «${brainA.name}» y «${brainB?.name}». ¿Continuar?`
                : `Se creará un nuevo cerebro fusionando «${brainA.name}» y «${brainB?.name}» (los originales se conservan). ¿Continuar?`;
              if (!(await confirm({ title: "Fusionar cerebros", description: msg, destructive: replaceSources }))) return;
              onConfirm(brainA.id, idB, { name: name || undefined, replaceSources });
            }}
          >
            <GitMerge className="h-4 w-4" /> Fusionar
          </Button>
        </div>
      </div>
    </>
  );
}

/* ====================================================================== */
/* Terminal integrada + dispositivos (dentro de Cerebros)                  */
/* ====================================================================== */

/**
 * BrainsTerminalSection — monta la Terminal integrada del OS (consola sandbox
 * sobre memorias/cerebros/dispositivos) y el panel de Dispositivos como
 * servidores, ANTES accesibles desde la ruta/botón suelto «/terminal». Ahora
 * viven aquí, dentro de Cerebros, como una sección plegable propia.
 *
 * El ancla `id="terminal"` permite enlazar directamente con `/cerebros#terminal`.
 * Por defecto arranca plegada para no cargar la consola hasta que se pida; al
 * abrirla (o si el hash apunta aquí) se monta su contenido.
 */
function BrainsTerminalSection() {
  const [open, setOpen] = useState(false);

  // Si la URL apunta a #terminal, abre y desplaza suavemente hasta la sección.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const focus = () => {
      if (window.location.hash === "#terminal") {
        setOpen(true);
        try {
          document.getElementById("terminal")?.scrollIntoView({ behavior: "smooth", block: "start" });
        } catch {
          /* noop */
        }
      }
    };
    focus();
    window.addEventListener("hashchange", focus);
    return () => window.removeEventListener("hashchange", focus);
  }, []);

  return (
    <section id="terminal" className="scroll-mt-24 rounded-xl border border-emerald-500/20 bg-emerald-950/10 p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full cursor-pointer flex-wrap items-center gap-2 text-left transition-colors hover:text-emerald-100"
      >
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-emerald-500 to-cyan-500">
          <Terminal className="h-4 w-4 text-white" />
        </div>
        <span className="text-sm font-semibold text-emerald-50">Terminal y dispositivos</span>
        <span className="hidden text-[11px] text-emerald-300/70 sm:inline">
          Consola integrada del OS (sandbox) + tus dispositivos online como servidores.
        </span>
        <span className="ml-auto text-emerald-200/70">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
      </button>

      {open && (
        <div className="mt-4 grid grid-cols-1 gap-6">
          {/* Terminal integrada (consola sandbox sobre el propio OS). */}
          <TerminalConsole />
          {/* Dispositivos como servidores (presencia en vivo). */}
          <DevicesPanel />
        </div>
      )}
    </section>
  );
}

/* ====================================================================== */
/* Editor de cerebro                                                       */
/* ====================================================================== */

function BrainEditor(props: {
  draft: Brain;
  isNew: boolean;
  catalog: BrainCatalog | null;
  providers: { id: string; label: string; enabled: boolean }[];
  incSections: { key: IncKey; label: string; icon: string }[];
  onClose: () => void;
  onSave: () => void;
  patchDraft: (p: Partial<Brain>) => void;
  patchIncludes: (p: Partial<BrainIncludes>) => void;
  toggleInc: (key: IncKey, id: string) => void;
  permList: () => BrainPermission[];
  addPerm: () => void;
  updatePerm: (i: number, p: Partial<BrainPermission>) => void;
  removePerm: (i: number) => void;
  newSrvKind: string;
  setNewSrvKind: (s: string) => void;
  newSrvName: string;
  setNewSrvName: (s: string) => void;
  newSrvFields: Record<string, string>;
  setNewSrvFields: (f: Record<string, string>) => void;
  onAddServer: () => void;
  onRemoveServer: (s: BrainServer) => void;
  patchServer: (serverId: string, patch: Partial<BrainServer>) => void;
  pingServer: (s: BrainServer) => void;
  runServer: (s: BrainServer) => void;
  syncServer: (s: BrainServer) => void;
  taskByServer: Record<string, string>;
  setTaskFor: (id: string, v: string) => void;
  busyServer: string | null;
  resultByServer: Record<string, string>;
  onExport: () => void;
}) {
  const {
    draft,
    isNew,
    catalog,
    providers,
    incSections,
    onClose,
    onSave,
    patchDraft,
    patchIncludes,
    toggleInc,
    permList,
    addPerm,
    updatePerm,
    removePerm,
    newSrvKind,
    setNewSrvKind,
    newSrvName,
    setNewSrvName,
    newSrvFields,
    setNewSrvFields,
    onAddServer,
    onRemoveServer,
    patchServer,
    pingServer,
    runServer,
    syncServer,
    taskByServer,
    setTaskFor,
    busyServer,
    resultByServer,
    onExport,
  } = props;

  const refsFor = (key: IncKey): NamedRef[] => {
    if (!catalog) return [];
    const map: Record<IncKey, NamedRef[]> = {
      vaults: catalog.vaults,
      backends: catalog.backends,
      personalities: catalog.personalities,
      runtimes: catalog.runtimes,
      tokens: catalog.tokens,
      memories: catalog.memories,
    };
    return map[key] || [];
  };

  const newKindDef = serverKindById(newSrvKind);

  return (
    <div className="rounded-2xl border border-cyan-500/30 bg-cyan-950/10 p-4 space-y-5">
      <div className="flex items-center gap-2">
        <BrainIcon className="h-4 w-4 text-cyan-300" />
        <span className="text-sm font-semibold text-cyan-50">{isNew ? "Nuevo cerebro" : `Editar: ${draft.name || "cerebro"}`}</span>
        <div className="ml-auto flex gap-2">
          {!isNew && (
            <Button size="sm" variant="ghost" className="gap-1.5 text-white/60" onClick={onExport}>
              <Download className="h-3.5 w-3.5" /> Exportar
            </Button>
          )}
          <Button size="sm" className="gap-1.5 bg-cyan-600 text-white hover:bg-cyan-500" onClick={onSave}>
            <Save className="h-3.5 w-3.5" /> Guardar
          </Button>
          <Button size="sm" variant="ghost" className="gap-1.5 text-white/60" onClick={onClose}>
            <X className="h-3.5 w-3.5" /> Cerrar
          </Button>
        </div>
      </div>

      {/* Datos básicos */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="text-xs text-white/50">Nombre</span>
          <Input
            value={draft.name}
            onChange={(e) => patchDraft({ name: e.target.value })}
            placeholder="Nombre del cerebro"
            className="border-white/15 bg-black/30 text-white placeholder:text-white/30"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs text-white/50">Alcance</span>
          <div className="flex flex-wrap gap-1.5">
            {SCOPES.map((s) => (
              <button
                key={s.id}
                onClick={() => patchDraft({ scope: s.id, scope_ref: s.id === "account" ? null : draft.scope_ref })}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs",
                  draft.scope === s.id
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                    : "border-white/10 text-white/50 hover:text-white/80",
                )}
              >
                {s.label}
              </button>
            ))}
          </div>
        </label>
      </div>

      {draft.scope !== "account" && (
        <label className="flex flex-col gap-1">
          <span className="text-xs text-white/50">Referencia del alcance (id de {draft.scope})</span>
          <Input
            value={draft.scope_ref ?? ""}
            onChange={(e) => patchDraft({ scope_ref: e.target.value })}
            placeholder="ID del perfil/grupo/página"
            className="border-white/15 bg-black/30 text-white placeholder:text-white/30"
          />
        </label>
      )}

      <label className="flex flex-col gap-1">
        <span className="text-xs text-white/50">Descripción</span>
        <Textarea
          value={draft.description}
          onChange={(e) => patchDraft({ description: e.target.value })}
          placeholder="¿Qué contexto empaqueta este cerebro y para qué lo usarás?"
          className="min-h-[64px] border-white/15 bg-black/30 text-white placeholder:text-white/30"
        />
      </label>

      {/* Vincular todo el alcance */}
      <label className="flex items-center justify-between gap-2 rounded-lg border border-cyan-500/20 bg-black/20 px-3 py-2">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-cyan-50">Vincular todo el alcance</span>
          <span className="text-[10px] text-white/40">Incluye automáticamente todo lo que exista en este alcance (baúles, almacenes, memorias…).</span>
        </div>
        <Switch checked={draft.includes.bindScope} onCheckedChange={(v) => patchIncludes({ bindScope: v })} />
      </label>

      {/* Incluye: multi-selects */}
      <div className={cn("space-y-3", draft.includes.bindScope && "opacity-50 pointer-events-none")}>
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
          <Layers className="h-3.5 w-3.5" /> Incluye
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {incSections.map((sec) => {
            const refs = refsFor(sec.key);
            const selected = draft.includes[sec.key] as string[];
            return (
              <div key={sec.key} className="rounded-lg border border-white/10 bg-black/20 p-2">
                <div className="mb-1 flex items-center gap-1.5 text-xs text-white/70">
                  <span>{sec.icon}</span> {sec.label}
                  <span className="ml-auto text-[10px] text-white/35">{selected.length}/{refs.length}</span>
                </div>
                {refs.length === 0 ? (
                  <div className="text-[10px] text-white/30">Sin elementos en tu cuenta.</div>
                ) : (
                  <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto">
                    {refs.map((r) => {
                      const on = selected.includes(r.id);
                      return (
                        <button
                          key={r.id}
                          onClick={() => toggleInc(sec.key, r.id)}
                          className={cn(
                            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]",
                            on ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100" : "border-white/10 text-white/55 hover:text-white/90",
                          )}
                        >
                          {on && <Check className="h-3 w-3" />} {r.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Conexiones (texto libre) */}
          <div className="rounded-lg border border-white/10 bg-black/20 p-2">
            <div className="mb-1 flex items-center gap-1.5 text-xs text-white/70">
              <Plug className="h-3.5 w-3.5" /> Conexiones
              <span className="ml-auto text-[10px] text-white/35">{draft.includes.connections.length}</span>
            </div>
            <Input
              value={draft.includes.connections.join(", ")}
              onChange={(e) =>
                patchIncludes({
                  connections: e.target.value
                    .split(",")
                    .map((x) => x.trim())
                    .filter(Boolean),
                })
              }
              placeholder="syncthing, drive, vps, vpn… (separadas por comas)"
              aria-label="Conexiones (separadas por comas)"
              className="h-8 border-white/15 bg-black/30 text-white placeholder:text-white/30"
            />
          </div>
        </div>
      </div>

      {/* IA: proveedor + nota Aurora */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1.5 text-xs text-white/50">
            <Cpu className="h-3.5 w-3.5" /> Proveedor de IA (Astraura)
          </span>
          <select
            value={draft.includes.aiProvider ?? ""}
            onChange={(e) => patchIncludes({ aiProvider: e.target.value || undefined })}
            className="rounded-md border border-white/15 bg-black/30 px-2 py-2 text-sm text-white"
          >
            <option value="">— por defecto del sistema —</option>
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
                {p.enabled ? "" : " (inactivo)"}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="flex items-center gap-1.5 text-xs text-white/50">
            <Sparkles className="h-3.5 w-3.5" /> Personalidad Aurora
          </span>
          <select
            value={(draft.includes.personalities[0] as string) ?? ""}
            onChange={(e) => {
              const v = e.target.value;
              const rest = (draft.includes.personalities as string[]).filter((x) => x !== v);
              patchIncludes({ personalities: v ? [v, ...rest] : rest });
            }}
            className="rounded-md border border-white/15 bg-black/30 px-2 py-2 text-sm text-white"
          >
            <option value="">— ninguna / por defecto —</option>
            {(catalog?.personalities || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Sistema multi-agente (este cerebro) */}
      <BrainMoaSection brainId={draft.id} isNew={isNew} />

      {/* Catálogo OSS por cerebro: AGENTS/Apps, Runtimes, Servidores, Almacenamiento */}
      <BrainOssCatalogSection brainId={draft.id} isNew={isNew} />

      {/* Integraciones funcionales por cerebro (override de la config global) */}
      <BrainIntegrationsSection brainId={draft.id} isNew={isNew} />

      {/* Canales (este cerebro) */}
      <BrainChannelsSection brainId={draft.id} isNew={isNew} />

      {/* Memorias (este cerebro) */}
      <BrainMemoriesSection brainId={draft.id} isNew={isNew} />

      {/* Bibliotecas (acceso + sync + administrar) por cerebro */}
      <BrainLibrariesSection brainId={draft.id} isNew={isNew} />

      {/* Externos (vínculos de acceso con token) por cerebro — Ola 281 · E5.
          Solo cuando el cerebro ya existe (tiene id real); un cerebro nuevo aún
          no puede tener vínculos porque no hay id persistido que referenciar. */}
      {!isNew && draft.id ? <BrainExternosSection brain={draft} /> : null}

      {/* Auto-actualización + Recomendaciones (skill por defecto del cerebro) */}
      <AutoUpdatePanel brainId={draft.id} isNew={isNew} />

      {/* Permisos */}
      <div className="rounded-lg border border-white/10 bg-black/20 p-2">
        <div className="mb-2 flex items-center gap-1.5 text-xs text-white/70">
          <ShieldCheck className="h-3.5 w-3.5" /> Permisos
          <Button size="sm" variant="ghost" className="ml-auto h-6 gap-1 px-2 text-[11px] text-cyan-200" onClick={addPerm}>
            <Plus className="h-3 w-3" /> Añadir
          </Button>
        </div>
        {permList().length === 0 ? (
          <div className="text-[10px] text-white/30">Sin permisos definidos (sólo tú, el propietario).</div>
        ) : (
          <div className="space-y-1.5">
            {permList().map((p, i) => (
              <div key={i} className="flex flex-wrap items-center gap-1.5">
                <Input
                  value={p.who}
                  onChange={(e) => updatePerm(i, { who: e.target.value })}
                  placeholder="¿A quién? (usuario, grupo, página)"
                  aria-label={`¿A quién? (usuario, grupo, página) — permiso ${i + 1}`}
                  className="h-8 flex-1 border-white/15 bg-black/30 text-white placeholder:text-white/30"
                />
                <select
                  value={p.level}
                  onChange={(e) => updatePerm(i, { level: e.target.value })}
                  aria-label={`Nivel de permiso ${i + 1}`}
                  className="h-8 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white"
                >
                  {PERM_LEVELS.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
                <button onClick={() => removePerm(i)} className="text-white/30 hover:text-red-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Servidores */}
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
          <Server className="h-3.5 w-3.5" /> Servidores
        </div>

        {draft.servers.length > 0 && (
          <div className="space-y-1.5">
            {draft.servers.map((s) => {
              const isLocal = String(s.kind) === "local";
              const busy = busyServer === s.id;
              const result = resultByServer[s.id];
              return (
                <div key={s.id} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base">{serverKindById(String(s.kind))?.icon ?? "🔌"}</span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm text-white">{s.name}</span>
                        <Badge variant="outline" className="border-white/15 text-[9px] text-white/50">
                          {serverKindById(String(s.kind))?.label ?? s.kind}
                        </Badge>
                        <Badge variant="outline" className="border-white/15 text-[9px] text-white/40">
                          {isLocal ? "directo" : "vía proxy"}
                        </Badge>
                        <ServerStatusChip status={s.status} />
                      </div>
                      {s.endpoint && <div className="truncate text-[10px] text-white/35">{String(s.endpoint)}</div>}
                    </div>
                    <div className="ml-auto flex items-center gap-1">
                      <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-white/60" onClick={() => pingServer(s)}>
                        <Plug className="h-3.5 w-3.5" /> Probar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 gap-1 px-2 text-cyan-200"
                        disabled={busy}
                        onClick={() => syncServer(s)}
                      >
                        <UploadCloud className="h-3.5 w-3.5" /> Sincronizar
                      </Button>
                      <button onClick={() => onRemoveServer(s)} className="text-white/30 hover:text-red-400">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Adaptador de generación (Higgsfield / cualquier API de gen) */}
                  {(String(s.kind) === "higgsfield" || String(s.kind) === "online") && (
                    <GenAdapterEditor server={s} patchServer={patchServer} />
                  )}

                  {/* Ejecutar una tarea contra este servidor */}
                  <div className="mt-2 flex flex-wrap items-end gap-2">
                    <Textarea
                      value={taskByServer[s.id] ?? ""}
                      onChange={(e) => setTaskFor(s.id, e.target.value)}
                      placeholder="Tarea para este cerebro (p.ej. «resume mi contexto»)…"
                      aria-label={`Tarea para ${s.name || "este servidor"}`}
                      className="min-h-[38px] flex-1 border-white/15 bg-black/30 text-white placeholder:text-white/30"
                    />
                    <Button
                      size="sm"
                      className="gap-1.5 bg-cyan-600 text-white hover:bg-cyan-500"
                      disabled={busy}
                      onClick={() => runServer(s)}
                    >
                      <Play className={cn("h-3.5 w-3.5", busy && "animate-pulse")} /> Ejecutar
                    </Button>
                  </div>
                  {result && <RunResultView text={result} />}
                </div>
              );
            })}
          </div>
        )}

        {/* Añadir servidor */}
        <div className="rounded-lg border border-cyan-500/20 bg-black/20 p-2 space-y-2">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            {SERVER_KINDS.map((k) => (
              <button
                key={k.id}
                onClick={() => {
                  setNewSrvKind(k.id);
                  setNewSrvName(k.label);
                  setNewSrvFields(
                    k.id === "higgsfield"
                      ? { endpoint: "https://api.higgsfield.ai", keyRef: "higgsfield" }
                      : k.id === "local"
                        ? { endpoint: "http://localhost:8800" }
                        : {},
                  );
                }}
                className={cn(
                  "rounded-lg border px-2 py-1.5 text-left text-[11px]",
                  newSrvKind === k.id ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-50" : "border-white/10 text-white/55 hover:text-white/90",
                )}
              >
                <span className="mr-1">{k.icon}</span>
                {k.label}
              </button>
            ))}
          </div>
          {newKindDef && <p className="text-[10px] text-white/45">{newKindDef.blurb}</p>}
          {newSrvKind === "higgsfield" && (
            <div className="rounded-md border border-fuchsia-400/30 bg-fuchsia-950/20 p-2 text-[10px] text-fuchsia-200/80">
              <span className="font-medium text-fuchsia-100">Preset Higgsfield.</span> Endpoint{" "}
              <code className="text-fuchsia-100">https://api.higgsfield.ai</code>. En el campo «Clave», pega el{" "}
              <span className="font-medium">nombre</span> de tu clave guardada en la bóveda (nunca la clave en claro). Se
              conecta vía el proxy del bot.
            </div>
          )}
          {(newSrvKind === "higgsfield" || newSrvKind === "online" || newSrvKind === "vps") && (
            <p className="text-[10px] text-white/35">
              Servidor remoto: se contacta a través del proxy del bot usando la clave de tu bóveda.
            </p>
          )}
          {newSrvKind === "local" && (
            <p className="text-[10px] text-white/35">
              Servidor local: se contacta directo desde el navegador (debe enviar CORS permisivo).
            </p>
          )}
          <Input
            value={newSrvName}
            onChange={(e) => setNewSrvName(e.target.value)}
            placeholder="Nombre del servidor"
            aria-label="Nombre del servidor"
            className="h-8 border-white/15 bg-black/30 text-white placeholder:text-white/30"
          />
          {(newKindDef?.fields ?? []).map((f) => (
            <Input
              key={f.key}
              value={newSrvFields[f.key] ?? ""}
              onChange={(e) => setNewSrvFields({ ...newSrvFields, [f.key]: e.target.value })}
              placeholder={f.label}
              aria-label={f.label}
              className="h-8 border-white/15 bg-black/30 text-white placeholder:text-white/30"
            />
          ))}
          <Button size="sm" className="gap-1.5 bg-cyan-600 text-white hover:bg-cyan-500" onClick={onAddServer}>
            <Plus className="h-3.5 w-3.5" /> Añadir servidor
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ====================================================================== */
/* Sistema multi-agente por cerebro (override de la config global Aurora)   */
/* ====================================================================== */

/**
 * Configuración multi-agente específica de UN cerebro. Por defecto usa la
 * configuración GLOBAL de Aurora (`starseed.moa.config.v1`), de modo que los
 * cerebros existentes no se ven afectados. Si el usuario personaliza, el
 * override se guarda en `starseed.brain.<id>.moa`.
 */
interface BrainMoaOverride {
  useGlobal: boolean;
  mode: MoaMode;
  autoSelect: boolean;
  engineId: string | null;
}

const DEFAULT_BRAIN_MOA: BrainMoaOverride = {
  useGlobal: true,
  mode: "router",
  autoSelect: true,
  engineId: "together-moa",
};

function brainMoaKey(brainId: string) {
  return `starseed.brain.${brainId}.moa`;
}

function loadBrainMoa(brainId: string): BrainMoaOverride {
  if (typeof window === "undefined" || !brainId) return DEFAULT_BRAIN_MOA;
  try {
    const raw = window.localStorage.getItem(brainMoaKey(brainId));
    if (raw) return { ...DEFAULT_BRAIN_MOA, ...JSON.parse(raw) } as BrainMoaOverride;
  } catch {
    /* noop */
  }
  return DEFAULT_BRAIN_MOA;
}

function saveBrainMoa(brainId: string, cfg: BrainMoaOverride) {
  if (typeof window === "undefined" || !brainId) return;
  try {
    window.localStorage.setItem(brainMoaKey(brainId), JSON.stringify(cfg));
  } catch {
    /* noop */
  }
}

const BRAIN_MOA_MODES: { id: MoaMode; label: string; icon: typeof Cpu }[] = [
  { id: "single", label: "Único", icon: Cpu },
  { id: "router", label: "Router inteligente", icon: GitBranch },
  { id: "moa", label: "Mixture of Agents", icon: Layers },
  { id: "crew", label: "Crew", icon: Workflow },
];

function BrainMoaSection({ brainId, isNew }: { brainId: string; isNew: boolean }) {
  const [cfg, setCfg] = useState<BrainMoaOverride>(DEFAULT_BRAIN_MOA);

  // Prueba en vivo: ejecuta una solicitud corta a TRAVÉS de chatSmart({ brainId })
  // para que la config multi-agente de ESTE cerebro se resuelva y ejecute de
  // verdad en runMoA (single/router/moa/crew + memorias vinculadas).
  const [testing, setTesting] = useState(false);
  const [testOut, setTestOut] = useState("");
  const [testProgress, setTestProgress] = useState("");

  useEffect(() => {
    setCfg(loadBrainMoa(brainId));
  }, [brainId]);

  function update(patch: Partial<BrainMoaOverride>) {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveBrainMoa(brainId, next);
  }

  async function runTest() {
    if (!brainId) {
      toast.error("Guarda el cerebro antes de probar su sistema multi-agente.");
      return;
    }
    const hasProvider = (() => {
      try {
        return loadConfigs().some((c) => c.enabled);
      } catch {
        return false;
      }
    })();
    if (!hasProvider) {
      toast.error("Activa un proveedor de IA en Ajustes → IA & Modelos.");
      return;
    }
    setTesting(true);
    setTestOut("");
    setTestProgress("");
    try {
      const messages: ChatMessage[] = [
        {
          role: "user",
          content:
            "Preséntate en una frase como el sistema de IA de este cerebro y di qué modo multi-agente estás usando.",
        },
      ];
      // brainId hace que runMoA resuelva el override por cerebro (modo + motor)
      // e inyecte las memorias vinculadas a este cerebro.
      const r = await chatSmart({
        messages,
        brainId,
        temperature: 0.4,
        onChunk: (delta) => setTestOut((acc) => acc + delta),
        // Migas de progreso del runtime (no intrusivas): muestran qué ruta tomó.
        onProgress: (stage, detail) => setTestProgress(detail ? `${stage} · ${detail}` : stage),
      });
      const text = (r?.text || "").trim();
      // Si el proveedor no hizo streaming (onChunk), usamos el texto final.
      if (text) setTestOut((acc) => (acc.trim() ? acc : text));
    } catch {
      toast.error("No se pudo probar. Revisa tu proveedor de IA.");
    } finally {
      setTesting(false);
    }
  }

  const engine = cfg.engineId ? findOption(cfg.engineId) : undefined;

  return (
    <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
        <Layers className="h-3.5 w-3.5" /> Sistema multi-agente (este cerebro)
      </div>

      {/* Usar global vs personalizar */}
      <label className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-cyan-50">
            {cfg.useGlobal ? "Usar configuración global de Aurora" : "Personalizar para este cerebro"}
          </span>
          <span className="text-[10px] text-white/40">
            Por defecto, este cerebro hereda el sistema multi-agente global. Desactiva para darle su propia combinación.
          </span>
        </div>
        <Switch checked={cfg.useGlobal} onCheckedChange={(v) => update({ useGlobal: v })} />
      </label>

      {!isNew ? null : (
        <p className="text-[10px] text-amber-300/70">
          Guarda el cerebro para conservar su configuración multi-agente personalizada.
        </p>
      )}

      {/* Override: modo + auto-selección + motor */}
      {!cfg.useGlobal && (
        <div className="space-y-3">
          {/* Modo de combinación */}
          <div className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-[11px] text-white/55">
              <Bot className="h-3.5 w-3.5 text-cyan-300" /> Modo de combinación
            </span>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {BRAIN_MOA_MODES.map((m) => {
                const active = cfg.mode === m.id;
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    onClick={() => update({ mode: m.id })}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left text-[11px] transition",
                      active
                        ? "border-cyan-400/50 bg-cyan-400/10 text-cyan-50"
                        : "border-white/10 text-white/55 hover:border-cyan-400/30",
                    )}
                  >
                    <Icon className="h-3.5 w-3.5 text-cyan-300" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Auto-selección por contexto */}
          <label className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
            <div className="flex items-start gap-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
              <div className="flex flex-col">
                <span className="text-xs font-medium text-white/85">Auto-selección por contexto</span>
                <span className="text-[10px] text-white/40">
                  Aurora elige IA, skills y memorias adecuadas para cada solicitud en este cerebro.
                </span>
              </div>
            </div>
            <Switch checked={cfg.autoSelect} onCheckedChange={(v) => update({ autoSelect: v })} />
          </label>

          {/* Motor multi-agente (catálogo OSS) */}
          <div className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-[11px] text-white/55">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" /> Motor multi-agente
              {engine && <span className="text-white/40">· {engine.name}</span>}
            </span>
            <OssLibraryBrowser
              category="moa"
              onAdd={(o) => {
                update({ engineId: o.id });
                toast.success(`Motor: ${o.name}`);
              }}
              addedIds={cfg.engineId ? [cfg.engineId] : []}
            />
          </div>

          {/* Plugins & skills (tools) por cerebro — catálogo OSS */}
          <div className="space-y-1.5">
            <span className="flex items-center gap-1.5 text-[11px] text-white/55">
              <Plug className="h-3.5 w-3.5 text-cyan-300" /> Plugins & skills (tools) de este cerebro
            </span>
            <OssLibraryBrowser category="plugin-standard" initial={4} />
          </div>
        </div>
      )}

      {/* Probar el sistema multi-agente de ESTE cerebro (chatSmart({ brainId })) */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1.5 text-[11px] text-white/65">
            <Play className="h-3.5 w-3.5 text-emerald-300" /> Probar este cerebro
          </span>
          <span className="text-[10px] text-white/40">
            Ejecuta una solicitud corta con la configuración multi-agente (y memorias) de este cerebro.
          </span>
          <Button
            size="sm"
            className="ml-auto h-7 gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
            disabled={testing || isNew || !brainId}
            onClick={runTest}
          >
            <Play className={cn("h-3.5 w-3.5", testing && "animate-pulse")} /> {testing ? "Probando…" : "Probar"}
          </Button>
        </div>
        {isNew && (
          <p className="text-[10px] text-amber-300/70">Guarda el cerebro para poder probarlo.</p>
        )}
        {testProgress && (
          <p className="font-mono text-[10px] text-cyan-300/70">↳ {testProgress}</p>
        )}
        {testOut && (
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-emerald-500/20 bg-black/40 p-2 text-[11px] leading-relaxed text-emerald-100/90">
            {testOut}
          </pre>
        )}
      </div>

      {/* Nota: canales y memorias también pueden ser por cerebro */}
      <p className="text-[10px] text-white/40">
        Los <strong className="text-white/55">canales</strong> y las{" "}
        <strong className="text-white/55">memorias</strong> también pueden configurarse por cerebro (heredan lo global por defecto).
      </p>
    </div>
  );
}

/* ====================================================================== */
/* Catálogo OSS por cerebro: Apps, Runtimes, Servidores, Almacenamiento     */
/* ====================================================================== */

/**
 * Secciones por cerebro que exponen el catálogo OSS ampliado y persisten la
 * selección en localStorage con la convención `starseed.brain.<id>.{apps,
 * runtimes,servers,storage}`. Por defecto (sin config guardada) muestra activas
 * las opciones nativas de StarSeed + las `defaultIntegrated`, con origen
 * StarSeed en servidores y almacenamiento.
 *
 * - apps:     `moa` · `agent-framework` · `app-platform` · `automation`
 * - runtimes: `runtime`
 * - servers:  `devops` (+ origen Local/StarSeed/Externo)
 * - storage:  `storage` · `backend` (+ origen Local/StarSeed/Externo)
 *
 * Aditiva y defensiva: SSR-guard, try/catch, no rompe la carga/guardado del
 * cerebro. Compatible hacia atrás (claves nuevas, valores por defecto seguros).
 */
type OssSlot = "apps" | "runtimes" | "servers" | "storage";

function ossSlotKey(slot: OssSlot, brainId: string): string {
  switch (slot) {
    case "apps":
      return brainAppsKey(brainId);
    case "runtimes":
      return brainRuntimesKey(brainId);
    case "servers":
      return brainServersCfgKey(brainId);
    case "storage":
      return brainStorageKey(brainId);
  }
}

/** Categorías OSS que alimentan cada hueco (slot). */
const OSS_SLOT_CATEGORIES: Record<OssSlot, OssCategory[]> = {
  apps: ["moa", "agent-framework", "app-platform", "automation"],
  // "voice" (Adenda 67): los motores de voz también se sirven DESDE una neurona
  // (VoxCPM, Voicebox, Bark…), así que viven junto a los runtimes del cerebro.
  runtimes: ["runtime", "voice"],
  servers: ["devops"],
  storage: ["storage", "backend"],
};

/** Default seguro para un slot (lo que se muestra activo si no hay config). */
function defaultSlotSelection(slot: OssSlot): BrainOssSelection {
  const d = defaultBrainSelections();
  return d[slot];
}

function loadOssSlot(slot: OssSlot, brainId: string): BrainOssSelection {
  const fallback = defaultSlotSelection(slot);
  if (typeof window === "undefined" || !brainId) return fallback;
  try {
    const raw = window.localStorage.getItem(ossSlotKey(slot, brainId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BrainOssSelection>;
    return {
      ids: Array.isArray(parsed.ids) ? parsed.ids.filter((x): x is string => typeof x === "string") : [],
      source: (parsed.source as BrainSourceOrigin) ?? fallback.source,
      endpoint: typeof parsed.endpoint === "string" ? parsed.endpoint : undefined,
    };
  } catch {
    return fallback;
  }
}

function saveOssSlot(slot: OssSlot, brainId: string, sel: BrainOssSelection) {
  if (typeof window === "undefined" || !brainId) return;
  try {
    window.localStorage.setItem(ossSlotKey(slot, brainId), JSON.stringify(sel));
  } catch {
    /* noop */
  }
}

const SOURCE_OPTIONS: { id: BrainSourceOrigin; label: string; icon: typeof Laptop }[] = [
  { id: "local", label: "Local", icon: Laptop },
  { id: "starseed", label: "StarSeed", icon: Sparkles },
  { id: "external", label: "Externo", icon: Globe2 },
];

function BrainOssCatalogSection({ brainId, isNew }: { brainId: string; isNew: boolean }) {
  const [apps, setApps] = useState<BrainOssSelection>(() => defaultSlotSelection("apps"));
  const [runtimes, setRuntimes] = useState<BrainOssSelection>(() => defaultSlotSelection("runtimes"));
  const [servers, setServers] = useState<BrainOssSelection>(() => defaultSlotSelection("servers"));
  const [storage, setStorage] = useState<BrainOssSelection>(() => defaultSlotSelection("storage"));

  useEffect(() => {
    setApps(loadOssSlot("apps", brainId));
    setRuntimes(loadOssSlot("runtimes", brainId));
    setServers(loadOssSlot("servers", brainId));
    setStorage(loadOssSlot("storage", brainId));
  }, [brainId]);

  const setters: Record<OssSlot, (s: BrainOssSelection) => void> = {
    apps: setApps,
    runtimes: setRuntimes,
    servers: setServers,
    storage: setStorage,
  };
  const values: Record<OssSlot, BrainOssSelection> = { apps, runtimes, servers, storage };

  function toggleId(slot: OssSlot, id: string) {
    const cur = values[slot];
    const has = cur.ids.includes(id);
    const next: BrainOssSelection = {
      ...cur,
      ids: has ? cur.ids.filter((x) => x !== id) : [...cur.ids, id],
    };
    setters[slot](next);
    saveOssSlot(slot, brainId, next);
  }

  function setSource(slot: OssSlot, source: BrainSourceOrigin) {
    const next: BrainOssSelection = { ...values[slot], source };
    setters[slot](next);
    saveOssSlot(slot, brainId, next);
  }

  function setEndpoint(slot: OssSlot, endpoint: string) {
    const next: BrainOssSelection = { ...values[slot], endpoint };
    setters[slot](next);
    saveOssSlot(slot, brainId, next);
  }

  /** Restaura un slot a la configuración StarSeed por defecto. */
  function resetSlot(slot: OssSlot) {
    const def = defaultSlotSelection(slot);
    setters[slot](def);
    saveOssSlot(slot, brainId, def);
    toast.success("Restaurado a los valores StarSeed por defecto.");
  }

  // Render de un grupo de categorías como navegadores OSS, persistiendo en el slot.
  const renderBrowsers = (slot: OssSlot) =>
    OSS_SLOT_CATEGORIES[slot].map((cat) => (
      <OssLibraryBrowser
        key={cat}
        category={cat}
        initial={4}
        addedIds={values[slot].ids}
        onAdd={(o) => {
          toggleId(slot, o.id);
        }}
      />
    ));

  // Selector de origen Local/StarSeed/Externo (sólo servers + storage).
  const renderSource = (slot: OssSlot) => {
    const cur = values[slot];
    return (
      <div className="space-y-1.5 rounded-lg border border-white/10 bg-black/20 p-2">
        <span className="flex items-center gap-1.5 text-[11px] text-white/55">
          <Server className="h-3.5 w-3.5 text-cyan-300" /> Origen
          <span className="ml-auto text-[10px] text-white/35">
            {SOURCE_OPTIONS.find((s) => s.id === (cur.source ?? "starseed"))?.label}
          </span>
        </span>
        <div className="flex flex-wrap gap-1.5">
          {SOURCE_OPTIONS.map((s) => {
            const active = (cur.source ?? "starseed") === s.id;
            const Icon = s.icon;
            return (
              <button
                key={s.id}
                onClick={() => setSource(slot, s.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition",
                  active
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                    : "border-white/10 text-white/50 hover:text-white/80",
                )}
              >
                <Icon className="h-3.5 w-3.5" /> {s.label}
              </button>
            );
          })}
        </div>
        {cur.source === "local" && (
          <p className="text-[10px] text-white/35">
            Local: este equipo aloja el recurso (se contacta directo desde el navegador).
          </p>
        )}
        {cur.source === "starseed" && (
          <p className="text-[10px] text-emerald-200/60">
            StarSeed (por defecto): gestionado por la red. Tus datos, tu soberanía.
          </p>
        )}
        {cur.source === "external" && (
          <Input
            value={cur.endpoint ?? ""}
            onChange={(e) => setEndpoint(slot, e.target.value)}
            placeholder="Endpoint / config externa (p.ej. https://mi-servidor:puerto)"
            aria-label="Endpoint / config externa"
            className="h-8 border-white/15 bg-black/30 text-white placeholder:text-white/30"
          />
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
        <Rocket className="h-3.5 w-3.5" /> Catálogo OSS (este cerebro)
        <Badge variant="outline" className="border-emerald-400/30 text-[9px] normal-case text-emerald-200">
          StarSeed por defecto
        </Badge>
      </div>
      <p className="text-[10px] text-white/40">
        Elige apps, runtimes, servidores y almacenamiento del catálogo de código abierto. Sin configuración guardada se
        muestran activas las opciones nativas de StarSeed e integradas por defecto. Se guarda por cerebro.
      </p>
      {isNew && (
        <p className="text-[10px] text-amber-300/70">
          Guarda el cerebro para conservar estas selecciones de catálogo.
        </p>
      )}

      {/* AGENTS / Apps */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-white/65">
          <Bot className="h-3.5 w-3.5 text-cyan-300" /> AGENTS / Apps
          <Badge variant="outline" className="ml-auto border-white/15 text-[9px] text-white/45">
            {apps.ids.length} activas
          </Badge>
          <button onClick={() => resetSlot("apps")} className="text-[10px] text-cyan-300/70 hover:text-cyan-200">
            por defecto
          </button>
        </div>
        {renderBrowsers("apps")}
      </div>

      {/* Runtimes */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-white/65">
          <Cpu className="h-3.5 w-3.5 text-cyan-300" /> Runtimes
          <Badge variant="outline" className="ml-auto border-white/15 text-[9px] text-white/45">
            {runtimes.ids.length} activos
          </Badge>
          <button onClick={() => resetSlot("runtimes")} className="text-[10px] text-cyan-300/70 hover:text-cyan-200">
            por defecto
          </button>
        </div>
        {renderBrowsers("runtimes")}
      </div>

      {/* Servidores / Despliegue */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-white/65">
          <HardDrive className="h-3.5 w-3.5 text-cyan-300" /> Servidores / Despliegue
          <Badge variant="outline" className="ml-auto border-white/15 text-[9px] text-white/45">
            {servers.ids.length} activos
          </Badge>
          <button onClick={() => resetSlot("servers")} className="text-[10px] text-cyan-300/70 hover:text-cyan-200">
            por defecto
          </button>
        </div>
        {renderSource("servers")}
        {renderBrowsers("servers")}
      </div>

      {/* Almacenamiento */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] text-white/65">
          <Database className="h-3.5 w-3.5 text-cyan-300" /> Almacenamiento
          <Badge variant="outline" className="ml-auto border-white/15 text-[9px] text-white/45">
            {storage.ids.length} activos
          </Badge>
          <button onClick={() => resetSlot("storage")} className="text-[10px] text-cyan-300/70 hover:text-cyan-200">
            por defecto
          </button>
        </div>
        {renderSource("storage")}
        {renderBrowsers("storage")}
      </div>

      {/* Memorias: se gestionan en su propia sección (vector-memory) */}
      <p className="text-[10px] text-white/40">
        Las <strong className="text-white/55">memorias / vectores</strong> se configuran en la sección «Memorias» de
        abajo (heredan lo global por defecto).
      </p>
    </div>
  );
}

/* ====================================================================== */
/* Integraciones funcionales por cerebro (override de la config global)     */
/* ====================================================================== */

/**
 * Sección colapsable que monta el panel de integraciones OSS para ESTE cerebro.
 * Por defecto está plegada y hereda la configuración global (el registro hace
 * fallback global→cerebro). Al desplegar, el usuario puede dar a este cerebro
 * sus propios endpoints/claves para cada herramienta. Mismo estilo de tarjeta
 * que las demás secciones por-cerebro (BrainMoaSection / BrainOssCatalogSection).
 */
function BrainIntegrationsSection({ brainId, isNew }: { brainId: string; isNew: boolean }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 text-left text-[11px] uppercase tracking-widest text-cyan-300/60"
      >
        <Plug className="h-3.5 w-3.5" /> Integraciones del cerebro
        <Badge variant="outline" className="border-emerald-400/30 text-[9px] normal-case text-emerald-200">
          hereda global
        </Badge>
        <span className="ml-auto text-cyan-300/50">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
      </button>

      {!open ? (
        <p className="text-[10px] text-white/40">
          Conecta este cerebro a herramientas OSS (rastreo, apps IA, runtimes, automatización). Despliega para
          personalizar; si no, usa la configuración global por defecto.
        </p>
      ) : (
        <div className="space-y-3">
          {isNew && (
            <p className="text-[10px] text-amber-300/70">
              Guarda el cerebro para conservar sus integraciones específicas.
            </p>
          )}
          <IntegrationsPanel brainId={brainId} />
        </div>
      )}
    </div>
  );
}

/* ====================================================================== */
/* Externos por cerebro (vínculos de acceso con token) — Ola 281 · E5      */
/* ====================================================================== */

/**
 * Sección plegable «Externos» dentro de la ficha de edición de un cerebro:
 * monta `<PanelExternos compacto>` con el id real del cerebro para que el
 * usuario cree/revise sus vínculos de acceso externo (APIs) de ese ámbito.
 * Mismo estilo de tarjeta plegable que BrainIntegrationsSection.
 */
function BrainExternosSection({ brain }: { brain: Brain }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center gap-2 text-left text-[11px] uppercase tracking-widest text-cyan-300/60"
      >
        <Link2 className="h-3.5 w-3.5" /> Externos (vínculos de acceso)
        <span className="ml-auto text-cyan-300/50">
          {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </span>
      </button>

      {!open ? (
        <p className="text-[10px] text-white/40">
          Conecta Hermes, scripts, Telegram u otras apps a este cerebro mediante un token de acceso
          con permisos y caducidad. Sin token, nada entra.
        </p>
      ) : (
        <PanelExternos compacto ambito={{ tipo: "cerebro", id: brain.id, nombre: brain.name }} />
      )}
    </div>
  );
}

/* ====================================================================== */
/* Canales por cerebro (override de los canales globales de Aurora)        */
/* ====================================================================== */

/**
 * Forma mínima de un canal global de Aurora, leída de
 * `starseed.aurora.channels.v1` (la misma que define `AuroraChannelsPanel`).
 * Se lee de forma defensiva: sólo consumimos los campos que necesitamos.
 */
interface GlobalChannelLite {
  id: string;
  kind?: string;
  label?: string;
  enabled?: boolean;
  permission?: string;
  target?: string;
}

/**
 * Override de canales específico de UN cerebro. Por defecto usa los canales
 * GLOBALES de Aurora, de modo que los cerebros existentes no se ven afectados.
 * Si el usuario personaliza, se guarda en `starseed.brain.<id>.channels`.
 */
interface BrainChannelsOverride {
  useGlobal: boolean;
  channelIds: string[];
}

const DEFAULT_BRAIN_CHANNELS: BrainChannelsOverride = {
  useGlobal: true,
  channelIds: [],
};

function brainChannelsKey(brainId: string) {
  return `starseed.brain.${brainId}.channels`;
}

function loadGlobalChannels(): GlobalChannelLite[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("starseed.aurora.channels.v1");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((c): c is GlobalChannelLite => !!c && typeof c.id === "string");
  } catch {
    return [];
  }
}

function loadBrainChannels(brainId: string): BrainChannelsOverride {
  if (typeof window === "undefined" || !brainId) return DEFAULT_BRAIN_CHANNELS;
  try {
    const raw = window.localStorage.getItem(brainChannelsKey(brainId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrainChannelsOverride>;
      return {
        useGlobal: typeof parsed.useGlobal === "boolean" ? parsed.useGlobal : true,
        channelIds: Array.isArray(parsed.channelIds)
          ? parsed.channelIds.filter((x): x is string => typeof x === "string")
          : [],
      };
    }
  } catch {
    /* noop */
  }
  return DEFAULT_BRAIN_CHANNELS;
}

function saveBrainChannels(brainId: string, cfg: BrainChannelsOverride) {
  if (typeof window === "undefined" || !brainId) return;
  try {
    window.localStorage.setItem(brainChannelsKey(brainId), JSON.stringify(cfg));
  } catch {
    /* noop */
  }
}

function BrainChannelsSection({ brainId, isNew }: { brainId: string; isNew: boolean }) {
  const [cfg, setCfg] = useState<BrainChannelsOverride>(DEFAULT_BRAIN_CHANNELS);
  const [channels, setChannels] = useState<GlobalChannelLite[]>([]);

  useEffect(() => {
    setCfg(loadBrainChannels(brainId));
    setChannels(loadGlobalChannels());
  }, [brainId]);

  function update(patch: Partial<BrainChannelsOverride>) {
    const next = { ...cfg, ...patch };
    setCfg(next);
    saveBrainChannels(brainId, next);
  }

  function toggleChannel(id: string, on: boolean) {
    const set = new Set(cfg.channelIds);
    if (on) set.add(id);
    else set.delete(id);
    update({ channelIds: Array.from(set) });
  }

  return (
    <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
        <Network className="h-3.5 w-3.5" /> Canales (este cerebro)
      </div>

      {/* Usar global vs personalizar */}
      <label className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
        <div className="flex flex-col">
          <span className="text-xs font-medium text-cyan-50">
            {cfg.useGlobal ? "Usar canales globales de Aurora" : "Personalizar para este cerebro"}
          </span>
          <span className="text-[10px] text-white/40">
            Por defecto, este cerebro hereda los canales globales de Aurora. Desactiva para elegir cuáles usa.
          </span>
        </div>
        <Switch checked={cfg.useGlobal} onCheckedChange={(v) => update({ useGlobal: v })} />
      </label>

      {!isNew ? null : (
        <p className="text-[10px] text-amber-300/70">
          Guarda el cerebro para conservar su configuración de canales personalizada.
        </p>
      )}

      {/* Override: lista de canales globales como checkboxes */}
      {!cfg.useGlobal && (
        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-[11px] text-white/55">
            <Network className="h-3.5 w-3.5 text-cyan-300" /> Canales para este cerebro
          </span>
          {channels.length === 0 ? (
            <p className="text-[10px] text-white/40">
              No hay canales globales. Configúralos en{" "}
              <strong className="text-white/55">Ajustes → IA → Canales de Aurora</strong>.
            </p>
          ) : (
            <div className="space-y-1">
              {channels.map((c) => {
                const checked = cfg.channelIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5"
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(v) => toggleChannel(c.id, v === true)}
                    />
                    <div className="flex min-w-0 flex-col">
                      <span className="truncate text-[11px] text-white/85">
                        {c.label || c.id}
                      </span>
                      {(c.kind || c.permission) && (
                        <span className="truncate text-[10px] text-white/35">
                          {[c.kind, c.permission].filter(Boolean).join(" · ")}
                          {c.enabled === false ? " · (desactivado)" : ""}
                        </span>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ====================================================================== */
/* Memorias por cerebro (vincula memory roots conectados a este cerebro)   */
/* ====================================================================== */

/**
 * Forma mínima de un memory root conectado, leída de
 * `starseed.memory.roots.v1` (la misma que define `memory-sync/connect.ts`).
 * Se lee de forma defensiva: sólo consumimos los campos que necesitamos.
 */
interface MemoryRootLite {
  id: string;
  name?: string;
  branches?: unknown[];
}

function brainMemoryRootsKey(brainId: string) {
  return `starseed.brain.${brainId}.memoryRoots`;
}

function loadMemoryRoots(): MemoryRootLite[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("starseed.memory.roots.v1");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r): r is MemoryRootLite => !!r && typeof r.id === "string");
  } catch {
    return [];
  }
}

function loadBrainMemoryRoots(brainId: string): string[] {
  if (typeof window === "undefined" || !brainId) return [];
  try {
    const raw = window.localStorage.getItem(brainMemoryRootsKey(brainId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    /* noop */
  }
  return [];
}

function saveBrainMemoryRoots(brainId: string, ids: string[]) {
  if (typeof window === "undefined" || !brainId) return;
  try {
    window.localStorage.setItem(brainMemoryRootsKey(brainId), JSON.stringify(ids));
  } catch {
    /* noop */
  }
}

function BrainMemoriesSection({ brainId, isNew }: { brainId: string; isNew: boolean }) {
  const [roots, setRoots] = useState<MemoryRootLite[]>([]);
  const [linked, setLinked] = useState<string[]>([]);

  useEffect(() => {
    setRoots(loadMemoryRoots());
    setLinked(loadBrainMemoryRoots(brainId));
  }, [brainId]);

  function toggleRoot(id: string, on: boolean) {
    const set = new Set(linked);
    if (on) set.add(id);
    else set.delete(id);
    const next = Array.from(set);
    setLinked(next);
    saveBrainMemoryRoots(brainId, next);
  }

  return (
    <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
        <BookOpen className="h-3.5 w-3.5" /> Memorias (este cerebro)
      </div>

      {!isNew ? null : (
        <p className="text-[10px] text-amber-300/70">
          Guarda el cerebro para conservar las memorias vinculadas.
        </p>
      )}

      {roots.length === 0 ? (
        <p className="text-[10px] text-white/40">
          No hay memorias conectadas. Conéctalas en{" "}
          <strong className="text-white/55">Exocórtex → Memorias → Conectar folder de memorias</strong>.
        </p>
      ) : (
        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-[11px] text-white/55">
            <BookOpen className="h-3.5 w-3.5 text-cyan-300" /> Vincular memorias a este cerebro
          </span>
          <div className="space-y-1">
            {roots.map((r) => {
              const checked = linked.includes(r.id);
              const branchCount = Array.isArray(r.branches) ? r.branches.length : 0;
              return (
                <label
                  key={r.id}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-1.5"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => toggleRoot(r.id, v === true)}
                  />
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-[11px] text-white/85">{r.name || r.id}</span>
                    <span className="truncate text-[10px] text-white/35">
                      {branchCount} {branchCount === 1 ? "rama" : "ramas"}
                    </span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ====================================================================== */
/* Bibliotecas por cerebro (acceso + sync + administrar sincronizaciones)  */
/* ====================================================================== */

/**
 * Estado de SINCRONIZACIÓN por cerebro para las bibliotecas. Es estado de UI
 * PROPIO del panel de Cerebros (auto-sync y marca de tiempo del último sync);
 * NO forma parte del contrato compartido `brain-links.ts` (ahí sólo vive el
 * `sync: boolean` que decide SI se sincroniza). Se persiste con la convención
 * `starseed.brain.<id>.library` como el resto de secciones por cerebro.
 */
interface BrainLibrarySyncState {
  /** Sincronización automática (además del interruptor `sync` del contrato). */
  autoSync: boolean;
  /** Epoch ms del último "sincronizar ahora" (0 = nunca). */
  lastSyncAt: number;
  /** Estado del último intento: reposo/ok/sincronizando. */
  status: "idle" | "syncing" | "ok";
}

const DEFAULT_BRAIN_LIBRARY_SYNC: BrainLibrarySyncState = {
  autoSync: false,
  lastSyncAt: 0,
  status: "idle",
};

function brainLibrarySyncKey(brainId: string) {
  return `starseed.brain.${brainId}.library`;
}

function loadBrainLibrarySync(brainId: string): BrainLibrarySyncState {
  if (typeof window === "undefined" || !brainId) return DEFAULT_BRAIN_LIBRARY_SYNC;
  try {
    const raw = window.localStorage.getItem(brainLibrarySyncKey(brainId));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrainLibrarySyncState>;
      return {
        autoSync: typeof parsed.autoSync === "boolean" ? parsed.autoSync : false,
        lastSyncAt: typeof parsed.lastSyncAt === "number" ? parsed.lastSyncAt : 0,
        // El estado nunca se persiste como "syncing" de forma útil: al recargar
        // lo tratamos como reposo/ok según haya sync previo.
        status: parsed.lastSyncAt ? "ok" : "idle",
      };
    }
  } catch {
    /* noop */
  }
  return DEFAULT_BRAIN_LIBRARY_SYNC;
}

function saveBrainLibrarySync(brainId: string, state: BrainLibrarySyncState) {
  if (typeof window === "undefined" || !brainId) return;
  try {
    window.localStorage.setItem(brainLibrarySyncKey(brainId), JSON.stringify(state));
  } catch {
    /* noop */
  }
}

const LIB_ACCESS_LEVELS: LibraryBrainAccess[] = ["none", "read", "write"];

/** Formatea una marca de tiempo relativa breve en español (defensivo). */
function formatWhen(ms: number): string {
  if (!ms) return "nunca";
  try {
    const diff = Date.now() - ms;
    if (diff < 60_000) return "hace instantes";
    if (diff < 3_600_000) return `hace ${Math.floor(diff / 60_000)} min`;
    if (diff < 86_400_000) return `hace ${Math.floor(diff / 3_600_000)} h`;
    return new Date(ms).toLocaleDateString();
  } catch {
    return "—";
  }
}

/**
 * BrainLibrariesSection — configura, PARA ESTE CEREBRO, su relación con las
 * bibliotecas de la Librería unificada:
 *   • Acceso: none / read / write (persistido en el contrato `brain-links.ts`).
 *   • Sincronización: si el cerebro sincroniza el contenido (contrato `sync`).
 *   • Administrar sincronizaciones: estado + «sincronizar ahora» + auto-sync
 *     (estado de UI local por cerebro).
 *
 * Aditiva y defensiva: guardas typeof window, try/catch y sin dependencias
 * duras de red. Reacciona en vivo a cambios del vínculo (otro panel / pestaña).
 */
function BrainLibrariesSection({
  brainId,
  isNew,
}: {
  brainId: string;
  isNew: boolean;
}) {
  const [access, setAccess] = useState<LibraryBrainAccess>("none");
  const [sync, setSync] = useState(false);
  const [syncState, setSyncState] = useState<BrainLibrarySyncState>(DEFAULT_BRAIN_LIBRARY_SYNC);
  const [storageCfg, setStorageCfg] = useState<LibraryStorageConfig | null>(null);

  // Carga inicial + resync cuando cambia el cerebro.
  useEffect(() => {
    const link = getLibraryBrainLink(brainId);
    setAccess(link?.access ?? "none");
    setSync(link?.sync ?? false);
    setSyncState(loadBrainLibrarySync(brainId));
    setStorageCfg(loadLibraryStorageConfig());
  }, [brainId]);

  // TIEMPO REAL: si el vínculo cambia en otra superficie/pestaña, refléjalo.
  useEffect(() => {
    const unsub = subscribeLibraryLinks(() => {
      const link = getLibraryBrainLink(brainId);
      setAccess(link?.access ?? "none");
      setSync(link?.sync ?? false);
      setStorageCfg(loadLibraryStorageConfig());
    });
    return unsub;
  }, [brainId]);

  const linked = access !== "none";

  function changeAccess(next: LibraryBrainAccess) {
    setAccess(next);
    // El contrato: access "none" desvincula por completo (y limpia sync).
    if (next === "none") {
      setSync(false);
      setLibraryBrainLink(brainId, { access: "none" });
      toast.message("Este cerebro ya no accede a las bibliotecas.");
      return;
    }
    setLibraryBrainLink(brainId, { access: next, sync });
    toast.success(`Acceso a bibliotecas: ${LIBRARY_BRAIN_ACCESS_META[next].label.toLowerCase()}.`);
  }

  function changeSync(on: boolean) {
    setSync(on);
    // Sólo tiene sentido con acceso; si no hay, activarlo implica lectura mínima.
    const effectiveAccess: LibraryBrainAccess = access === "none" ? "read" : access;
    if (access === "none" && on) setAccess("read");
    setLibraryBrainLink(brainId, { access: effectiveAccess, sync: on });
  }

  function updateSyncState(patch: Partial<BrainLibrarySyncState>) {
    setSyncState((s) => {
      const next = { ...s, ...patch };
      saveBrainLibrarySync(brainId, next);
      return next;
    });
  }

  function syncNow() {
    if (!brainId) {
      toast.error("Guarda el cerebro antes de sincronizar sus bibliotecas.");
      return;
    }
    if (!linked) {
      toast.error("Da acceso a las bibliotecas antes de sincronizar.");
      return;
    }
    // Sincronización local (vista previa): registra el estado y la marca de
    // tiempo. La sincronización real de fondo se conecta más adelante, igual
    // que en otras secciones por cerebro (canales/auto-update).
    updateSyncState({ status: "syncing" });
    try {
      // Aseguramos que el contrato refleje que este cerebro sincroniza.
      if (!sync) {
        setSync(true);
        setLibraryBrainLink(brainId, { access: (access as string) === "none" ? "read" : access, sync: true });
      }
      window.setTimeout(() => {
        updateSyncState({ status: "ok", lastSyncAt: Date.now() });
        toast.success("Bibliotecas sincronizadas con este cerebro.");
      }, 350);
    } catch {
      updateSyncState({ status: "idle" });
      toast.error("No se pudo sincronizar.");
    }
  }

  const storageMethod = storageCfg?.storage ?? "starseed";
  const storageMeta = LIBRARY_STORAGE_META[storageMethod];

  return (
    <div className="space-y-3 rounded-lg border border-cyan-500/20 bg-cyan-950/10 p-3">
      <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
        <Library className="h-3.5 w-3.5" /> Bibliotecas (este cerebro)
        <Badge
          variant="outline"
          className={cn(
            "text-[9px] normal-case",
            linked ? "border-emerald-400/30 text-emerald-200" : "border-white/15 text-white/45",
          )}
        >
          {linked ? LIBRARY_BRAIN_ACCESS_META[access].label : "sin acceso"}
        </Badge>
      </div>
      <p className="text-[10px] text-white/40">
        Configura el acceso de este cerebro a la Librería (bibliotecas, baúles y colecciones), si sincroniza su contenido
        y administra sus sincronizaciones. Se guarda en el vínculo compartido Librería↔Cerebros.
      </p>

      {isNew && (
        <p className="text-[10px] text-amber-300/70">
          Guarda el cerebro para conservar su acceso y sincronización de bibliotecas.
        </p>
      )}

      {/* Acceso a bibliotecas (none / read / write) */}
      <div className="space-y-1.5">
        <span className="flex items-center gap-1.5 text-[11px] text-white/55">
          <ShieldCheck className="h-3.5 w-3.5 text-cyan-300" /> Acceso a las bibliotecas
        </span>
        <div className="flex flex-wrap gap-1.5">
          {LIB_ACCESS_LEVELS.map((lvl) => {
            const on = access === lvl;
            return (
              <button
                key={lvl}
                onClick={() => changeAccess(lvl)}
                title={LIBRARY_BRAIN_ACCESS_META[lvl].hint}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition",
                  on
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                    : "border-white/10 text-white/50 hover:text-white/80",
                )}
              >
                {on && <Check className="h-3 w-3" />} {LIBRARY_BRAIN_ACCESS_META[lvl].label}
              </button>
            );
          })}
        </div>
        <p className="text-[10px] text-white/35">{LIBRARY_BRAIN_ACCESS_META[access].hint}</p>
      </div>

      {/* Sincroniza (contrato) */}
      <label className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2">
        <div className="flex items-start gap-2">
          <FolderSync className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" />
          <div className="flex flex-col">
            <span className="text-xs font-medium text-cyan-50">Sincronizar bibliotecas con este cerebro</span>
            <span className="text-[10px] text-white/40">
              Mantiene el contenido de las bibliotecas disponible para este cerebro. Requiere acceso.
            </span>
          </div>
        </div>
        <Switch checked={sync} onCheckedChange={changeSync} disabled={!linked} />
      </label>

      {/* Administrar sincronizaciones */}
      <div className="space-y-2 rounded-lg border border-white/10 bg-black/20 p-2.5">
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/65">
          <RefreshCw className={cn("h-3.5 w-3.5 text-cyan-300", syncState.status === "syncing" && "animate-spin")} />
          Administrar sincronizaciones
          <Badge
            variant="outline"
            className={cn(
              "ml-auto text-[9px]",
              syncState.status === "syncing"
                ? "border-cyan-400/40 text-cyan-300"
                : syncState.status === "ok"
                  ? "border-emerald-400/40 text-emerald-300"
                  : "border-white/15 text-white/45",
            )}
          >
            {syncState.status === "syncing" ? "sincronizando…" : syncState.status === "ok" ? "al día" : "en reposo"}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[10px] text-white/40">
          <span>Último sync: {formatWhen(syncState.lastSyncAt)}</span>
          <span className="text-white/25">·</span>
          <span className="inline-flex items-center gap-1">
            <Database className="h-3 w-3" /> {storageMeta?.emoji} {storageMeta?.label ?? "StarSeed (soberano)"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            className="h-7 gap-1.5 bg-cyan-600 text-white hover:bg-cyan-500"
            disabled={!linked || isNew || syncState.status === "syncing"}
            onClick={syncNow}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", syncState.status === "syncing" && "animate-spin")} /> Sincronizar
            ahora
          </Button>
          <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-2.5 py-1.5">
            <Switch
              checked={syncState.autoSync}
              onCheckedChange={(v) => updateSyncState({ autoSync: v })}
              disabled={!linked}
            />
            <span className="text-[11px] text-white/70">Auto-sincronizar</span>
          </label>
          <Link
            href="/library"
            className="ml-auto inline-flex items-center gap-1.5 rounded-md border border-white/15 px-2.5 py-1.5 text-[11px] text-white/70 hover:bg-white/5"
          >
            <Library className="h-3.5 w-3.5" /> Abrir Librería
          </Link>
        </div>

        {!linked && (
          <p className="text-[10px] text-white/35">
            Da acceso (lectura o escritura) para habilitar la sincronización de este cerebro con las bibliotecas.
          </p>
        )}
        {isNew && linked && (
          <p className="text-[10px] text-amber-300/70">Guarda el cerebro para poder sincronizar.</p>
        )}
      </div>
    </div>
  );
}

/* ====================================================================== */
/* Adaptador de generación (Higgsfield / cualquier API de gen)             */
/* ====================================================================== */

/**
 * Editor colapsable del adaptador de generación de un servidor. Permite elegir
 * un preset (GEN_PRESETS) y editar a mano la plantilla de la petición, el
 * resultPath y, opcionalmente, la configuración de sondeo (poll) como JSON.
 * Lo guardado se persiste en `server.adapter` vía `patchServer`.
 */
function GenAdapterEditor(props: {
  server: BrainServer;
  patchServer: (serverId: string, patch: Partial<BrainServer>) => void;
}) {
  const { server, patchServer } = props;
  const adapter = (server.adapter as GenAdapter | undefined) || undefined;
  const [open, setOpen] = useState(false);
  // Texto del poll editado a mano (JSON). Se inicializa desde el adaptador.
  const [pollText, setPollText] = useState<string>(
    adapter?.poll ? JSON.stringify(adapter.poll, null, 2) : "",
  );
  const [pollErr, setPollErr] = useState<string | null>(null);

  function setAdapter(next: GenAdapter | undefined) {
    patchServer(server.id, { adapter: next });
  }

  function onPreset(presetId: string) {
    if (!presetId) return; // placeholder: no-op
    if (presetId === "__none__") {
      setAdapter(undefined);
      setPollText("");
      setPollErr(null);
      return;
    }
    const next = applyPreset(presetId);
    setAdapter(next);
    setPollText(next.poll ? JSON.stringify(next.poll, null, 2) : "");
    setPollErr(null);
  }

  function patchAdapter(patch: Partial<GenAdapter>) {
    const base: GenAdapter = adapter || { template: '{\n  "prompt": "{{task}}"\n}', resultPath: "url" };
    setAdapter({ ...base, ...patch });
  }

  function commitPoll(text: string) {
    setPollText(text);
    const trimmed = text.trim();
    if (!trimmed) {
      setPollErr(null);
      // quitar poll del adaptador
      if (adapter) {
        const { poll: _omit, ...rest } = adapter;
        void _omit;
        setAdapter({ ...rest });
      }
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      setPollErr(null);
      patchAdapter({ poll: parsed });
    } catch {
      setPollErr("JSON de sondeo no válido.");
    }
  }

  return (
    <div className="mt-2 rounded-md border border-fuchsia-400/20 bg-fuchsia-950/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-1.5 px-2 py-1.5 text-left text-[11px] text-fuchsia-100"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <Sparkles className="h-3.5 w-3.5 text-fuchsia-300" />
        <span className="font-medium">Adaptador de generación</span>
        {adapter ? (
          <Badge variant="outline" className="border-fuchsia-400/40 text-[9px] text-fuchsia-200">
            activo{adapter.poll ? " · async" : ""}
          </Badge>
        ) : (
          <Badge variant="outline" className="border-white/15 text-[9px] text-white/40">
            sin configurar
          </Badge>
        )}
      </button>

      {open && (
        <div className="space-y-2 px-2 pb-2">
          <p className="text-[10px] text-white/40">
            Convierte una tarea en una petición a una API de generación (imagen/vídeo). El proxy sustituye{" "}
            <code className="text-fuchsia-200">{"{{task}}"}</code> /{" "}
            <code className="text-fuchsia-200">{"{{prompt}}"}</code> en la plantilla, hace POST a tu endpoint con tu
            clave de la bóveda, y extrae el resultado por el path indicado.
          </p>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-white/50">Preset</span>
            <select
              value=""
              onChange={(e) => onPreset(e.target.value)}
              className="h-8 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white"
            >
              <option value="">{adapter ? "— aplicar otro preset —" : "— elige un preset —"}</option>
              {GEN_PRESETS.map((p) => (
                <option key={p.id} value={p.id} title={p.blurb}>
                  {p.label}
                </option>
              ))}
              {adapter && <option value="__none__">— quitar adaptador —</option>}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-white/50">
              Cuerpo de la petición (JSON, usa {"{{task}}"})
            </span>
            <Textarea
              value={adapter?.template ?? ""}
              onChange={(e) => patchAdapter({ template: e.target.value })}
              placeholder={'{\n  "prompt": "{{task}}"\n}'}
              className="min-h-[72px] border-white/15 bg-black/30 font-mono text-[11px] text-white placeholder:text-white/30"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-white/50">resultPath (path al output, p.ej. result.url, data.0.url)</span>
            <Input
              value={adapter?.resultPath ?? ""}
              onChange={(e) => patchAdapter({ resultPath: e.target.value })}
              placeholder="result.url"
              className="h-8 border-white/15 bg-black/30 font-mono text-[11px] text-white placeholder:text-white/30"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-white/50">
              Sondeo asíncrono (poll, JSON · opcional · vacío = síncrono)
            </span>
            <Textarea
              value={pollText}
              onChange={(e) => commitPoll(e.target.value)}
              placeholder={
                '{\n  "statusUrl": "https://…/{{id}}",\n  "idPath": "id",\n  "donePath": "status",\n  "doneValue": "completed",\n  "resultPath": "result.url",\n  "intervalMs": 3000,\n  "maxTries": 40\n}'
              }
              className="min-h-[72px] border-white/15 bg-black/30 font-mono text-[11px] text-white placeholder:text-white/30"
            />
            {pollErr && <span className="text-[10px] text-red-300">{pollErr}</span>}
          </label>

          <p className="text-[10px] text-white/35">
            Para Higgsfield Image-to-Video añade <code className="text-fuchsia-200">{'"image_url"'}</code> al cuerpo; para
            Soul Mode usa <code className="text-fuchsia-200">{'"reference_image_urls"'}</code>. Pega tu endpoint exacto en
            el campo «Base URL/API» del servidor.
          </p>
        </div>
      )}
    </div>
  );
}

/* ====================================================================== */
/* Render del resultado de ejecución (link/preview si es URL)              */
/* ====================================================================== */

/** Extrae la primera URL http(s) de un texto, si la hay. */
function firstUrl(text: string): string | null {
  const m = String(text || "").match(/https?:\/\/[^\s"'<>)\]]+/);
  return m ? m[0] : null;
}

/** ¿La URL apunta a una imagen por extensión? */
function isImageUrl(url: string): boolean {
  return /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|#|$)/i.test(url);
}

/** ¿La URL apunta a un vídeo por extensión? */
function isVideoUrl(url: string): boolean {
  return /\.(mp4|webm|mov|m4v|ogg)(\?|#|$)/i.test(url);
}

/**
 * Muestra el resultado de `run`. Si contiene una URL, ofrece un enlace y, si es
 * imagen/vídeo, una previsualización. Siempre incluye el texto crudo.
 */
function RunResultView({ text }: { text: string }) {
  const url = firstUrl(text);
  return (
    <div className="mt-2 space-y-2">
      {url && (
        <div className="space-y-1.5">
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-full items-center gap-1.5 truncate rounded-md border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-100 hover:bg-cyan-500/20"
          >
            {isImageUrl(url) ? <ImageIcon className="h-3.5 w-3.5 shrink-0" /> : <Link2 className="h-3.5 w-3.5 shrink-0" />}
            <span className="truncate">{url}</span>
          </a>
          {isImageUrl(url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="resultado de generación" className="max-h-48 rounded-md border border-white/10" />
          )}
          {isVideoUrl(url) && (
            <video src={url} controls className="max-h-48 rounded-md border border-white/10" />
          )}
        </div>
      )}
      <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-md border border-white/10 bg-black/40 p-2 text-[11px] leading-relaxed text-white/70">
        {text}
      </pre>
    </div>
  );
}

function ServerStatusChip({ status }: { status?: string | null }) {
  const map: Record<string, { label: string; cls: string }> = {
    ok: { label: "OK", cls: "border-emerald-400/40 text-emerald-300" },
    error: { label: "Error", cls: "border-red-400/40 text-red-300" },
    probando: { label: "Probando…", cls: "border-cyan-400/40 text-cyan-300" },
    pendiente: { label: "Pendiente", cls: "border-amber-400/40 text-amber-300" },
  };
  const s = map[status ?? "pendiente"] ?? map.pendiente;
  return (
    <Badge variant="outline" className={cn("text-[9px]", s.cls)}>
      {s.label}
    </Badge>
  );
}

/* ====================================================================== */
/* Servidores enlazados desde el registro (muchos-a-muchos)                */
/* ====================================================================== */

/**
 * Sección additiva por cerebro: lista los servidores del REGISTRO
 * (`brain_servers`) enlazados a este cerebro vía `brain_server_links` y permite
 * adjuntar más (N:N) con rol y prioridad, además de los servidores inline. No
 * interfiere con los servidores inline ni con run/sync/ping existentes.
 */
function LinkedRegistryServers({ brainId, brainName }: { brainId: string; brainName?: string }) {
  const [linked, setLinked] = useState<LinkedServer[]>([]);
  const [all, setAll] = useState<RegistryServer[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pickServer, setPickServer] = useState("");
  const [pickRole, setPickRole] = useState<string>("primary");
  const [pickPriority, setPickPriority] = useState<number>(0);

  const load = useCallback(async () => {
    setLoading(true);
    const [ls, servers] = await Promise.all([serversForBrain(brainId), listServers()]);
    setLinked(ls);
    setAll(servers);
    setLoading(false);
  }, [brainId]);

  useEffect(() => {
    void load();
  }, [load]);

  // TIEMPO REAL: refresca los enlaces servidor↔cerebro cuando se crean o
  // eliminan vínculos en `brain_server_links` (incl. desde otros clientes).
  useRealtime("brain_server_links", {}, () => {
    void load();
  });

  const available = useMemo(() => {
    const used = new Set(linked.map((l) => l.id));
    return all.filter((s) => !used.has(s.id));
  }, [all, linked]);

  async function attach() {
    if (!pickServer) {
      toast.error("Elige un servidor del registro.");
      return;
    }
    const ok = await linkServer(brainId, pickServer, { role: pickRole, priority: pickPriority });
    if (ok) {
      toast.success("Servidor enlazado a este cerebro.");
      setPickServer("");
      setPickRole("primary");
      setPickPriority(0);
      await load();
    } else {
      toast.error("No se pudo enlazar.");
    }
  }

  async function detach(serverId: string) {
    const ok = await unlinkServer(brainId, serverId);
    if (ok) {
      toast.message("Enlace eliminado.");
      await load();
    } else {
      toast.error("No se pudo desenlazar.");
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-indigo-500/20 bg-indigo-950/15 p-2">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 text-left text-[11px] font-medium text-indigo-100"
      >
        <Network className="h-3.5 w-3.5 text-indigo-300" />
        Servidores enlazados (registro)
        <Badge variant="outline" className="border-indigo-400/40 text-[9px] text-indigo-200">
          {linked.length}
        </Badge>
        <span className="ml-auto text-indigo-300/70">{open ? "▲" : "▼"}</span>
      </button>

      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-[10px] text-indigo-200/60">
            Muchos-a-muchos: comparte servidores del registro entre varios cerebros (además de los servidores inline).{" "}
            <Link href="/servidores" className="text-indigo-200 underline hover:text-indigo-100">
              Gestionar registro
            </Link>
            .
          </p>

          {loading ? (
            <p className="text-[10px] text-white/40">Cargando…</p>
          ) : linked.length === 0 ? (
            <p className="text-[10px] text-white/40">Aún no hay servidores del registro enlazados a este cerebro.</p>
          ) : (
            <div className="space-y-1">
              {linked.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 rounded-md border border-white/10 bg-black/20 px-2 py-1.5 text-[11px] text-white/80"
                >
                  <Server className="h-3.5 w-3.5 text-indigo-300" />
                  <span className="truncate font-medium">{s.name}</span>
                  <Badge variant="outline" className="border-white/15 text-[9px] text-white/55">
                    {serverKindById(String(s.kind))?.label ?? s.kind}
                  </Badge>
                  <Badge variant="outline" className="border-indigo-400/30 text-[9px] text-indigo-200">
                    {linkRoleById(String(s.link.role))?.label ?? s.link.role}
                  </Badge>
                  <span className="text-[9px] text-white/40">prio {s.link.priority}</span>
                  <button
                    onClick={() => detach(s.id)}
                    className="ml-auto text-white/30 hover:text-red-400"
                    title="Desenlazar"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {available.length > 0 ? (
            <div className="flex flex-wrap items-end gap-1.5 rounded-md border border-white/10 bg-black/20 p-2">
              <label className="flex flex-1 flex-col gap-0.5">
                <span className="text-[9px] text-white/40">Servidor del registro</span>
                <select
                  value={pickServer}
                  onChange={(e) => setPickServer(e.target.value)}
                  className="h-7 rounded-md border border-white/15 bg-black/40 px-1.5 text-[11px] text-white"
                >
                  <option value="">— elige —</option>
                  {available.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} · {serverKindById(String(s.kind))?.label ?? s.kind}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5">
                <span className="text-[9px] text-white/40">Rol</span>
                <select
                  value={pickRole}
                  onChange={(e) => setPickRole(e.target.value)}
                  className="h-7 rounded-md border border-white/15 bg-black/40 px-1.5 text-[11px] text-white"
                >
                  {LINK_ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex w-16 flex-col gap-0.5">
                <span className="text-[9px] text-white/40">Prioridad</span>
                <Input
                  type="number"
                  value={pickPriority}
                  onChange={(e) => setPickPriority(Number(e.target.value) || 0)}
                  className="h-7 border-white/15 bg-black/40 px-1.5 text-[11px] text-white"
                />
              </label>
              <Button size="sm" className="h-7 gap-1.5 bg-indigo-600 text-white hover:bg-indigo-500" onClick={attach}>
                <Link2 className="h-3.5 w-3.5" /> Enlazar
              </Button>
            </div>
          ) : (
            <p className="text-[10px] text-white/35">
              {all.length === 0
                ? "No hay servidores en el registro todavía. "
                : "Todos los servidores del registro ya están enlazados a este cerebro. "}
              <Link href="/servidores" className="text-indigo-200 underline hover:text-indigo-100">
                Crear / administrar servidores
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </div>
  );
}
