// src/app/(app)/pagina/[slug]/page.tsx
"use client";

import dynamic from "next/dynamic";
import React, { useEffect, useMemo, useState } from "react";
import { AjusteBotsIABoton } from "@/components/agentes-red/ajuste-bots-ia";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
// Carril de pestañas: `SectionTabs` (menú unificado del OS). De Radix solo quedan
// la raíz controlada (`Tabs`) y los paneles (`TabsContent`).
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { SectionTabs } from "@/components/ui/section-tabs";
import { GlassCard } from "@/components/ui/glass-card";
import { EntityHeader } from "@/components/social/entity-header";
// (Ola 1010) Enlace a PoliGenesis para quien gestiona esta página.
import { EnlacePoliGenesis } from "@/components/genesis/enlace-poligenesis";
import { PostCard } from "@/components/social/PostCard";
import { ShareButton } from "@/components/social/SocialActions";
import { GroupRoster } from "@/components/social/group-roster";
import { GovernanceToolkit, hasToolkit, toolkitMeta } from "@/components/social/toolkits";
import { EntityLibraryPanel } from "@/components/library/entity-library-panel";
import { libraryRef } from "@/lib/library/entity-library";
import { eventHref, pageHref, groupHref } from "@/lib/entity-links";
import { usarEspacio } from "@/lib/entidad-espacio/usar-espacio";
import { aPestanasDePagina } from "@/lib/entidad-espacio/pestanas-pagina";
import {
    useOsEntity,
    useOsEvents,
    useOsPosts,
    useOsPostCount,
    useFollow,
    useMembership,
    useEntityOwner,
} from "@/hooks/use-os-entities";
// (Adenda 220) Bienvenida unificada + estados vacíos con acción.
import { EntityWelcome, type WelcomeStep } from "@/components/social/entity-welcome";
import { EmptyState } from "@/components/ui/empty-state";
import { FileText, CalendarPlus, PenSquare, Loader2 } from "lucide-react";
import { EntityEditorDialog } from "@/components/social/entity-editor-dialog";
import type { OsPage } from "@/lib/os-social";
import { UnifiedCalendar } from "@/components/calendar/unified-calendar";
import { CollectionsGrid } from "@/components/profile/collections/collections-grid";
import { samplePages, sampleGroups } from "@/data/sample-entities";
import { listPartidos, listFederativeEntities } from "@/data/sample-governance";
import { useEntityLayout, applyTabLayout, suggestedIntegrations } from "@/lib/entity-layout";
import { rangoDeRol } from "@/lib/entidad-espacio/permisos";
import { EntityLayoutEditor } from "@/components/social/entity-layout-editor";
// Tema por entidad (Mezclador/Catálogo — Adenda Mezclador): aplica el
// themeId/themeMix guardado en entity-layout SOLO mientras se ve esta
// página, y restaura el tema del sistema al salir. No-op sin tema propio.
import { useEntityThemeScope } from "@/lib/design/entity-theme-scope";
import { FreeSectionsBlock } from "@/components/social/free-sections-block";
import { EntityGalleryBlock } from "@/components/social/entity-gallery-block";
import { EntityErrorBoundary } from "@/components/social/entity-error-boundary";
import { GroupEducationPanel } from "@/components/education/group-education-panel";
import { DecisionesSection } from "@/components/governance/decisiones-section";
import { MediationSection } from "@/components/governance/mediation-section";
import {
    Users,
    CalendarDays,
    MapPin,
    ArrowUpRight,
    Info,
    Sparkles,
    UserPlus,
    Plus,
    Check,
    Send,
    Lock,
    Pencil,
    Network,
    Settings2,
} from "lucide-react";

const GOLD = "#E9C46A";
// Pesa y solo hace falta al abrir el inicio del espacio: se carga aparte.
const DemocraciaDelEspacio = dynamic(() => import("@/components/democracia/democracia-del-espacio").then((m) => m.DemocraciaDelEspacio), { ssr: false });


// SES1115Q · El EN VIVO por sesión lo alimenta la presencia (P1-C); hasta entonces sin marca.
const EN_DIRECTO_ESPACIO: Record<string, { directo: boolean; personas: number }> = {};
const SIN_ROLES_ESPACIO: string[] = [];

