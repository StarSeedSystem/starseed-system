"use client";

/**
 * CerebroHub — el Cerebro como 3 PILARES interconectados:
 *
 *   1. MEMORIA      → ficheros .md + sus fuentes/servidores (entradas/salidas).
 *   2. HABILIDADES  → programa de soul.md/dream.md: skills, plugins, claves,
 *                     permisos, agentes (ability_links atados al cerebro).
 *   3. CONTEXTO     → sentidos de Aurora, configurables por proveedor (incl.
 *                     Sakana Fugu) + modo "emociones".
 *
 * Las TRES interconexiones administran las fuentes/configs de cada sistema y se
 * enlazan por el cerebro seleccionado: la Memoria escribe el "programa", las
 * Habilidades lo ejecutan, y el Contexto alimenta a la IA con percepción real.
 *
 * Todo Supabase-backed + realtime + estados vacíos en español. Reutiliza el
 * sistema de cerebros existente (brains) sin romper /cerebros.
 *
 * CB1013A (architecture/cerebros-fusion-telepatia.md): pestañas Privados/Públicos,
 * 7 pilares sin texto cortado (+ Conectores y Procesos activos) y, por cerebro,
 * Fusionar, Telepatía y Ajustes.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { listBrains, saveBrain, type Brain } from "@/lib/brains/brains";
import { listarCerebrosCompartidos } from "@/lib/cerebros/compartidos";
import { useRealtimeRows } from "@/lib/realtime/realtime";
import MemoryViews, { type MemoryViewId, type MemoryListSub } from "@/components/cerebro/memory-views";
import HabilidadesPanel from "@/components/cerebro/habilidades-panel";
import ContextoPanel from "@/components/cerebro/contexto-panel";
import NeuronasPanel from "@/components/cerebro/neuronas-panel";
import { PersonalitiesPanel } from "@/components/aurora/personalities-panel";
import ConectoresPanel from "@/components/cerebro/conectores-panel";
import ProcesosPanel from "@/components/cerebro/procesos-panel";
import FusionarDialog from "@/components/cerebro/fusionar-dialog";
import TelepatiaDialog from "@/components/cerebro/telepatia-dialog";
import { AjustesCerebroContenido } from "@/components/cerebro/ajustes-cerebro-dialog";
import { ProcesosAjustesContenido } from "@/components/cerebro/procesos-ajustes";
import PanelAjustesPilar, { seccionDesdeUrl as seccionAjustesDesdeUrl, type SeccionAjustesPilar } from "@/components/cerebro/panel-ajustes-pilar";
import { NuevoCerebroPublico } from "@/components/cerebro/nuevo-cerebro-publico";
import { RejillaPilares, PILARES, pilarDesdeUrl, type Pilar } from "@/components/cerebro/pilares";
import { SectionTabs } from "@/components/ui/section-tabs";
import {
  AYUDA_PESTANA,
  cerebrosDePestana,
  cuentaPorPestana,
  pestanaDeCerebro,
  pestanaDesdeUrl,
  pestanaInicial,
  type PestanaCerebros,
} from "@/lib/cerebros/pestanas";
import {
  icons as lucideIcons,
  Brain as BrainIcon,
  Sparkles,
  Plus,
  Loader2,
  ExternalLink,
  Network,
  Share2,
  Send,
  BrainCog,
  GitMerge,
  Orbit,
  SlidersHorizontal,
  Lock,
  Globe,
  Users,
  Database,
  type LucideIcon,
  Cpu,
  Activity,
  Wand2,
  Drama,
  Plug,
  Box,
  FileText,
  Boxes,
  Server,
} from "lucide-react";
// Adenda 149 · qué personalidades usan el cerebro activo: el dato ya viaja en
// `Brain.includes.personalities` (lo escribe `toggleBrainConnection` en
// personalities-panel) y aquí solo se pinta — cero red, cero cálculo nuevo.
import { listPersonalityProfiles, PERSONALITY_CHANGED_EVENT } from "@/lib/aurora/personalities";
// Adenda 149 · ventana «Configuración/actualización de sistemas de Astraura en
// esta neurona» → pestaña «Cerebro» (memoria por personalidad, local).
import { openAstrauraConfig } from "@/lib/astraura/config-ui";
// Permisos universales (Adenda 63 §5): compartir un cerebro por ámbito y rol,
// con acceso PARCIAL por ramas (memoria / habilidades / contexto / egos).
import { ShareAccessDialog } from "@/components/sharing/share-access-dialog";
// Enviar a… (DESTINOS · Adenda 66 §5): distinto de permisos.
import { ShareToDialog } from "@/components/sharing/share-to-dialog";
// Cápsula Memvid (MVD1027H2): ajustes de la cápsula del cerebro.
import { CapsulaAjustes } from "@/components/memorias/capsula-ajustes";

interface VistaPilar {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  active: boolean;
  onSelect: () => void;
}

function getVistasPilar(pilar: Pilar, brainId: string | null, memView: MemoryViewId, setMemView: (v: MemoryViewId) => void): VistaPilar[] {
  switch (pilar) {
    case "neuronas":
      return [
        { id: "todas", label: "Vista completa", icon: Network, active: true, onSelect: () => {} },
        { id: "organos", label: "Órganos 2D/3D/4D", icon: Box, active: false, onSelect: () => {} },
        { id: "aparatos", label: "Neuronas y aparatos", icon:Cpu, active: false, onSelect: () => {} },
      ];
    case "memoria":
      return [
        { id: "lista", label: "Lista", icon: FileText, active: memView === "lista", onSelect: () => setMemView("lista") },
        { id: "2d", label: "2D", icon: Network, active: memView === "2d", onSelect: () => setMemView("2d") },
        { id: "3d", label: "3D", icon: Boxes, active: memView === "3d", onSelect: () => setMemView("3d") },
        { id: "4d", label: "4D vivo", icon: Orbit, active: memView === "4d", onSelect: () => setMemView("4d") },
        { id: "fuentes", label: "Fuentes", icon: Server, active: memView === "fuentes", onSelect: () => setMemView("fuentes") },
      ];
    case "habilidades":
      return [{ id: "unico", label: "Habilidades", icon: Wand2, active: true, onSelect: () => {} }];
    case "contexto":
      return [{ id: "unico", label: "Sentidos", icon: Sparkles, active: true, onSelect: () => {} }];
    case "egos":
      return [{ id: "unico", label: "Personalidades", icon: Drama, active: true, onSelect: () => {} }];
    case "conectores":
      return [{ id: "unico", label: "Conectores", icon: Plug, active: true, onSelect: () => {} }];
    case "procesos":
      return [{ id: "unico", label: "Procesos", icon: Activity, active: true, onSelect: () => {} }];
    default:
      return [];
  }
}

function renderPanel(pilar: Pilar, activeBrain: Brain | null | undefined, loading: boolean, vista: PestanaCerebros, memView: MemoryViewId, setMemView: (v: MemoryViewId) => void, onMemViewChange: (view: MemoryViewId, sub: MemoryListSub) => void, memSub: MemoryListSub, setMemSub: (s: MemoryListSub) => void, cerebros: Brain[]): React.ReactNode {
  return (
    <div className="pt-1">
      {pilar === "neuronas" && (
        <NeuronasPanel brainId={activeBrain?.id ?? null} brainName={activeBrain?.name} cerebros={cerebros} />
      )}
      {pilar === "procesos" && <ProcesosPanel brainId={activeBrain?.id ?? null} brainName={activeBrain?.name} />}
      {pilar !== "neuronas" && pilar !== "procesos" && !activeBrain && !loading && (
        <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-white/55">
          Elige o crea un cerebro en la pestaña {vista === "privados" ? "Privados" : "Públicos"} para ver esta sección.
        </p>
      )}
      {activeBrain && pilar === "memoria" && (
        <MemoryViews brainId={activeBrain.id} brainName={activeBrain.name} initialView={memView} initialSub={memSub} onViewChange={onMemViewChange} />
      )}
      {activeBrain && pilar === "habilidades" && <HabilidadesPanel brainId={activeBrain.id} brainName={activeBrain.name} />}
      {activeBrain && pilar === "contexto" && <ContextoPanel />}
      {activeBrain && pilar === "egos" && <PersonalitiesPanel brainId={activeBrain.id} brainName={activeBrain.name} />}
      {activeBrain && pilar === "conectores" && <ConectoresPanel brainId={activeBrain.id} brainName={activeBrain.name} />}
    </div>
  );
}

export default function CerebroHub() {
  const { rows: brains, loading, reload } = useRealtimeRows<Brain>(
    "brains",
    () => listBrains(),
    { idKey: "id" },
  );

  const [activeBrainId, setActiveBrainId] = useState<string | null>(null);
  const [pillar, setPillar] = useState<Pilar>("neuronas");
  // CB1013A · pestañas Privados/Públicos (null = aún sin decidir: se decide al cargar).
  const [pestana, setPestana] = useState<PestanaCerebros | null>(null);
  const [nuevoPublico, setNuevoPublico] = useState(false);
  const [fusionOpen, setFusionOpen] = useState(false);
  const [telepatiaOpen, setTelepatiaOpen] = useState(false);
  // CER1126A · panel lateral común de ajustes del pilar activo.
  const [ajustesPilarOpen, setAjustesPilarOpen] = useState(false);
  const [ajustesSeccion, setAjustesSeccion] = useState<SeccionAjustesPilar | null>(null);
  const [reinicioAjustes, setReinicioAjustes] = useState<{ seccion: SeccionAjustesPilar; n: number } | null>(null);
  const [capsulaOpen, setCapsulaOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [compartidos, setCompartidos] = useState<(Brain & { compartido: true })[]>([]);

  // CB1013X · carga cerebros compartidos al montar y tras cada reload.
  useEffect(() => {
    let cancelado = false;
    async function cargar() {
      try {
        const res = await listarCerebrosCompartidos();
        if (!cancelado && res.ok) setCompartidos(res.brains);
        else if (!cancelado) setCompartidos([]);
      } catch {
        if (!cancelado) setCompartidos([]);
      }
    }
    cargar();
    return () => { cancelado = true; };
  }, [reload]);
  // Compartir el cerebro activo (permisos universales por ramas).
  const [shareOpen, setShareOpen] = useState(false);
  // Enviar el cerebro activo a un destino (publicación/mensaje/entidad/librería/enlace).
  const [sendToOpen, setSendToOpen] = useState(false);
  // Deep-link de la vista de Memoria (?tab=memoria&mview=3d&msub=hub&brain=…).
  const [memView, setMemView] = useState<MemoryViewId>("lista");
  const [memSub, setMemSub] = useState<MemoryListSub>("archivos");

  // Pestaña inicial: la de la URL, la del cerebro pedido o la que tenga cerebros.
  useEffect(() => {
    if (pestana || loading) return;
    const busqueda = typeof window === "undefined" ? "" : window.location.search;
    const cerebroUrl = new URLSearchParams(busqueda).get("brain");
    setPestana(pestanaInicial(brains, pestanaDesdeUrl(busqueda), cerebroUrl));
  }, [brains, loading, pestana]);

  const vista: PestanaCerebros = pestana ?? "privados";
  const todosCerebros = useMemo(() => {
    const mapa = new Map<string, Brain | (Brain & { compartido: true })>();
    for (const b of brains) mapa.set(b.id, b);
    for (const c of compartidos) {
      if (!mapa.has(c.id)) mapa.set(c.id, c);
    }
    return Array.from(mapa.values());
  }, [brains, compartidos]);
  const cuentas = useMemo(() => cuentaPorPestana(todosCerebros), [todosCerebros]);
  const visibles = useMemo(() => cerebrosDePestana(todosCerebros, vista), [todosCerebros, vista]);

  // Selecciona el primer cerebro de la pestaña (y cambia si el activo es de la otra).
  useEffect(() => {
    if (!visibles.length) return;
    if (!activeBrainId || !visibles.some((b) => b.id === activeBrainId)) {
      const pedido = activeBrainId ? brains.find((b) => b.id === activeBrainId) : undefined;
      if (pedido && pestana === null) return; // aún se está decidiendo la pestaña del cerebro pedido
      setActiveBrainId(visibles[0].id);
    }
  }, [visibles, activeBrainId, brains, pestana]);

  const cambiarPestana = useCallback((v: string) => {
    const nueva: PestanaCerebros = v === "publicos" ? "publicos" : "privados";
    setPestana(nueva);
    setNuevoPublico(false);
    if (typeof window === "undefined") return;
    try {
      const p = new URLSearchParams(window.location.search);
      p.set("vista", nueva);
      p.delete("brain");
      window.history.replaceState(null, "", `${window.location.pathname}?${p.toString()}`);
    } catch {
      /* noop */
    }
  }, []);

  // CER1126A · abre el panel lateral de ajustes del pilar y deja la URL lista
  // para compartir (`?tab=<pilar>&ajustes=<seccion>`).
  const abrirAjustesPilar = useCallback((p: Pilar) => {
    setAjustesSeccion(null);
    setReinicioAjustes(null);
    setAjustesPilarOpen(true);
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      params.set("tab", p);
      params.set("ajustes", "general");
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    } catch {
      /* sin historial: el panel sigue funcionando */
    }
  }, []);

  const cerrarAjustesPilar = useCallback((abierto: boolean) => {
    setAjustesPilarOpen(abierto);
    if (abierto) return;
    setAjustesSeccion(null);
    setReinicioAjustes(null);
    if (typeof window === "undefined") return;
    try {
      const params = new URLSearchParams(window.location.search);
      params.delete("ajustes");
      window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
    } catch {
      /* sin historial: el panel sigue funcionando */
    }
  }, []);

  const pilarActivo = PILARES.find((p) => p.id === pillar) ?? PILARES[0];

  // Lee los query params una vez en cliente (preserva enlaces desde /memorias y /memorias-3d).
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    const tab = p.get("tab");
    const pilarUrl = pilarDesdeUrl(tab);
    if (pilarUrl) setPillar(pilarUrl);
    const seccionAjustesUrl = seccionAjustesDesdeUrl(p.get("ajustes"));
    if (seccionAjustesUrl) {
      setAjustesSeccion(seccionAjustesUrl);
      setAjustesPilarOpen(true);
    }
    const mv = p.get("mview");
    if (mv && (["lista", "2d", "3d", "4d", "fuentes"] as string[]).includes(mv)) setMemView(mv as MemoryViewId);
    const ms = p.get("msub");
    if (ms && (["archivos", "hub"] as string[]).includes(ms)) setMemSub(ms as MemoryListSub);
    const b = p.get("brain");
    if (b) setActiveBrainId(b);
  }, []);

  // Actualiza los query params al cambiar de sub-vista de Memoria (sin recargar).
  const onMemViewChange = useCallback((view: MemoryViewId, sub: MemoryListSub) => {
    setMemView(view);
    setMemSub(sub);
    if (typeof window === "undefined") return;
    try {
      const p = new URLSearchParams(window.location.search);
      p.set("tab", "memoria");
      p.set("mview", view);
      p.set("msub", sub);
      window.history.replaceState(null, "", `${window.location.pathname}?${p.toString()}`);
    } catch {
      /* noop */
    }
  }, []);

  const activeBrain = visibles.find((b) => b.id === activeBrainId) ?? null;
  const esActivoCompartido = activeBrain ? ("compartido" in activeBrain && (activeBrain as { compartido?: boolean }).compartido === true) : false;

  // Adenda 149 · nombres/iconos de las personalidades conectadas al cerebro
  // activo. Los perfiles viven en localStorage (SSR-safe: solo en efecto).
  const [personaIndex, setPersonaIndex] = useState<Record<string, { name: string; icon: string }>>({});
  useEffect(() => {
    const refresh = () => {
      try {
        const map: Record<string, { name: string; icon: string }> = {};
        for (const p of listPersonalityProfiles()) map[p.id] = { name: p.name, icon: p.icon || "Sparkles" };
        setPersonaIndex(map);
      } catch { /* defensivo */ }
    };
    refresh();
    if (typeof window === "undefined") return;
    window.addEventListener(PERSONALITY_CHANGED_EVENT, refresh);
    return () => window.removeEventListener(PERSONALITY_CHANGED_EVENT, refresh);
  }, []);

  const brainPersonas = (activeBrain?.includes?.personalities ?? []).map((id) => ({
    id,
    name: personaIndex[id]?.name ?? id,
    icon: personaIndex[id]?.icon ?? "Sparkles",
  }));

  const onCreateBrain = async () => {
    setCreating(true);
    const b = await saveBrain({
      name: "Mi Cerebro",
      scope: "account",
      description:
        "Cerebro personal: memoria (.md), habilidades (soul.md) y contexto (sentidos de Aurora).",
      config: { pillar3: true },
    });
    setCreating(false);
    if (b) {
      await reload();
      setActiveBrainId(b.id);
      toast.success("Cerebro creado. Empieza por su Memoria.");
    } else {
      toast.error("No se pudo crear el cerebro. ¿Has iniciado sesión?");
    }
  };

  return (
    <div className="w-full min-w-0 max-w-full overflow-x-clip space-y-5">
      {/* ── Selector de cerebro ─────────────────────────────── */}
      <div className="rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-cyan-500/[0.05] via-black/30 to-violet-500/[0.04] p-3.5 sm:p-4 backdrop-blur-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <BrainIcon className="w-5 h-5 text-cyan-300" />
          <h2 className="text-lg font-semibold text-cyan-50">Cerebro</h2>
          <span className="text-sm text-white/45">— {AYUDA_PESTANA[vista]}</span>
          <span className="ml-auto flex flex-wrap items-center gap-3">
            {/* Adenda 149 · memoria/cerebro de CADA personalidad de Aurora en
                esta neurona (drawer de sistemas de Astraura → «Cerebro»). */}
            <button
              type="button"
              onClick={() => openAstrauraConfig("cerebro")}
              title="Configura la memoria (cerebro) de cada personalidad de Aurora en esta neurona"
              className="inline-flex cursor-pointer items-center gap-1 text-xs text-fuchsia-300 transition-colors hover:text-fuchsia-200 hover:underline"
            >
              <BrainCog className="w-3 h-3" /> Memoria por personalidad (esta neurona)
            </button>
            <a
              href="/cerebro/mapa"
              className="inline-flex items-center gap-1 text-xs text-amber-300 hover:text-amber-200 hover:underline"
            >
              <Network className="w-3 h-3" /> Mapa mental 3D
            </a>
            <a
              href="/cerebros"
              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 hover:underline"
            >
              <ExternalLink className="w-3 h-3" /> Gestión avanzada de cerebros
            </a>
          </span>
        </div>

        {/* CB1013A · pestañas principales: Privados (cuenta y perfiles) y Públicos (grupos, comunidades y páginas). */}
        <div className="mt-3">
          <SectionTabs
            ariaLabel="Cerebros privados o públicos"
            value={vista}
            onValueChange={cambiarPestana}
            items={[
              { value: "privados", label: "Privados", icon: Lock, accent: "cyan", badge: loading ? undefined : cuentas.privados, title: AYUDA_PESTANA.privados },
              { value: "publicos", label: "Públicos", icon: Globe, accent: "emerald", badge: loading ? undefined : cuentas.publicos, title: AYUDA_PESTANA.publicos },
            ]}
          />
        </div>

        {loading ? (
          <div className="flex items-center gap-2 text-sm text-white/50 py-4">
            <Loader2 className="w-4 h-4 animate-spin" /> Cargando cerebros…
          </div>
        ) : visibles.length === 0 ? (
          <div className="mt-3 rounded-xl border border-dashed border-white/15 p-6 text-center">
            <BrainIcon className="w-8 h-8 text-white/25 mx-auto mb-2" />
            <p className="text-sm text-white/55">
              {vista === "privados"
                ? "Aún no tienes ningún cerebro privado. Crea el primero para empezar."
                : "Aún no hay cerebros públicos. Un cerebro público pertenece a un grupo, comunidad o página que gestionas."}
            </p>
            {vista === "privados" ? (
              <Button className="mt-3 gap-1.5" disabled={creating} onClick={onCreateBrain}>
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Crear mi primer cerebro
              </Button>
            ) : nuevoPublico ? (
              <NuevoCerebroPublico
                onCerrar={() => setNuevoPublico(false)}
                onCreado={async (b) => {
                  setNuevoPublico(false);
                  await reload();
                  setActiveBrainId(b.id);
                }}
              />
            ) : (
              <Button className="mt-3 gap-1.5" onClick={() => setNuevoPublico(true)}>
                <Plus className="w-4 h-4" /> Crear un cerebro público
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              {visibles.map((b) => {
                const compartido = ("compartido" in b && (b as { compartido?: boolean }).compartido === true);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setActiveBrainId(b.id)}
                    aria-pressed={b.id === activeBrainId}
                    title={compartido ? `compartido contigo — ${b.name}` : (b.name)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-left text-sm transition-colors whitespace-normal h-auto",
                      b.id === activeBrainId
                        ? "border-cyan-500/50 bg-cyan-500/15 text-cyan-100"
                        : "border-white/10 text-white/70 hover:bg-white/5",
                    )}
                  >
                    {compartido ? <Users className="w-3.5 h-3.5 shrink-0" /> : (pestanaDeCerebro(b) === "publicos" ? <Globe className="w-3.5 h-3.5 shrink-0" /> : <BrainIcon className="w-3.5 h-3.5 shrink-0" />)}
                    <span className="break-normal">{b.name}</span>
                    {compartido && (
                      <span className="ml-0.5 rounded-full bg-violet-500/20 px-1.5 py-0.5 text-[10px] text-violet-200 whitespace-normal">compartido contigo</span>
                    )}
                  </button>
                );
              })}
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                disabled={creating}
                onClick={vista === "privados" ? onCreateBrain : () => setNuevoPublico((v) => !v)}
              >
                {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                Nuevo
              </Button>
            </div>
            {vista === "publicos" && nuevoPublico && (
              <NuevoCerebroPublico
                onCerrar={() => setNuevoPublico(false)}
                onCreado={async (b) => {
                  setNuevoPublico(false);
                  await reload();
                  setActiveBrainId(b.id);
                }}
              />
            )}
            {/* Opciones del cerebro activo: Fusionar y Telepatía (CB1013 §4-§5), Ajustes (§8), Compartir y Enviar. */}
            {activeBrain && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {!esActivoCompartido && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-amber-500/30 text-amber-100 cursor-pointer whitespace-normal h-auto"
                      onClick={() => setFusionOpen(true)}
                      title={`Fusionar: mezcla en «${activeBrain.name}» las memorias y configuraciones de otros cerebros`}
                    >
                      <GitMerge className="w-4 h-4" />
                      Fusionar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-violet-500/30 text-violet-100 cursor-pointer whitespace-normal h-auto"
                      onClick={() => setTelepatiaOpen(true)}
                      title={`Telepatía: vincula y sincroniza «${activeBrain.name}» sin mezclarlo (carpetas, configuraciones y accesos)`}
                    >
                      <Orbit className="w-4 h-4" />
                      Telepatía
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-white/15 text-white/80 cursor-pointer whitespace-normal h-auto"
                      onClick={() => abrirAjustesPilar(pillar)}
                      title={`Ajustes de «${activeBrain.name}» en el pilar ${pilarActivo.etiqueta}: general, privacidad y permisos, sincronía y avanzado`}
                    >
                      <SlidersHorizontal className="w-4 h-4" />
                      Ajustes
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-fuchsia-500/30 text-fuchsia-100 cursor-pointer whitespace-normal h-auto"
                      onClick={() => setCapsulaOpen(true)}
                      title={`Cápsula Memvid de «${activeBrain.name}»: memoria persistente, línea del tiempo y cifrado`}
                    >
                      <Database className="w-4 h-4" />
                      Cápsula
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 border-cyan-500/30 text-cyan-100 cursor-pointer whitespace-normal h-auto"
                      onClick={() => setShareOpen(true)}
                      title={`Compartir «${activeBrain.name}» (total o por ramas)`}
                    >
                      <Share2 className="w-4 h-4" />
                      Compartir
                    </Button>
                  </>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1.5 border-white/15 text-white/80 cursor-pointer whitespace-normal h-auto"
                  onClick={() => setSendToOpen(true)}
                  title={esActivoCompartido ? `Enviar «${activeBrain.name}» a un destino` : `Enviar «${activeBrain.name}» a un destino (publicación, mensaje, librería…)`}
                >
                  <Send className="w-4 h-4" />
                  Enviar a…
                </Button>
                {esActivoCompartido && (
                  <span className="text-xs text-amber-200/90 bg-amber-500/10 border border-amber-500/20 rounded-md px-2.5 py-1 whitespace-normal h-auto">
                    Solo lectura: es de otra cuenta; escribir sigue siendo de su dueño.
                  </span>
                )}
              </div>
            )}
          </>
        )}

        {/* Adenda 149 · qué personalidades usan el cerebro activo
            (dato ya cargado en `includes.personalities`: no hay red aquí). */}
        {activeBrain && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-white/45">
              <Sparkles className="w-3 h-3 text-fuchsia-300" />
              Personalidades que usan «{activeBrain.name}»:
            </span>
            {brainPersonas.length === 0 ? (
              <span className="text-[11px] text-white/35">
                ninguna conectada todavía — conéctalas en el pilar «Personalidades».
              </span>
            ) : (
              brainPersonas.map((p) => {
                const Ic = (lucideIcons as Record<string, LucideIcon>)[p.icon] ?? Sparkles;
                return (
                  <span
                    key={p.id}
                    title={`«${p.name}» está conectada a este cerebro`}
                    className="inline-flex items-center gap-1 rounded-full border border-fuchsia-400/25 bg-fuchsia-500/10 px-2 py-0.5 text-[11px] text-fuchsia-100"
                  >
                    <Ic className="w-3 h-3" /> {p.name}
                  </span>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* ── Pilares: 7 botones sin texto cortado (CB1013A · contrato §3) ───── */}
      <RejillaPilares activo={pillar} onElegir={setPillar} hayCerebro={Boolean(activeBrain)} />

      {/* CER1128B · barra de contexto única: vistas del pilar + ajustes */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
        {/* Vistas del pilar activo como pestañas reales */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-white/55">
            Vistas de <span className="font-semibold text-white/80">{pilarActivo.etiqueta}</span>
          </span>
          <section
            role="tablist"
            aria-label={`Vistas de ${pilarActivo.etiqueta}`}
            className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/30 p-1"
          >
            {getVistasPilar(pillar, activeBrain?.id ?? null, memView, setMemView).map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={v.active}
                tabIndex={v.active ? 0 : -1}
                onClick={v.onSelect}
                className={cn(
                  "flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs transition-colors",
                  v.active
                    ? "border-cyan-400/50 bg-cyan-500/15 text-cyan-100"
                    : "border-transparent text-white/55 hover:bg-white/5 hover:text-white",
                )}
              >
                <v.icon className="w-3 h-3" />
                {v.label}
              </button>
            ))}
          </section>
        </div>
        {/* Botón de ajustes del pilar */}
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5 border-white/15 text-white/80 cursor-pointer whitespace-normal h-auto"
          onClick={() => abrirAjustesPilar(pillar)}
          title={`Abrir los ajustes de ${pilarActivo.etiqueta}: general, privacidad, sincronía y avanzado`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          Ajustes de {pilarActivo.etiqueta}
        </Button>
      </div>

      {/* ── Panel del pilar activo ──────────────────────────── */}
      <div className="pt-1">
        {renderPanel(pillar, activeBrain, loading, vista, memView, setMemView, onMemViewChange, memSub, setMemSub, todosCerebros)}</div>

      {/* ── Fusionar · Telepatía · Ajustes del cerebro activo (CB1013) ── */}
      {fusionOpen && activeBrain && (
        <FusionarDialog
          open
          onOpenChange={(o) => !o && setFusionOpen(false)}
          cerebro={activeBrain}
          cerebros={brains}
          onHecho={() => void reload()}
        />
      )}
      {telepatiaOpen && activeBrain && (
        <TelepatiaDialog
          open
          onOpenChange={(o) => !o && setTelepatiaOpen(false)}
          cerebro={activeBrain}
          cerebros={brains}
          onHecho={() => void reload()}
        />
      )}
      {ajustesPilarOpen && (
        <PanelAjustesPilar
          open
          onOpenChange={cerrarAjustesPilar}
          pilar={pillar}
          pilarEtiqueta={pilarActivo.etiqueta}
          seccionInicial={ajustesSeccion}
          onSeccionChange={setAjustesSeccion}
          onVolverRecomendado={(seccion) => setReinicioAjustes((prev) => ({ seccion, n: (prev?.n ?? 0) + 1 }))}
          renderContenido={(seccion) => {
            if (pillar === "procesos") {
              return <ProcesosAjustesContenido key={seccion} seccion={seccion} brainId={activeBrain?.id ?? null} />;
            }
            if (activeBrain) {
              return (
                <AjustesCerebroContenido
                  key={activeBrain.id}
                  cerebro={activeBrain}
                  seccion={seccion}
                  reinicio={reinicioAjustes}
                  onHecho={() => { void reload(); cerrarAjustesPilar(false); }}
                  onCerrar={() => cerrarAjustesPilar(false)}
                />
              );
            }
            return (
              <p className="rounded-xl border border-dashed border-white/15 p-4 text-sm leading-relaxed text-white/55">
                Elige o crea un cerebro para ver sus ajustes. Los ajustes propios de este pilar se muestran aquí sin quitar ninguna opción.
              </p>
            );
          }}
        />
      )}
      {capsulaOpen && activeBrain && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 ss-capa-modal">
          <div className="w-full max-w-md rounded-2xl border border-white/10 bg-black/95 p-4 shadow-xl ss-ventana-limite">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-cyan-50">Cápsula Memvid · «{activeBrain.name}»</h3>
              <button onClick={() => setCapsulaOpen(false)} className="text-white/50 hover:text-white text-2xl leading-none">&times;</button>
            </div>
            <CapsulaAjustes sujeto={{ tipo: "cerebro", id: activeBrain.id }} />
          </div>
        </div>
      )}

      {/* ── Compartir cerebro: modelo universal con acceso parcial por ramas ── */}
      {shareOpen && activeBrain && (
        <ShareAccessDialog
          open
          onOpenChange={(o) => !o && setShareOpen(false)}
          resource={{
            type: "brain",
            id: activeBrain.id,
            ownerId: activeBrain.owner,
            title: activeBrain.name,
          }}
          sections={[
            { id: "memoria", label: "Memoria" },
            { id: "habilidades", label: "Habilidades" },
            { id: "contexto", label: "Contexto" },
            { id: "egos", label: "Personalidades" },
          ]}
          description="Comparte este cerebro completo o solo algunas de sus ramas. Privado en lo personal, transparente en lo público."
        />
      )}

      {/* ── Enviar cerebro a un destino (Adenda 66 §5) ── */}
      {sendToOpen && activeBrain && (
        <ShareToDialog
          open
          onOpenChange={(o) => !o && setSendToOpen(false)}
          resource={{
            kind: "cerebro",
            id: activeBrain.id,
            name: activeBrain.name,
            route: `/cerebro?brain=${encodeURIComponent(activeBrain.id)}`,
            note: activeBrain.description || undefined,
          }}
        />
      )}
    </div>
  );
}
