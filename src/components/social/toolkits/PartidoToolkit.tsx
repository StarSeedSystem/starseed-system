"use client";

import Link from "next/link";
import React, { useState } from "react";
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
import Politica4D from "@/components/ramas4d/plantillas/politica-4d";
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
              <Politica4D className="h-full w-full" />
            </div>
          </ToolSection>
        </TabsContent>
      </Tabs>
    </div>
  );
}
