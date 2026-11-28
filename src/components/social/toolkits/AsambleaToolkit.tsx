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
// Carril de pestañas: `SectionTabs` (menú unificado del OS) — scroll-x real en
// móvil. De Radix quedan la raíz controlada y los paneles. (Adenda 68 §C)
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { SectionTabs, type SectionTabItem } from "@/components/ui/section-tabs";
import { Separator } from "@/components/ui/separator";
import { DecisionesSection } from "@/components/governance/decisiones-section";
import { MediationSection } from "@/components/governance/mediation-section";
import { getAssembly, type AssemblyData } from "@/data/sample-governance";
import Politica4D from "@/components/ramas4d/plantillas/politica-4d";
import {
  Vote,
  ListChecks,
  Gavel,
  ScrollText,
  Clock,
  Users,
  CalendarDays,
  FileText,
  Network,
  CheckCircle2,
  Landmark,
  Scale,
  GitBranch,
  Layers,
} from "lucide-react";

const TABS: SectionTabItem[] = [
  { value: "agenda", label: "Orden del día", icon: Clock },
  { value: "mociones", label: "Mociones", icon: Gavel },
  { value: "actas", label: "Actas", icon: ScrollText },
  { value: "red", label: "Red", icon: Network },
  { value: "decisiones", label: "Decisiones", icon: Landmark },
  { value: "justicia", label: "Justicia", icon: Scale },
  { value: "politica-4d", label: "Proceso 4D", icon: GitBranch },
];