function onImgError(e: React.SyntheticEvent<HTMLImageElement, Event>) {
    e.currentTarget.style.display = "none";
}

const dateFmt = new Intl.DateTimeFormat("es-ES", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
});

/** Botón Seguir/Unirme conectado a Supabase (os_follows). */
function FollowButton({
    pageSlug,
    accent,
    count,
    isCommunity,
}: {
    pageSlug: string;
    accent: string;
    count: number;
    isCommunity: boolean;
}) {
    const { active, loading, needsAuth, toggle } = useFollow(pageSlug);
    const [hint, setHint] = useState(false);

    const Icon = active ? Check : isCommunity ? Plus : UserPlus;
    const label = active
        ? isCommunity
            ? "Miembro"
            : "Siguiendo"
        : isCommunity
          ? "Unirme"
          : "Seguir";
    const displayCount = count + (active ? 1 : 0);

    const handleClick = async () => {
        const res = await toggle();
        if (res.needsAuth) {
            setHint(true);
            setTimeout(() => setHint(false), 4000);
        }
    };

    return (
        <div className="flex flex-col items-end gap-1">
            <Button
                type="button"
                variant={active ? "outline" : "default"}
                onClick={handleClick}
                disabled={loading}
                className="gap-2 cursor-pointer transition-all"
                style={
                    active
                        ? { borderColor: `${accent}88`, color: accent }
                        : { background: accent, color: "#0b0b12", borderColor: accent }
                }
                aria-pressed={active}
            >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
                <span className="tabular-nums opacity-80">
                    · {displayCount.toLocaleString("es-ES")}
                </span>
            </Button>
            {(hint || (needsAuth && active === false)) && hint && (
                <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                    <Lock className="h-3 w-3" />
                    <Link href="/login" className="underline cursor-pointer" style={{ color: GOLD }}>
                        Inicia sesión para {isCommunity ? "unirte" : "seguir"}
                    </Link>
                </span>
            )}
        </div>
    );
}

