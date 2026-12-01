"use client";

import Link from "next/link";
import React, { useState, useCallback, useEffect, useMemo } from "react";
import {
  ToolSection,
  StatTile,
  StatGrid,
  VoteBar,
  MiniVote,
  RosterStrip,
  ProgressRow,
  PersonRow,
  LinkCard,
  Timeline,
  Chip,
  EmptyHint,
  EntityQuickActions,
  GOLD,
} from "@/components/social/toolkits/shared";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
// Carril de pestañas: `SectionTabs` (menú unificado del OS). (Adenda 68 §C)
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { SectionTabs, type SectionTabItem } from "@/components/ui/section-tabs";
import { Separator } from "@/components/ui/separator";
import { DecisionesSection } from "@/components/governance/decisiones-section";
import { MediationSection } from "@/components/governance/mediation-section";
import { EntityLibraryPanel } from "@/components/library/entity-library-panel";
import { libraryRef } from "@/lib/library/entity-library";
import { getPartido, type PartidoData } from "@/data/sample-governance";
import {
  construirGrafoPolitica,
  type EntradaPlantillaPolitica,
  type PropuestaPolitica,
  type EnmiendaPolitica,
  type DebatePolitico,
  type VotoPolitico,
  type AlineacionPartido,
  type AsambleaPolitica,
} from "@/lib/ramas4d/plantillas/politica";
import { useDisposicion } from "@/lib/ramas4d/use-disposicion";
import dynamic from "next/dynamic";
import { createClient } from "@/utils/supabase/client";
import {
  Flag,
  Megaphone,
  Users,
  Vote,
  Sparkles,
  Network,
  CalendarDays,
  Scale,
  FileText,
  Handshake,
  TrendingUp,
  Crown,
  Landmark,
  BookMarked,
  GitBranch,
  Layers,
  Loader2,
  AlertTriangle,
  Zap,
} from "lucide-react";

const TABS: SectionTabItem[] = [
  { value: "programa", label: "Programa", icon: Megaphone },
  { value: "militancia", label: "Militancia", icon: Users },
  { value: "candidaturas", label: "Candidaturas", icon: Vote },
  { value: "red", label: "Red", icon: Network },
  { value: "decisiones", label: "Decisiones", icon: Landmark },
  { value: "justicia", label: "Justicia", icon: Scale },
  { value: "biblioteca", label: "Biblioteca", icon: BookMarked },
  { value: "politica-4d", label: "Proceso 4D", icon: GitBranch },
];

// Humanise an event slug for display in LinkCards
function humaniseSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

const EscenaRamas = dynamic(() => import("@/components/ramas4d/escena-ramas"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="h-5 w-5 animate-spin" />
      Tejiendo el proceso político…
    </div>
  ),
});

function mapFasePropuesta(fase: string): PropuestaPolitica["fase"] {
  const fasesValidas: PropuestaPolitica["fase"][] = [
    "propuesta",
    "enmienda",
    "debate",
    "votacion",
    "decision",
    "ejecucion",
    "archivada",
  ];
  return fasesValidas.includes(fase as PropuestaPolitica["fase"])
    ? (fase as PropuestaPolitica["fase"])
    : "propuesta";
}

function mapEstadoEnmienda(estado: string): EnmiendaPolitica["estado"] {
  const estadosValidos: EnmiendaPolitica["estado"][] = [
    "pendiente",
    "aprobada",
    "rechazada",
    "retirada",
  ];
  return estadosValidos.includes(estado as EnmiendaPolitica["estado"])
    ? (estado as EnmiendaPolitica["estado"])
    : "pendiente";
}

function mapEstadoDebate(estado: string): DebatePolitico["estado"] {
  const estadosValidos: DebatePolitico["estado"][] = ["abierto", "cerrado", "archivado"];
  return estadosValidos.includes(estado as DebatePolitico["estado"])
    ? (estado as DebatePolitico["estado"])
    : "abierto";
}

function mapTipoVoto(tipo: string): VotoPolitico["tipo"] {
  const tiposValidos: VotoPolitico["tipo"][] = ["a-favor", "en-contra", "abstencion"];
  return tiposValidos.includes(tipo as VotoPolitico["tipo"])
    ? (tipo as VotoPolitico["tipo"])
    : "a-favor";
}