function humanizeSlug(slug: string): string {
  return slug
    .split("-")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export function AsambleaToolkit({
  slug,
  accent,
  name,
}: {
  slug: string;
  accent?: string;
  name?: string;
}) {
  const data = getAssembly(slug);
  const ac = accent ?? "#FFBF00";
  // `Tabs` controlado: lo exige el carril externo (`SectionTabs`).
  const [tab, setTab] = useState("agenda");

  // Acciones por defecto de la entidad (Adenda 63 §8).
  const quickActions = (
    <EntityQuickActions
      slug={slug}
      name={name ?? data?.name}
      accent={ac}
      entityKind="group"
      entityHref={`/grupo/${slug}`}
      memberCount={data?.members}
      membersLabel="participantes"
    />
  );

  if (!data) {
    return (
      <div>
        {quickActions}
        <EmptyHint>
          Aún no hay información de esta asamblea. Crea su primera sesión, orden del día y mociones para empezar.
        </EmptyHint>
      </div>
    );
  }

  const quorumReached = data.quorum.reached >= data.quorum.total * 0.5;
  const quorumLabel = quorumReached ? "Quórum alcanzado" : "Quórum pendiente";

  return (
    <div className="flex flex-col gap-6">
      {quickActions}
      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs
          items={TABS}
          value={tab}
          onValueChange={setTab}
          size="sm"
          ariaLabel="Herramientas de la asamblea"
        />

        {/* ── TAB: AGENDA ─────────────────────────────────────────────────── */}
        <TabsContent value="agenda" className="mt-4 space-y-4">
          <StatGrid cols={3}>
            <StatTile
              icon={<Users className="w-4 h-4" />}
              label="Miembros"
              value={String(data.members)}
              accent={ac}
            />
            <StatTile
              icon={<CheckCircle2 className="w-4 h-4" />}
              label="Quórum"
              value={`${data.quorum.reached}/${data.quorum.total}`}
              accent={ac}
            />
            <StatTile
              icon={<Vote className="w-4 h-4" />}
              label="Estado"
              value={quorumLabel}
              hint={quorumReached ? "Sesión válida" : "Se requiere más asistencia"}
              accent={quorumReached ? ac : "#DC143C"}
            />
          </StatGrid>

          <ToolSection
            icon={<Clock className="w-4 h-4" />}
            title="Orden del día"
            subtitle={data.nextSession}
            accent={ac}
          >
            <Timeline entries={data.agenda} accent={ac} />
          </ToolSection>
        </TabsContent>

        {/* ── TAB: MOCIONES ───────────────────────────────────────────────── */}
        <TabsContent value="mociones" className="mt-4">
          {data.motions.length === 0 ? (
            <EmptyHint>No hay mociones registradas para esta asamblea.</EmptyHint>
          ) : (
            <div className="space-y-6">
              {data.motions.map((motion, i) => (
                <ToolSection
                  key={i}
                  icon={<Gavel className="w-4 h-4" />}
                  title={motion.title}
                  accent={ac}
                  action={<Chip accent={ac}>{motion.status}</Chip>}
                >
                  <VoteBar
                    options={motion.votes}
                    quorum={data.quorum}
                    accent={ac}
                  />
                  {(motion.status === "Votación Activa" || motion.status === "Debate") && (
                    <div className="mt-4">
                      <MiniVote
                        question="Emite tu voto soberano"
                        options={motion.votes.map((v) => v.name)}
                        baseCounts={motion.votes.map((v) => v.votes)}
                        ballotKey={`motion:${data.slug}#${i}`}
                        ballotType="motion"
                        accent={ac}
                      />
                    </div>
                  )}
                </ToolSection>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── TAB: ACTAS ──────────────────────────────────────────────────── */}
        <TabsContent value="actas" className="mt-4">
          <ToolSection
            icon={<ScrollText className="w-4 h-4" />}
            title="Actas y acuerdos"
            subtitle="Registro histórico de sesiones y resoluciones vinculantes"
            accent={ac}
          >
            {data.minutes.length === 0 ? (
              <EmptyHint>Aún no se han registrado actas para esta asamblea.</EmptyHint>
            ) : (
              <div className="space-y-3">
                {data.minutes.map((minute, i) => (
                  <GlassCard key={i} className="p-4">
                    <div className="flex items-start gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                          <Chip accent={ac}>{minute.date}</Chip>
                        </div>
                        <p className="font-medium text-sm leading-snug mb-1">
                          {minute.title}
                        </p>
                        <p className="text-muted-foreground text-sm leading-relaxed">
                          {minute.resolution}
                        </p>
                      </div>
                    </div>
                  </GlassCard>
                ))}
              </div>
            )}
          </ToolSection>
        </TabsContent>

        {/* ── TAB: RED ────────────────────────────────────────────────────── */}
        <TabsContent value="red" className="mt-4">
          <ToolSection
            icon={<Network className="w-4 h-4" />}
            title="Conexiones"
            subtitle="Iniciativas legislativas y eventos vinculados a esta asamblea"
            accent={ac}
          >
            {data.proposalIds.length === 0 && data.eventSlugs.length === 0 ? (
              <EmptyHint>
                Esta asamblea aún no tiene conexiones registradas con propuestas o eventos.
              </EmptyHint>
            ) : (
              <div className="space-y-3">
                {data.proposalIds.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                      Iniciativas legislativas
                    </p>
                    {data.proposalIds.map((id) => (
                      <LinkCard
                        key={id}
                        href="/network/politics"
                        icon={<FileText className="w-4 h-4" />}
                        title="Iniciativa vinculada"
                        subtitle={id}
                        accent={ac}
                        external={false}
                      />
                    ))}
                  </div>
                )}

                {data.proposalIds.length > 0 && data.eventSlugs.length > 0 && (
                  <Separator className="my-2" />
                )}

                {data.eventSlugs.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-2">
                      Eventos relacionados
                    </p>
                    {data.eventSlugs.map((s) => (
                      <LinkCard
                        key={s}
                        href={`/evento/${s}`}
                        icon={<CalendarDays className="w-4 h-4" />}
                        title={humanizeSlug(s)}
                        subtitle={`/evento/${s}`}
                        accent={ac}
                        external={false}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </ToolSection>
        </TabsContent>

        {/* ── TAB: DECISIONES (motor de gobernanza real de la asamblea) ── */}
        <TabsContent value="decisiones" className="mt-4">
          <DecisionesSection kind="asamblea" slug={slug} accent={ac} name={name ?? data.name} />
        </TabsContent>

        {/* ── TAB: JUSTICIA restaurativa (Círculos de Paz) — Adenda 125.
            La asamblea mapea al ámbito "community" del entity_state de mediación.
            Invariante §6: mediación no punitiva, sin castigos ni bloqueos. ── */}
        <TabsContent value="justicia" className="mt-4">
          <MediationSection entityKind="community" slug={slug} accent={ac} name={name ?? data.name} />
        </TabsContent>

        {/* ── TAB: PROCESO POLÍTICO 4D (PoliGenesis) ── */}
        <TabsContent value="politica-4d" className="mt-4">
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