/** Composer + feed de publicaciones reales de la página (os_posts). */
function PageFeed({ slug, accent }: { slug: string; accent: string }) {
    // (Ola 224) paginación keyset del feed
    const { posts, loading, needsAuth, publish, cargarMas, hayMas, cargandoMas } = useOsPosts("page", slug);
    const [body, setBody] = useState("");
    const [sending, setSending] = useState(false);
    const [authHint, setAuthHint] = useState(false);

    const handlePublish = async () => {
        if (!body.trim()) return;
        setSending(true);
        const res = await publish(body.trim());
        setSending(false);
        if (res.needsAuth) {
            setAuthHint(true);
        } else if (res.ok) {
            setBody("");
            setAuthHint(false);
        }
    };

    return (
        <div className="space-y-6">
            {/* Composer */}
            <GlassCard className="p-4">
                <Textarea
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder={
                        needsAuth
                            ? "Inicia sesión para publicar en esta página…"
                            : "Comparte algo con esta comunidad…"
                    }
                    className="min-h-[72px] resize-none border-border/50 bg-transparent"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                    {authHint || needsAuth ? (
                        <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                            <Lock className="h-3 w-3" />
                            <Link href="/login" className="underline cursor-pointer" style={{ color: GOLD }}>
                                Inicia sesión para publicar
                            </Link>
                        </span>
                    ) : (
                        <span className="text-[11px] text-muted-foreground">
                            Tu publicación se guardará en la red.
                        </span>
                    )}
                    <Button
                        type="button"
                        onClick={handlePublish}
                        disabled={sending || !body.trim()}
                        className="gap-2 cursor-pointer"
                        style={{ background: accent, color: "#0b0b12" }}
                    >
                        <Send className="h-4 w-4" />
                        Publicar
                    </Button>
                </div>
            </GlassCard>

            {/* (Ola 1025U · U3) Qué bots de IA ves en este página: solo es tuyo, no cambia lo que ven los demás. */}
            <div className="flex justify-end">
                <AjusteBotsIABoton entidad={{ tipo: "pagina", id: slug }} nombreEntidad={slug} />
            </div>

            {loading ? (
                <div className="space-y-6">
                    {[0, 1].map((i) => (
                        <div key={i} className="rounded-2xl border border-border/50 p-4 space-y-3">
                            <div className="flex items-center gap-3">
                                <Skeleton className="h-11 w-11 rounded-full" />
                                <div className="flex-1 space-y-2">
                                    <Skeleton className="h-4 w-1/3" />
                                    <Skeleton className="h-3 w-1/4" />
                                </div>
                            </div>
                            <Skeleton className="h-4 w-full" />
                            <Skeleton className="h-4 w-4/5" />
                        </div>
                    ))}
                </div>
            ) : posts.length === 0 ? (
                <EmptyState
                    icon={FileText}
                    title="Aún no hay publicaciones"
                    description="Sé quien abra la conversación: escribe arriba o crea algo más elaborado en el Lienzo Universal."
                    action={<Button asChild size="sm" variant="outline" className="cursor-pointer gap-1.5"><Link href="/crear"><PenSquare className="h-3.5 w-3.5" /> Abrir el Lienzo</Link></Button>}
                />
            ) : (
                <>
                    {posts.map((post) => <PostCard key={post.id} post={post} />)}
                    {/* (Ola 224) paginación keyset del feed */}
                    {hayMas && (
                        <div className="flex justify-center">
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => void cargarMas()}
                                disabled={cargandoMas}
                                className="gap-2 cursor-pointer"
                            >
                                {cargandoMas && <Loader2 className="h-4 w-4 animate-spin" />}
                                {cargandoMas ? "Cargando…" : "Cargar más publicaciones"}
                            </Button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

export default function PaginaPage() {
    // Límite de error LOCAL (Adenda 76 · G3): mismo endurecimiento que grupo —
    // ningún dato raro de la nube tira la app entera; `notFound()` se re-lanza
    // dentro del boundary, así que una página inexistente sigue dando 404.
    return (
        <EntityErrorBoundary label="página" backHref="/network" backLabel="Volver a la Red">
            <PaginaPageContent />
        </EntityErrorBoundary>
    );
}

function PaginaPageContent() {
    const params = useParams();
    const slug = Array.isArray(params?.slug) ? params.slug[0] : (params?.slug ?? "");
    const slugStr = String(slug);

    const { data: page, loading, usingFallback, refetch } = useOsEntity(slugStr, "page");
    const { data: allEvents } = useOsEvents();
    const { isOwner } = useEntityOwner("page", page?.slug ?? "");
    const [editOpen, setEditOpen] = useState(false);
    const [layoutEditorOpen, setLayoutEditorOpen] = useState(false);

    const events = useMemo(
        () => (page ? allEvents.filter((e) => e.organizerSlug === page.slug) : []),
        [allEvents, page],
    );

    // ── Formato personalizado (entity_state 'layout'): acento/portada, orden y
    // visibilidad de pestañas, secciones libres e integraciones sugeridas.
    const entityRef = useMemo(
        () => (page?.slug ? ({ kind: "page" as const, id: page.slug }) : null),
        [page?.slug],
    );
    const {
        layout, setAccent, setCoverUrl, setTheme, reorderTabs, setTabVisible,
        addSection, updateSection, removeSection, toggleIntegration,
        addGalleryImage, removeGalleryImage,
    } = useEntityLayout(entityRef);

    // Tema propio de la página (si el dueño eligió uno) — scoped: se aplica
    // al montar esta página y se restaura el tema del sistema al salir.
    useEntityThemeScope(layout);

    const pageKind = page?.kind ?? "pagina";
    const pageHasToolkit = hasToolkit(pageKind);
    const accentForTabs = layout.accent || page?.accent || "#E9C46A";
    const suggestions = useMemo(() => suggestedIntegrations(pageHasToolkit), [pageHasToolkit]);
    // (Adenda 220) recuento real de publicaciones para la bienvenida; la pestaña
    // activa se declara ANTES de las pestañas porque la bienvenida navega entre ellas.
    const [activeTab, setActiveTab] = useState("");
    const postCount = useOsPostCount("page", page?.slug);
    // (Adenda 220) `useFollow` se llamaba DENTRO del JSX, después de los returns
    // tempranos (loading/notFound): en el primer render con datos React contaba
    // un hook más que en el anterior («Rendered more hooks than during the
    // previous render») y la página caía al límite de error. Ahora es un hook
    // incondicional arriba, como manda la regla de hooks.
    const followState = useFollow(page?.slug ?? "");
    const effectiveCoverForWelcome = layout.coverUrl || page?.coverUrl || "";

    const baseTabs = useMemo(() => {
        if (!page) return [] as Array<{ id: string; label: string; node: React.ReactNode }>;
        const list: Array<{ id: string; label: string; node: React.ReactNode }> = [];
        // ── (Adenda 220) INICIO: bienvenida unificada, primera pestaña para todos ──
        const welcomeSteps: WelcomeStep[] = isOwner ? [
            { id: "portada", label: "Portada", done: Boolean(effectiveCoverForWelcome), onClick: () => setLayoutEditorOpen(true), hint: "Personalizar" },
            { id: "foto", label: "Foto de la página", done: Boolean(page.avatarUrl), onClick: () => setEditOpen(true), hint: "Editar" },
            { id: "desc", label: "Descripción", done: Boolean(page.description?.trim()), onClick: () => setEditOpen(true), hint: "Editar" },
            { id: "post", label: "Primera publicación", done: (postCount ?? 0) > 0, onClick: () => setActiveTab("posts"), hint: "Publicaciones" },
            { id: "miembros", label: "Primer miembro o seguidor", done: (page.memberCount ?? 0) > 0, onClick: () => setActiveTab("members"), hint: "Miembros" },
        ] : [];
        list.push({
            id: "dashboard",
            label: "Inicio",
            node: (
                <div className="space-y-6">
                    <EntityWelcome
                        kind="page"
                        name={page.name}
                        description={page.description}
                        accent={accentForTabs}
                        isOwner={isOwner}
                        storageKey={`page:${page.slug}`}
                        stats={[
                            { label: page.kind === "comunidad" ? "miembros" : "seguidores", value: page.memberCount ?? null, icon: Users },
                            { label: "publicaciones", value: postCount, icon: FileText },
                            { label: "eventos", value: events.length, icon: CalendarDays },
                        ]}
                        steps={welcomeSteps}
                        actions={
                            <>
                                <Button size="sm" variant="outline" className="cursor-pointer gap-1.5" onClick={() => setActiveTab("posts")} style={{ borderColor: `${accentForTabs}55`, color: accentForTabs }}>
                                    <PenSquare className="h-3.5 w-3.5" /> Publicar aquí
                                </Button>
                                <Button size="sm" variant="outline" className="cursor-pointer gap-1.5" onClick={() => setActiveTab("members")}>
                                    <Users className="h-3.5 w-3.5" /> Ver miembros
                                </Button>
                            </>
                        }
                    />
                    {!usingFallback && <DemocraciaDelEspacio ambito="page" slug={page.slug} accent={accentForTabs} />}
                </div>
            ),
        });
        if (pageHasToolkit) {
            list.push({
                id: "tools",
                label: toolkitMeta(pageKind).toolkitTab,
                node: <GovernanceToolkit kind={page.kind} slug={page.slug} accent={accentForTabs} name={page.name} entityKind="page" />,
            });
        }
        list.push({ id: "posts", label: "Publicaciones", node: <PageFeed slug={page.slug} accent={accentForTabs} /> });
        list.push({ id: "members", label: "Miembros", node: <GroupRoster slug={page.slug} accent={accentForTabs} total={safeMemberCount} /> });
        list.push({
            id: "events",
            label: "Eventos",
            node: events.length === 0 ? (
                <EmptyState
                    icon={CalendarPlus}
                    title="Todavía no hay eventos"
                    description={isOwner ? "Convoca el primer encuentro de esta página y aparecerá aquí y en la Agenda de la red." : "Esta página todavía no organiza eventos próximos."}
                    action={isOwner ? (
                        <Button asChild size="sm" variant="outline" className="cursor-pointer gap-1.5"><Link href="/crear"><CalendarPlus className="h-3.5 w-3.5" /> Convocar evento</Link></Button>
                    ) : undefined}
                />
            ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {events.map((e) => (
                        <Link key={e.id} href={eventHref(e.slug)} className="cursor-pointer">
                            <GlassCard variant="hover" className="flex h-full flex-col overflow-hidden">
                                <div className="relative aspect-video w-full overflow-hidden bg-muted/40">
                                    {e.coverUrl && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img
                                            src={e.coverUrl}
                                            alt={e.title}
                                            loading="lazy"
                                            onError={onImgError}
                                            className="absolute inset-0 h-full w-full object-cover"
                                        />
                                    )}
                                </div>
                                <div className="flex flex-1 flex-col gap-2 p-4">
                                    <h3 className="font-semibold leading-snug">{e.title}</h3>
                                    {e.startsAt && (
                                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                            <CalendarDays className="h-3.5 w-3.5" />
                                            {dateFmt.format(new Date(e.startsAt))}
                                        </p>
                                    )}
                                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <MapPin className="h-3.5 w-3.5" />
                                        <span className="truncate">{e.location}</span>
                                    </p>
                                    <span className="mt-1 flex items-center gap-1 text-xs font-medium" style={{ color: accentForTabs }}>
                                        Ver evento <ArrowUpRight className="h-3.5 w-3.5" />
                                    </span>
                                </div>
                            </GlassCard>
                        </Link>
                    ))}
                </div>
            ),
        });
        list.push({
            id: "agenda",
            label: "Agenda",
            node: <UnifiedCalendar title={`Agenda de ${page.name}`} subtitle="Eventos y actividades organizados por esta página." />,
        });
        list.push({
            id: "conexiones",
            label: "Conexiones",
            node: (
                <GlassCard className="p-[clamp(1rem,3vw,1.75rem)]">
                    <div className="mb-4 flex items-center gap-2" style={{ color: accentForTabs }}>
                        <Network className="h-5 w-5" />
                        <h2 className="font-headline text-lg font-semibold">Entidades conectadas</h2>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {samplePages.slice(0, 3).map((p) => (
                            <Link key={p.id} href={pageHref(p)} className="group cursor-pointer rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-all hover:-translate-y-0.5 hover:border-white/25">
                                <Badge variant="secondary" className="mb-2 text-[10px] capitalize">{p.kind}</Badge>
                                <p className="font-medium leading-snug group-hover:text-primary transition-colors">{p.title}</p>
                                <p className="mt-1 text-xs text-muted-foreground">{p.members.toLocaleString("es-ES")} miembros</p>
                            </Link>
                        ))}
                        {sampleGroups.slice(0, 3).map((g) => (
                            <Link key={g.id} href={groupHref(g)} className="group cursor-pointer rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-all hover:-translate-y-0.5 hover:border-white/25">
                                <Badge variant="secondary" className="mb-2 text-[10px] capitalize">{g.kind}</Badge>
                                <p className="font-medium leading-snug group-hover:text-primary transition-colors">{g.name}</p>
                                <p className="mt-1 text-xs text-muted-foreground">{g.members.toLocaleString("es-ES")} miembros</p>
                            </Link>
                        ))}
                        {listFederativeEntities().slice(0, 2).map((ef) => (
                            <Link key={ef.slug} href={`/entidad/${ef.slug}`} className="group cursor-pointer rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-all hover:-translate-y-0.5 hover:border-white/25">
                                <Badge variant="secondary" className="mb-2 text-[10px]">E.F.</Badge>
                                <p className="font-medium leading-snug group-hover:text-primary transition-colors">{ef.name}</p>
                                <p className="mt-1 text-xs text-muted-foreground">{ef.citizens.toLocaleString("es-ES")} ciudadanos</p>
                            </Link>
                        ))}
                        {listPartidos().slice(0, 2).map((p) => (
                            <Link key={p.slug} href={`/partido/${p.slug}`} className="group cursor-pointer rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-all hover:-translate-y-0.5 hover:border-white/25">
                                <Badge variant="secondary" className="mb-2 text-[10px]">Partido</Badge>
                                <p className="font-medium leading-snug group-hover:text-primary transition-colors">{p.name}</p>
                                <p className="mt-1 text-xs text-muted-foreground">{p.members.toLocaleString("es-ES")} miembros</p>
                            </Link>
                        ))}
                    </div>
                </GlassCard>
            ),
        });
        list.push({
            id: "biblioteca",
            label: "Biblioteca",
            node: (
                <EntityLibraryPanel
                    ref={libraryRef("page", page.slug)}
                    accent={accentForTabs}
                    title={`Biblioteca de ${page.name}`}
                    subtitle="Referencias guardadas por esta página, organizadas en folders propios."
                />
            ),
        });
        list.push({ id: "colecciones", label: "Colecciones", node: <CollectionsGrid /> });
        list.push({
            id: "secciones",
            label: "Secciones",
            node: (
                <FreeSectionsBlock
                    sections={layout.sections}
                    isOwner={isOwner}
                    accent={accentForTabs}
                    onAdd={addSection}
                    onUpdate={updateSection}
                    onRemove={removeSection}
                    emptyHint="Añade bloques de contenido propios para esta página (markdown libre)."
                />
            ),
        });
        if (layout.integrations.educacion) {
            list.push({ id: "integracion-educacion", label: "Educación", node: <GroupEducationPanel slug={page.slug} accent={accentForTabs} entityKind="page" /> });
        }
        if (layout.integrations.gobernanza) {
            list.push({ id: "integracion-gobernanza", label: "Gobernanza", node: <DecisionesSection kind={page.kind} slug={page.slug} accent={accentForTabs} name={page.name} /> });
            // Justicia restaurativa (Círculos de Paz) por página — pestaña propia dentro
            // del ecosistema de gobernanza (Adenda 125). Invariante §6: no punitiva.
            list.push({ id: "integracion-justicia", label: "Justicia restaurativa", node: <MediationSection entityKind="page" slug={page.slug} accent={accentForTabs} name={page.name} /> });
        }
        if (layout.integrations.galeria) {
            list.push({
                id: "integracion-galeria",
                label: "Galería",
                node: (
                    <EntityGalleryBlock
                        images={layout.gallery}
                        isOwner={isOwner}
                        onAdd={addGalleryImage}
                        onRemove={removeGalleryImage}
                        emptyHint="Añade imágenes destacadas de esta página."
                    />
                ),
            });
        }
        return list;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, pageHasToolkit, pageKind, accentForTabs, events, layout.sections, layout.integrations, layout.gallery, isOwner, postCount, effectiveCoverForWelcome, usingFallback]);

    // SES1115Q · Pestañas del espacio (P1-B): leídas de la clave `espacio` y añadidas
    // al final; se referencian, no se duplican. Con error o cargando no se añade nada.
    const refEspacio = useMemo(() => entityRef ?? { kind: "page" as const, id: "" }, [entityRef]);
    const espacio = usarEspacio(refEspacio, { rango: isOwner ? 4 : 0, roles: SIN_ROLES_ESPACIO });
    const pestanasEspacio = useMemo(() => {
        if (espacio.error || espacio.cargando) return [];
        const idsBase = new Set(baseTabs.map((t) => t.id));
        return aPestanasDePagina(
            espacio.pestanas.filter((p) => !idsBase.has(p.id)),
            EN_DIRECTO_ESPACIO,
            (p) => (
                <GlassCard className="p-6 text-center">
                    <p className="font-headline text-lg font-semibold">{p.titulo}</p>
                    <p className="mt-2 text-sm text-muted-foreground">Sesión en vivo de este espacio ({p.tipo}).</p>
                    <Button asChild size="sm" variant="outline" className="mt-4 cursor-pointer gap-1.5">
                        <Link href={`/vivo/${p.sesionId}`}>Abrir la sesión en vivo</Link>
                    </Button>
                </GlassCard>
            ),
        );
    }, [espacio.pestanas, espacio.error, espacio.cargando, baseTabs]);

    const orderedTabs = useMemo(() => {
        const o = applyTabLayout([...baseTabs, ...pestanasEspacio], layout.tabs);
        // (Adenda 220) «Inicio» va primero salvo que el dueño ya lo hubiera
        // recolocado a mano en su layout guardado.
        const i = o.findIndex((t) => t.id === "dashboard");
        if (i > 0 && !layout.tabs.some((t) => t.id === "dashboard")) {
            const [d] = o.splice(i, 1);
            o.unshift(d);
        }
        return o;
    }, [baseTabs, pestanasEspacio, layout.tabs]);
    const visibleTabs = useMemo(() => orderedTabs.filter((t) => t.visible), [orderedTabs]);

    useEffect(() => {
        if (visibleTabs.length === 0) return;
        if (!visibleTabs.some((t) => t.id === activeTab)) setActiveTab(visibleTabs[0].id);
    }, [visibleTabs, activeTab]);

    if (loading) {
        return (
            <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6">
                <Skeleton className="aspect-[3/1] w-full rounded-2xl" />
                <Skeleton className="h-40 w-full rounded-2xl" />
            </div>
        );
    }

    if (!page) notFound();

    const accent = accentForTabs;
    const isCommunity = page.kind === "comunidad";
    const effectiveCover = layout.coverUrl || page.coverUrl;
    // Defensa en profundidad (Adenda 76 · G3): recuento crudo/legacy null/NaN → 0.
    const safeMemberCount =
        typeof page.memberCount === "number" && Number.isFinite(page.memberCount)
            ? page.memberCount
            : 0;

    return (
        <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6">
            {isOwner && !usingFallback && (
                <EntityEditorDialog
                    open={editOpen}
                    onOpenChange={setEditOpen}
                    mode="edit"
                    entity={{ type: "page", data: page as OsPage }}
                    onSaved={() => refetch()}
                />
            )}
            {isOwner && (
                <EntityLayoutEditor
                    open={layoutEditorOpen}
                    onOpenChange={setLayoutEditorOpen}
                    baseAccent={page.accent}
                    tabs={orderedTabs}
                    layout={layout}
                    suggestions={suggestions}
                    onSetAccent={setAccent}
                    onSetCoverUrl={setCoverUrl}
                    onSetTheme={setTheme}
                    onReorderTabs={reorderTabs}
                    onSetTabVisible={setTabVisible}
                    onToggleIntegration={toggleIntegration}
                    entityRef={entityRef ?? undefined}
                />
            )}
            {usingFallback && (
                <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
                    <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
                    <span className="min-w-0">
                        Mostrando datos de ejemplo de esta página. Inicia sesión para ver y editar el contenido real.
                    </span>
                </div>
            )}

            
            <EntityHeader
                entity={{
                    id: page.id,
                    kind: page.kind,
                    slug: page.slug,
                    name: page.name,
                    description: page.description ?? "",
                    coverUrl: effectiveCover ?? "",
                    // (Adenda 220) la foto de la página existía en la tabla pero nunca llegaba a la cabecera.
                    avatarUrl: page.avatarUrl,
                    memberCount: safeMemberCount,
                    accent: accent
                }}
                isOwner={isOwner}
                isCommunity={isCommunity}
                onEdit={() => setEditOpen(true)}
                onCustomize={() => setLayoutEditorOpen(true)}
                followState={followState}
            />

            {/* (Ola 1010) Acceso a PoliGenesis, junto a las acciones de la cabecera. */}
            <div className="flex justify-end">
                <EnlacePoliGenesis slug={slugStr} entidadId={page.id} />
            </div>

            <div className="grid min-w-0 gap-4 sm:gap-6 lg:grid-cols-3">
                <div className={`min-w-0 ${activeTab === 'agenda' ? "lg:col-span-3" : "lg:col-span-2"}`}>
                    <Tabs value={activeTab} onValueChange={setActiveTab}>
                        <SectionTabs
                            className="w-full max-w-full overflow-hidden"
                            items={visibleTabs.map((t) => ({ value: t.id, label: t.label }))}
                            value={activeTab}
                            onValueChange={setActiveTab}
                            ariaLabel={`Secciones de ${page.name}`}
                        />

                        {visibleTabs.map((t) => (
                            <TabsContent key={t.id} value={t.id} className="mt-6 min-w-0 animate-in fade-in-50 duration-500">
                                {t.node}
                            </TabsContent>
                        ))}
                    </Tabs>
                </div>
                {activeTab !== 'agenda' && (
                    <div className="min-w-0 lg:col-span-1 mt-14">
                        <GlassCard className="p-4">
                            <h3 className="font-headline text-lg font-semibold mb-3">Red</h3>
                            <GroupRoster slug={page.slug} accent={accent} total={safeMemberCount} />
                        </GlassCard>
                    </div>
                )}
            </div>

            <p className="text-center text-xs text-muted-foreground">
                <Link href="/network" className="cursor-pointer hover:underline" style={{ color: GOLD }}>
                    ← Volver a la Red
                </Link>
            </p>
        </div>
    );
}