function mapPosicionAlineacion(posicion: string): AlineacionPartido["posicion"] {
  const posicionesValidas: AlineacionPartido["posicion"][] = [
    "a-favor",
    "en-contra",
    "neutral",
  ];
  return posicionesValidas.includes(posicion as AlineacionPartido["posicion"])
    ? (posicion as AlineacionPartido["posicion"])
    : "neutral";
}

interface PartidoPolitica4DProps {
  slug: string;
  proposalIds: string[];
  accent: string;
}

function PartidoPolitica4D({ slug, proposalIds, accent }: PartidoPolitica4DProps) {
  const { posiciones, calcular } = useDisposicion();
  const [propuestas, setPropuestas] = useState<PropuestaPolitica[]>([]);
  const [enmiendas, setEnmiendas] = useState<EnmiendaPolitica[]>([]);
  const [debates, setDebates] = useState<DebatePolitico[]>([]);
  const [votos, setVotos] = useState<VotoPolitico[]>([]);
  const [alineaciones, setAlineaciones] = useState<AlineacionPartido[]>([]);
  const [asambleas, setAsambleas] = useState<AsambleaPolitica[]>([]);
  const [dueno, setDueno] = useState("");
  const [seleccionado, setSeleccionado] = useState<string | null>(null);
  const [huecos, setHuecos] = useState<import("@/lib/ramas4d/plantillas/politica").HuecoPolitica[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (proposalIds.length === 0) {
      setPropuestas([]);
      setEnmiendas([]);
      setDebates([]);
      setVotos([]);
      setAlineaciones([]);
      setAsambleas([]);
      setHuecos([]);
      setCargando(false);
      return;
    }
    try {
      setCargando(true);
      setError(null);

      const { data: { user } } = await createClient().auth.getUser();
      const uid = user?.id ?? "";
      setDueno(uid);

      const supabase = createClient();

      const [propRes, enmRes, debRes, votRes, aliRes, asmRes] = await Promise.all([
        supabase
          .from("propuestas_politicas")
          .select("*")
          .in("id", proposalIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("enmiendas_politicas")
          .select("*")
          .in("propuesta_id", proposalIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("debates_politicos")
          .select("*")
          .in("propuesta_id", proposalIds)
          .order("t_inicio", { ascending: false }),
        supabase
          .from("votos_politicos")
          .select("*")
          .in("propuesta_id", proposalIds)
          .order("t", { ascending: false }),
        supabase
          .from("alineaciones_partido")
          .select("*")
          .in("propuesta_id", proposalIds)
          .order("created_at", { ascending: false }),
        supabase
          .from("asambleas_politicas")
          .select("*")
          .order("created_at", { ascending: false }),
      ]);

      if (propRes.error) throw propRes.error;
      if (enmRes.error) throw enmRes.error;
      if (debRes.error) throw debRes.error;
      if (votRes.error) throw votRes.error;
      if (aliRes.error) throw aliRes.error;
      if (asmRes.error) throw asmRes.error;

      const propuestasMap: PropuestaPolitica[] = (propRes.data ?? []).map((p) => ({
        id: p.id,
        titulo: p.titulo,
        fase: mapFasePropuesta(p.fase),
        autorId: p.autor_id,
        enmiendas: p.enmienda_ids ?? [],
        debates: p.debate_ids ?? [],
        votos: p.voto_ids ?? [],
        alineaciones: p.alineacion_ids ?? [],
        t_creado: new Date(p.created_at).getTime(),
        t_actividad: new Date(p.updated_at).getTime(),
      }));

      const enmiendasMap: EnmiendaPolitica[] = (enmRes.data ?? []).map((e) => ({
        id: e.id,
        propuestaId: e.propuesta_id,
        titulo: e.titulo,
        autorId: e.autor_id,
        estado: mapEstadoEnmienda(e.estado),
        t_creado: new Date(e.created_at).getTime(),
      }));

      const debatesMap: DebatePolitico[] = (debRes.data ?? []).map((d) => ({
        id: d.id,
        propuestaId: d.propuesta_id,
        titulo: d.titulo,
        participantes: d.participantes ?? [],
        estado: mapEstadoDebate(d.estado),
        t_inicio: new Date(d.t_inicio).getTime(),
        t_fin: d.t_fin ? new Date(d.t_fin).getTime() : undefined,
      }));

      const votosMap: VotoPolitico[] = (votRes.data ?? []).map((v) => ({
        id: v.id,
        propuestaId: v.propuesta_id,
        participanteId: v.participante_id,
        tipo: mapTipoVoto(v.tipo),
        peso: v.peso ?? 1,
        t: new Date(v.t).getTime(),
      }));

      const alineacionesMap: AlineacionPartido[] = (aliRes.data ?? []).map((a) => ({
        id: a.id,
        partidoId: a.partido_id,
        propuestaId: a.propuesta_id,
        posicion: mapPosicionAlineacion(a.posicion),
        intensidad: a.intensidad ?? 0.5,
      }));

      const asambleasMap: AsambleaPolitica[] = (asmRes.data ?? []).map((a) => ({
        id: a.id,
        nombre: a.nombre,
        slug: a.slug,
        quorum: { alcanzado: a.quorum_alcanzado ?? 0, total: a.quorum_total ?? 0 },
        miembros: a.miembros ?? 0,
      }));

      setPropuestas(propuestasMap);
      setEnmiendas(enmiendasMap);
      setDebates(debatesMap);
      setVotos(votosMap);
      setAlineaciones(alineacionesMap);
      setAsambleas(asambleasMap);

      const { huecosPolitica } = await import("@/lib/ramas4d/plantillas/politica");
      setHuecos(huecosPolitica(propuestasMap, enmiendasMap, debatesMap, votosMap, alineacionesMap, asambleasMap));
    } catch {
      setError("No se pudieron cargar los datos del proceso político.");
    } finally {
      setCargando(false);
    }
  }, [proposalIds]);

  useEffect(() => {
    void cargarDatos();
    const interval = window.setInterval(() => void cargarDatos(), 60_000);
    return () => window.clearInterval(interval);
  }, [cargarDatos]);

  const ahora = useMemo(() => Date.now(), [
    propuestas,
    enmiendas,
    debates,
    votos,
    alineaciones,
    asambleas,
  ]);
  const entrada: EntradaPlantillaPolitica = useMemo(
    () => ({
      ahora,
      propuestas,
      enmiendas,
      debates,
      votos,
      alineaciones,
      asambleas,
      dueno,
      alcance: "publico",
    }),
    [ahora, propuestas, enmiendas, debates, votos, alineaciones, asambleas, dueno]
  );
  const { grafo, siguientePaso, huecos: huecosCalculados, padres } = useMemo(
    () => construirGrafoPolitica(entrada),
    [entrada]
  );
  const ids = useMemo(() => [...grafo.nodos.keys()], [grafo]);
  const padresIndices = useMemo(() => {
    const idToIndex = new Map(ids.map((id, i) => [id, i]));
    return ids.map((id) => {
      const padreId = padres.get(id);
      return padreId != null && idToIndex.has(padreId) ? idToIndex.get(padreId)! : -1;
    });
  }, [ids, padres]);

  useEffect(() => {
    void calcular({ modo: "radial", padres: padresIndices, opciones: { radioAnillo: 3.8, alturaAnillo: 1.4 } });
  }, [grafo, ids, calcular, padresIndices]);

  useEffect(() => {
    setHuecos(huecosCalculados);
  }, [huecosCalculados]);

  const nodo = seleccionado ? grafo.nodos.get(seleccionado) : null;
  const propuestaRecomendada = siguientePaso ? grafo.nodos.get(`pol:propuesta:${siguientePaso}`) : null;

  if (cargando) {
    return (
      <div className="flex h-full w-full flex-col gap-3">
        <div className="flex items-center justify-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Conectando con el proceso político…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full w-full flex-col gap-3">
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <AlertTriangle className="h-8 w-8" />
          <p className="text-center">{error}</p>
          <button
            type="button"
            onClick={() => void cargarDatos()}
            className="cursor-pointer rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:bg-accent"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          PoliGenesis: propuesta → enmiendas → debates → votos (partículas) → decisión → ejecución; alineaciones y línea de tiempo.
        </p>
        {nodo && (
          <button
            type="button"
            onClick={() => window.open(nodo.ref, "_blank")}
            className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground transition-colors hover:bg-accent"
          >
            Abrir «{nodo.titulo}» en su app <Zap className="h-4 w-4" />
          </button>
        )}
      </div>

      {huecos.length > 0 && (
        <div className="flex flex-wrap gap-1" role="list" aria-label="Huecos detectados">
          {huecos.slice(0, 5).map((h, i) => (
            <button
              key={i}
              type="button"
              role="listitem"
              className="cursor-pointer rounded-full border border-warning/30 bg-warning/10 px-2 py-1 text-xs text-warning-foreground transition-colors hover:bg-warning/20"
              title={h.detalle}
            >
              <AlertTriangle className="h-3 w-3 inline-block align-middle mr-1" />
              {h.motivo}: {h.entidadId}
            </button>
          ))}
          {huecos.length > 5 && (
            <span className="px-2 py-1 text-xs text-muted-foreground">+{huecos.length - 5} más</span>
          )}
        </div>
      )}

      <div className="min-h-[30rem] flex-1 relative">
        <EscenaRamas
          grafo={grafo}
          posiciones={posiciones}
          seleccionado={seleccionado}
          onSeleccionar={setSeleccionado}
          capasVisibles={[]}
        />
        {propuestaRecomendada && (
          <div className="absolute bottom-4 right-4 flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
            <Zap className="h-4 w-4" />
            <span>Siguiente: <strong>{propuestaRecomendada.titulo}</strong></span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-2" role="list" aria-label="Leyenda del proceso político">
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Layers className="h-3 w-3" /> Capas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <GitBranch className="h-3 w-3" /> Propuestas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <FileText className="h-3 w-3" /> Enmiendas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Vote className="h-3 w-3" /> Debates
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Vote className="h-3 w-3" /> Votos
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Crown className="h-3 w-3" /> Decisiones
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Landmark className="h-3 w-3" /> Ejecución
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Users className="h-3 w-3" /> Partidos/Asambleas
        </span>
        <span className="flex items-center gap-1 px-2 py-1 rounded-full border border-border bg-card text-xs text-muted-foreground">
          <Scale className="h-3 w-3" /> Alineaciones
        </span>
        {propuestas.map((p) => (
          <button
            key={p.id}
            type="button"
            role="listitem"
            onClick={() => setSeleccionado(`pol:propuesta:${p.id}`)}
            className={`cursor-pointer rounded-full border border-border px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-accent ${
              seleccionado === `pol:propuesta:${p.id}` ? "bg-accent text-foreground" : ""
            }`}
          >
            {p.titulo}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PartidoToolkit({
  slug,
  accent,
  name,
}: {
  slug: string;
  accent?: string;
  name?: string;
}) {
  const data = getPartido(slug);
  const ac = accent ?? "#DC143C";
  // `Tabs` controlado: lo exige el carril externo (`SectionTabs`).
  const [tab, setTab] = useState("programa");

  // Acciones por defecto de la entidad (Adenda 63 §8) — presentes SIEMPRE,
  // haya o no datos de gobernanza del partido.
  const quickActions = (
    <EntityQuickActions
      slug={slug}
      name={name ?? data?.name}
      accent={ac}
      libraryKind="party"
      entityHref={`/partido/${slug}`}
      memberCount={data?.members}
      membersLabel="militantes"
    />
  );

  if (!data) {
    return (
      <div>
        {quickActions}
        <EmptyHint>
          Aún no hay información de este partido. Configura su programa, candidaturas y votaciones para empezar.
        </EmptyHint>
      </div>
    );
  }


  return (
    <div className="space-y-2">
      {quickActions}
      {/* Header badge row */}
      <div className="flex flex-wrap items-center gap-2 pb-1">
        <Badge
          className="text-xs font-semibold uppercase tracking-wider cursor-pointer"
          style={{ background: ac, color: "#fff" }}
        >
          Partido · {data.ideology}
        </Badge>
        {data.replicationActive && (
          <Badge
            variant="outline"
            className="text-xs cursor-pointer"
            style={{ borderColor: ac, color: ac }}
          >
            <Sparkles className="mr-1 h-3 w-3" />
            Replicación activa
          </Badge>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs
          items={TABS}
          value={tab}
          onValueChange={setTab}
          size="sm"
          className="mb-4"
          ariaLabel="Herramientas del partido"
        />

        {/* ── TAB 1: PROGRAMA POLÍTICO ── */}
        <TabsContent value="programa" className="space-y-6">
          <ToolSection
            icon={<Megaphone className="h-4 w-4" />}
            title="Manifiesto"
            subtitle="Declaración de principios del partido"
            accent={ac}
          >
            <p className="text-sm leading-relaxed text-muted-foreground">
              {data.manifesto}
            </p>
          </ToolSection>

          <StatGrid cols={4}>
            <StatTile
              icon={<Users className="h-4 w-4" />}
              label="Militantes"
              value={data.members.toLocaleString("es-ES")}
              hint="personas soberanas afiliadas"
              accent={ac}
            />
            <StatTile
              icon={<Vote className="h-4 w-4" />}
              label="Votos históricos"
              value={data.votesHistory.toLocaleString("es-ES")}
              hint="votos acumulados en la red"
              accent={ac}
            />
            <StatTile
              icon={<CalendarDays className="h-4 w-4" />}
              label="Fundado"
              value={data.founded}
              hint="fecha de constitución"
              accent={ac}
            />
            <StatTile
              icon={<Sparkles className="h-4 w-4" />}
              label="Replicación"
              value={data.replicationActive ? "Activa" : "Inactiva"}
              hint="expansión de nodos activos"
              accent={ac}
            />
          </StatGrid>

          <ToolSection
            icon={<TrendingUp className="h-4 w-4" />}
            title="Ejes programáticos"
            subtitle="Avance de implementación por eje ideológico"
            accent={ac}
          >
            <div className="space-y-3">
              {data.axes.map((axis) => (
                <ProgressRow
                  key={axis.title}
                  label={axis.title}
                  value={axis.progress}
                  detail={axis.detail}
                  accent={ac}
                />
              ))}
            </div>
          </ToolSection>
        </TabsContent>

        {/* ── TAB 2: MILITANCIA ── */}
        <TabsContent value="militancia" className="space-y-6">
          <ToolSection
            icon={<Users className="h-4 w-4" />}
            title="Cuerpo Militante"
            subtitle="Base activa del partido"
            accent={ac}
          >
            <div className="space-y-4">
              <RosterStrip
                count={data.members}
                label="militantes"
                accent={ac}
                max={32}
              />
              <Separator />
              <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground leading-relaxed">
                <span style={{ color: ac }} className="font-semibold">
                  Una persona, una voz.
                </span>{" "}
                Cada militante posee un voto soberano no transferible, verificado
                mediante criptografía de conocimiento cero. La autoridad surge del
                entendimiento aplicado, nunca del linaje ni la popularidad. La
                delegación líquida es revocable en todo momento.
              </div>
            </div>
          </ToolSection>

          <ToolSection
            icon={<Crown className="h-4 w-4" />}
            title="Perfil de las candidaturas"
            subtitle="Personas activas en representación del partido"
            accent={ac}
          >
            <div className="space-y-1">
              {data.candidates.map((c, i) => (
                <PersonRow
                  key={c.name}
                  name={c.name}
                  role={c.post}
                  badge={c.badge}
                  accent={ac}
                  seed={i}
                />
              ))}
            </div>
          </ToolSection>
        </TabsContent>

        {/* ── TAB 3: CANDIDATURAS ── */}
        <TabsContent value="candidaturas" className="space-y-6">
          <ToolSection
            icon={<Vote className="h-4 w-4" />}
            title="Votación Interna Activa"
            subtitle="Voto líquido — decide la militancia"
            accent={ac}
          >
            <MiniVote
              question={data.internalVote.question}
              options={data.internalVote.options}
              baseCounts={data.internalVote.counts}
              ballotKey={`party:${data.slug}:internal`}
              ballotType="party"
              accent={ac}
            />
          </ToolSection>

          <ToolSection
            icon={<Crown className="h-4 w-4" />}
            title="Candidaturas activas"
            subtitle="Índice de apoyo interno por candidatura"
            accent={ac}
          >
            <div className="space-y-3">
              {data.candidates.map((c) => (
                <ProgressRow
                  key={c.name}
                  label={c.name}
                  value={c.support}
                  detail={`${c.support}% apoyo · ${c.post}`}
                  accent={ac}
                />
              ))}
            </div>
          </ToolSection>
        </TabsContent>

        {/* ── TAB 4: RED ── */}
        <TabsContent value="red" className="space-y-6">
          {/* Coaliciones */}
          <ToolSection
            icon={<Handshake className="h-4 w-4" />}
            title="Coaliciones"
            subtitle="Alianzas estratégicas en la red política"
            accent={ac}
          >
            {data.coalitions.length === 0 ? (
              <EmptyHint>Sin coaliciones activas.</EmptyHint>
            ) : (
              <div className="space-y-2">
                {data.coalitions.map((c) => (
                  <LinkCard
                    key={c.slug}
                    href={`/partido/${c.slug}`}
                    icon={<Flag className="h-4 w-4" />}
                    title={c.name}
                    subtitle="Coalición aliada"
                    accent={ac}
                  />
                ))}
              </div>
            )}
          </ToolSection>

          {/* Iniciativas legislativas */}
          <ToolSection
            icon={<Scale className="h-4 w-4" />}
            title="Iniciativas legislativas"
            subtitle="Propuestas presentadas a la Cámara"
            accent={ac}
          >
            {data.proposalIds.length === 0 ? (
              <EmptyHint>Sin iniciativas registradas.</EmptyHint>
            ) : (
              <div className="space-y-2">
                {data.proposalIds.map((id) => (
                  <LinkCard
                    key={id}
                    href="/network/politics"
                    icon={<FileText className="h-4 w-4" />}
                    title="Iniciativa en la Cámara"
                    subtitle={id}
                    accent={ac}
                    external
                  />
                ))}
              </div>
            )}
          </ToolSection>

          {/* Próximos actos */}
          <ToolSection
            icon={<CalendarDays className="h-4 w-4" />}
            title="Próximos actos"
            subtitle="Eventos públicos del partido"
            accent={ac}
          >
            {data.eventSlugs.length === 0 ? (
              <EmptyHint>Sin actos programados.</EmptyHint>
            ) : (
              <div className="space-y-2">
                {data.eventSlugs.map((s) => (
                  <LinkCard
                    key={s}
                    href={`/evento/${s}`}
                    icon={<CalendarDays className="h-4 w-4" />}
                    title={humaniseSlug(s)}
                    subtitle={`/evento/${s}`}
                    accent={ac}
                    external
                  />
                ))}
              </div>
            )}
          </ToolSection>
        </TabsContent>

        {/* ── TAB 5: DECISIONES (gobernanza real del partido) ── */}
        <TabsContent value="decisiones" className="space-y-6">
          <DecisionesSection kind="partido" slug={slug} accent={ac} name={name ?? data.name} />
        </TabsContent>

        {/* ── TAB 6: JUSTICIA restaurativa (Círculos de Paz del partido) ──
            Adenda 125. Invariante §6: mediación no punitiva, sin bloqueos. */}
        <TabsContent value="justicia" className="space-y-6">
          <MediationSection entityKind="party" slug={slug} accent={ac} name={name ?? data.name} />
        </TabsContent>

        {/* ── TAB 7: BIBLIOTECA (lo guardado por el partido) ── */}
        <TabsContent value="biblioteca" className="space-y-6">
          <EntityLibraryPanel
            ref={libraryRef("party", slug)}
            accent={ac}
            title="Biblioteca del partido"
            subtitle="Lo que este partido ha guardado: documentos, propuestas y archivos compartidos."
          />
        </TabsContent>

        {/* ── TAB 8: PROCESO POLÍTICO 4D (PoliGenesis) ── */}
        <TabsContent value="politica-4d" className="space-y-6">
          <ToolSection
            icon={<GitBranch className="h-4 w-4" />}
            title="Proceso Político 4D"
            subtitle="Visualización viva: propuesta → enmiendas → debates → votos → decisión → ejecución"
            accent={ac}
          >
            <div className="h-[50rem] w-full">
              <PartidoPolitica4D slug={slug} proposalIds={data.proposalIds} accent={ac} />
            </div>
          </ToolSection>
        </TabsContent>
      </Tabs>
    </div>
  );
}
