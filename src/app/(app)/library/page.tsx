"use client";

// Evita el bailout de prerender estatico por useSearchParams (build de Vercel).
export const dynamic = "force-dynamic";

// ══════════════════════════════════════════════════════════════════
// Biblioteca — TIENDA VIVA del OS (estilo Cydia) + colección de siempre
// ------------------------------------------------------------------
// Desde aquí se instala CUALQUIER COSA directamente al sistema: repos
// (fuentes de paquetes), apps, widgets, páginas, publicaciones, pizarras,
// investigaciones, proyectos, diseños/temas, animaciones, funciones/skills
// y FUENTES DE IA por contexto. Todo open source y gratis-primero.
//
// Pestañas de nivel superior:
//   • Destacado    → paquetes curados + catálogo completo instalable.
//   • Categorías   → grid por tipo de paquete (12 kinds) con contadores.
//   • Repos        → fuentes de paquetes (núcleo + añadidas por URL).
//   • Mi colección → TODO lo que la Biblioteca era antes, intacto:
//                    Explorar · Mi Biblioteca · Fuentes · Actualizaciones
//                    (catálogo unificado, intercambio, conocimiento,
//                    archivos, fuentes conectadas y updates inteligentes).
//   • Instalado    → registro real de paquetes con desinstalación.
//
// El motor de paquetes vive en src/lib/library/packages.ts (efectos REALES:
// activa fuentes IA en Astraura, clases de material/animación, skills,
// rutas del OS). La UI de tienda en components/library/package-store.tsx.
//
// Al TOPE: franja de descarga de la ÚLTIMA versión de StarSeed OS con
// «Información y versiones» rica. Compat de enlaces antiguos:
// ?tab=explorar|personal|
// fuentes|updates aterrizan dentro de «Mi colección»; ?tab=store|tienda
// aterrizan en Destacado (la tienda vuelve, ahora de verdad).
//
// Aditivo/defensivo: se conserva TODA la data existente; localStorage y
// Supabase van guardados; estética glass, responsive, español.
// ══════════════════════════════════════════════════════════════════

import { useState, useEffect, useMemo, useRef, useCallback, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { PuertaSesion } from "@/components/auth/puerta-sesion";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  File as FileIcon,
  Folder,
  MoreVertical,
  Search,
  Upload,
  LayoutGrid,
  List as ListIcon,
  ChevronRight,
  HardDrive,
  Globe,
  Lock,
  Cpu,
  Book,
  Lightbulb,
  Plus,
  ArrowLeft,
  BookOpen,
  GraduationCap,
  FileText,
  Users,
  Star,
  Heart,
  ArrowUpDown,
  X,
  ExternalLink,
  Package,
  Send,
  PenSquare,
  LayoutTemplate,
  Trash2,
  Bookmark,
  Compass,
  BookMarked,
  RefreshCw,
  Server,
  Store,
  Shapes,
  GitBranch,
  PackageCheck,
  Palette,
  Landmark,
  Sprout,
   CalendarDays,
   Loader2,
   Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StarSeedKnowledgePanel } from "@/components/library/StarSeedKnowledgePanel";
import { ModelosIaPanel } from "@/components/library/modelos-ia-panel"; // MOD1110A
import { Brain as IconoModelosIa } from "lucide-react"; // MOD1110A
import { DesignAssetsPanel } from "@/components/library/DesignAssetsPanel";
import { LibrarySourcesPanel } from "@/components/library/library-sources-panel";
import { LibraryStorageSelector } from "@/components/library/library-storage-selector";
import { LibraryStorePanel } from "@/components/library/library-store-panel";
import { LibraryUpdatesPanel } from "@/components/library/library-updates-panel";
import { AppFilePage, type LibraryDetailItem } from "@/components/library/app-file-page";
import { LibraryCatalog, starseedAppToDetail } from "@/components/library/library-catalog";
import { FranjaDescargaOs } from "@/components/library/franja-descarga-os";
import { VersionesOs } from "@/components/library/versiones-os";
import { SimboloStarSeed } from "@/components/library/simbolo-starseed";
import { InstalledServicesPanel } from "@/components/library/installed-services-panel";
// ── Tienda viva de paquetes (estilo Cydia) — motor en lib/library/packages ──
import { PackageStore, type StoreSection } from "@/components/library/package-store";
// ── Sección de INSTALACIÓN OFICIAL (OS + compañero de Aurora + modelos locales) ──
import { InstallOfficialSection } from "@/components/library/install-official-section";
import { STARSEED_APP_LISTINGS } from "@/data/starseed-apps-listings";
import { articles, courses, files } from "@/lib/data";
import { samplePages } from "@/data/sample-entities";
import { ReferenciasPanel } from '@/components/library/referencias/referencias-panel';
import { CapasCuentaPanel } from '@/components/library/capas-cuenta-panel';
import { createClient } from '@/utils/supabase/client';
import type { CapaCuenta } from '@/lib/library/capas-cuenta';
import { punterosIniciales, estadoCapaCargando, estadoCapaLista, estadoCapaSinNodo } from '@/lib/library/capas-cuenta';

// ── Interconexión aditiva (Módulo 8) ──
import { useSavedLibrary, type SavedResource } from "@/lib/library-store";
import {
  ACCION_ABRIR_EN_CLAUDE,
  esEnlaceArtefacto,
  paqueteDeArtefacto,
} from "@/lib/integrations/claude-artefactos";
// Solo URLs http(s)/internas en aperturas: bloquea javascript: y data:
import { safeHttpUrl } from "@/lib/library/url-utils";
import { emitAttach, openComposer } from "@/lib/share/bridge";
import { FilePreview, type FileLike } from "@/components/files/file-preview";
import { toast } from "sonner";

// ── Biblioteca por entidad (Adenda 64): área NUEVA y separada de la Librería.
// Conmutador superior "Librería | Biblioteca" — ver architecture/libreria-biblioteca-sync.md
import { EntityLibraryPanel } from "@/components/library/entity-library-panel";
import {
  useMyLibraryDestinations,
  useEntityLibrary,
  libraryRef,
  type LibraryDestination,
  type SavedItemType,
} from "@/lib/library/entity-library";
// ── Archivos REALES del OS (bucket `os-files` + tabla os_files, Adenda 63 §4) ──
import {
  uploadFile,
  listMyFiles,
  listPublicFiles,
  subscribeMyFiles,
  humanFileSize,
  type OsFile,
} from "@/lib/files/os-files";
import { onTableChange } from "@/lib/realtime/realtime";
// Cerebros de contexto por biblioteca de perfil (Adenda 65 · SOP §12)
import { LibraryBrainsPopover } from "@/components/library/library-brains-popover";
// ── Catálogo público de la Librería — sección "Comunidad" (Adenda 64 §7) ──
import { PublicCatalogSection } from "@/components/library/finder/public-catalog-section";
// ── Explorar por temas y categorías (Adenda 66 §5) ──
import { LibraryTopicsExplorer } from "@/components/library/topics-explorer";
// ── Pestaña "Diseños" (Adenda 72 C1): archivos .ssdesign.json del sistema/red/biblioteca ──
import { DesignsLibraryPanel } from "@/components/library/designs-library-panel";

// --- Types ---

type ViewMode = "GRID" | "LIST";
type AssetType = "FILE" | "FOLDER" | "LIBRARY" | "PROGRAM" | "PAGE" | "CONCEPT";
type ResourceType = "todos" | "articulos" | "cursos" | "documentos" | "comunidades";
type SortMode = "recientes" | "valorados" | "populares";
/** Pestañas de nivel superior (la tienda viva + la colección de siempre). */
type LibraryTab = "instalar-starseed" | "destacado" | "categorias" | "repos" | "comunidad" | "coleccion" | "disenos" | "referencias" | "instalado" | "modelos-ia"; // MOD1110A: «modelos-ia»
/** Pestañas internas de «Mi colección» (la Biblioteca anterior, intacta). */
type CollectionTab = "explorar" | "personal" | "fuentes" | "updates";

interface AssetItem {
  id: string;
  parentId: string | null;
  name: string;
  type: AssetType;
  subType?: string;
  size?: string;
  modified: string;
  preview?: string;
  mode: "GLOBAL" | "PERSONAL";
  aiTags: string[];
  author?: string;
  /** Enlace real para abrir el recurso (URL de storage o ruta interna del OS). */
  href?: string;
}

// ── Datos REALES (Adenda 63 §4): los mocks del explorador fueron sustituidos
// por (a) la biblioteca por entidad del usuario (entity-library, con realtime)
// y (b) los archivos reales del bucket `os-files`. Ver FileSystemExplorer. ──

/** Mapea el tipo de un ítem de la biblioteca al tipo visual del explorador. */
function libraryTypeToAssetType(t: SavedItemType): AssetType {
  switch (t) {
    case "package":
    case "repo":
      return "PROGRAM";
    case "page":
    case "route":
    case "external":
    case "bookmark":
      return "PAGE";
    case "post":
    case "alias":
    case "branch":
      return "CONCEPT";
    default:
      return "FILE";
  }
}

/** Fecha corta legible en español ("11 jul 2026"); tolerante a ISO inválido. */
function shortDate(iso?: string): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

/** Subtipo legible desde un MIME ("application/pdf" → "PDF"). */
function mimeSubType(mime?: string | null): string | undefined {
  if (!mime) return undefined;
  const part = mime.split("/")[1];
  return part ? part.toUpperCase().slice(0, 12) : undefined;
}

interface BreadcrumbItem {
  id: string | null;
  name: string;
}

// ── Unified Resource type ──
interface UnifiedResource {
  id: string;
  kind: ResourceType;
  title: string;
  author?: string;
  description?: string;
  tags: string[];
  href: string;
  rating?: number;
  likes?: number;
  members?: number;
  modified?: string;
  status?: string;
}

// ── Tipado LOCAL de las colecciones de @/lib/data ──
// Hoy `articles/courses/files` son arrays vacíos (inferidos como never[]),
// lo que rompía el acceso a propiedades. Les damos forma estable aquí sin
// tocar lib/data: si algún día traen datos, esta forma es la esperada.
interface KnownArticle {
  id: string;
  title: string;
  author?: string;
  excerpt?: string;
  tags?: string[];
  href?: string;
  rating?: number;
  likes?: number;
}
interface KnownCourse {
  id: string;
  title: string;
  description?: string;
  tags?: string[];
  href?: string;
}
interface KnownFile {
  id: string | number;
  name: string;
  type?: string;
  date?: string;
}

const KNOWN_ARTICLES = articles as unknown as KnownArticle[];
const KNOWN_COURSES = courses as unknown as KnownCourse[];
const KNOWN_FILES = files as unknown as KnownFile[];

function buildUnifiedResources(): UnifiedResource[] {
  const result: UnifiedResource[] = [];

  for (const a of KNOWN_ARTICLES) {
    result.push({
      id: a.id,
      kind: "articulos",
      title: a.title,
      author: a.author,
      description: a.excerpt,
      tags: a.tags ?? [],
      href: a.href ?? "#",
      rating: a.rating,
      likes: a.likes,
      modified: "reciente",
    });
  }
  for (const c of KNOWN_COURSES) {
    result.push({
      id: c.id,
      kind: "cursos",
      title: c.title,
      description: c.description,
      tags: c.tags ?? [],
      href: c.href ?? "#",
      modified: "reciente",
    });
  }
  for (const f of KNOWN_FILES) {
    result.push({
      id: String(f.id),
      kind: "documentos",
      title: f.name,
      tags: f.type ? [f.type] : [],
      href: "#",
      modified: f.date,
    });
  }
  for (const p of samplePages) {
    result.push({
      id: p.id,
      kind: "comunidades",
      title: p.title,
      description: p.description,
      tags: p.tags,
      href: `/pagina/${p.id}`,
      members: p.members,
      status: p.status,
      modified: "reciente",
    });
  }
  return result;
}

const ALL_RESOURCES = buildUnifiedResources();

// ── Config per kind ──
const KIND_CONFIG: Record<ResourceType, { label: string; color: string; icon: React.ReactNode }> = {
  todos: { label: "Todos", color: "bg-white/10 text-white border-white/20", icon: <Book className="w-3 h-3" /> },
  articulos: { label: "Artículos", color: "bg-blue-500/15 text-blue-300 border-blue-500/30", icon: <BookOpen className="w-3 h-3" /> },
  cursos: { label: "Cursos", color: "bg-amber-500/15 text-amber-300 border-amber-500/30", icon: <GraduationCap className="w-3 h-3" /> },
  documentos: { label: "Documentos", color: "bg-violet-500/15 text-violet-300 border-violet-500/30", icon: <FileText className="w-3 h-3" /> },
  comunidades: { label: "Comunidades", color: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", icon: <Users className="w-3 h-3" /> },
};

function KindBadge({ kind }: { kind: ResourceType }) {
  const cfg = KIND_CONFIG[kind];
  return (
    <span className={cn("inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full border", cfg.color)}>
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

function StarRating({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5 text-amber-400 text-xs">
      <Star className="w-3 h-3 fill-amber-400" />
      {rating.toFixed(1)}
    </span>
  );
}

/** Convierte un recurso unificado en la ficha tipo App Store. */
function resourceToDetail(r: UnifiedResource): LibraryDetailItem {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.kind,
    categoryLabel: KIND_CONFIG[r.kind].label,
    author: r.author,
    rating: r.rating,
    tags: r.tags,
    fileKind: r.kind,
    sourceLabel: "Librería StarSeed",
    openUrl: r.href && r.href !== "#" ? r.href : undefined,
    sourceUrl: r.href && r.href.startsWith("http") ? r.href : undefined,
    origin: "saved",
  };
}

function ResourceCard({
  resource,
  view,
  onOpenDetail,
}: {
  resource: UnifiedResource;
  view: ViewMode;
  onOpenDetail: (item: LibraryDetailItem) => void;
}) {
  const openDetail = (e: React.MouseEvent) => {
    e.preventDefault();
    onOpenDetail(resourceToDetail(resource));
  };

  if (view === "LIST") {
    return (
      <button
        onClick={openDetail}
        className="group flex w-full items-center gap-4 px-4 py-3 border-b border-white/5 hover:bg-white/5 transition-colors cursor-pointer text-left"
      >
        <div className="shrink-0">{KIND_CONFIG[resource.kind].icon}</div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-gray-200 group-hover:text-primary transition-colors truncate">{resource.title}</p>
          {resource.author && <p className="text-xs text-muted-foreground">{resource.author}</p>}
        </div>
        <KindBadge kind={resource.kind} />
        <div className="hidden md:flex items-center gap-3 text-xs text-muted-foreground">
          {resource.rating !== undefined && <StarRating rating={resource.rating} />}
          {resource.likes !== undefined && (
            <span className="flex items-center gap-0.5">
              <Heart className="w-3 h-3" />
              {resource.likes}
            </span>
          )}
          {resource.members !== undefined && (
            <span className="flex items-center gap-0.5">
              <Users className="w-3 h-3" />
              {resource.members.toLocaleString()}
            </span>
          )}
        </div>
        <ExternalLink className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
      </button>
    );
  }

  return (
    <button onClick={openDetail} className="group cursor-pointer block text-left w-full">
      <GlassCard
        variant="hover"
        className="h-full p-0 flex flex-col border-white/5 bg-gradient-to-br from-white/5 to-transparent hover:border-primary/40 hover:scale-[1.02] transition-all duration-200"
      >
        <div className="p-4 flex flex-col gap-3 flex-1">
          <div className="flex items-start justify-between gap-2">
            <KindBadge kind={resource.kind} />
            {resource.status && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-white/10 text-muted-foreground border border-white/10 shrink-0">{resource.status}</span>
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-100 group-hover:text-primary transition-colors leading-tight line-clamp-2">{resource.title}</p>
            {resource.author && <p className="text-[11px] text-muted-foreground mt-0.5">{resource.author}</p>}
          </div>
          {resource.description && <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">{resource.description}</p>}
          <div className="flex gap-1 flex-wrap mt-auto pt-1">
            {resource.tags.slice(0, 3).map((t) => (
              <span key={t} className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-muted-foreground">
                #{t}
              </span>
            ))}
          </div>
        </div>
        <div className="px-4 pb-3 flex items-center justify-between border-t border-white/5 pt-2">
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            {resource.rating !== undefined && <StarRating rating={resource.rating} />}
            {resource.likes !== undefined && (
              <span className="flex items-center gap-0.5">
                <Heart className="w-3 h-3" />
                {resource.likes}
              </span>
            )}
            {resource.members !== undefined && (
              <span className="flex items-center gap-0.5">
                <Users className="w-3 h-3" />
                {resource.members.toLocaleString()}
              </span>
            )}
          </div>
          <ExternalLink className="w-3 h-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
        </div>
      </GlassCard>
    </button>
  );
}

// ══════════════════════════════════════════════════════════════════
// MIS RECURSOS GUARDADOS — interconexión aditiva (Módulo 8)
// Lo que se instala desde Explorar (apps, cursores, gestos, comandos,
// recursos del intercambio…) aterriza aquí.
// ══════════════════════════════════════════════════════════════════

const SAVED_KIND_LABEL: Record<string, string> = {
  articulos: "Artículo",
  cursos: "Curso",
  documentos: "Documento",
  comunidades: "Comunidad",
  archivo: "Archivo",
  app: "App",
  diseno: "Diseño",
  pagina: "Página",
  ego: "Ego de Aurora",
  cursor: "Cursor",
  gesto: "Gesto táctil",
  comando: "Lista de comandos",
  layout: "Layout",
  widget: "Widget",
  servicio: "Servicio / Integración",
  "artefacto-claude": "Artefacto de Claude",
};

function savedKindLabel(kind: string): string {
  return SAVED_KIND_LABEL[kind] ?? (kind ? kind.charAt(0).toUpperCase() + kind.slice(1) : "Recurso");
}

function buildShareRef(r: SavedResource): string {
  if (r.url && r.url.trim() && r.url !== "#") return r.url;
  if (typeof window !== "undefined") {
    return `${window.location.origin}/library?ref=${encodeURIComponent(r.id)}`;
  }
  return `starseed://library/${r.id}`;
}

function SavedResourceCard({
  resource,
  onRemove,
}: {
  resource: SavedResource;
  onRemove: (id: string) => void;
}) {
  const title = resource.title || "Recurso";
  // URLs no seguras (javascript:, data:…) se tratan como si no existieran:
  // no se previsualizan, no se adjuntan y no se abren al hacer clic.
  const url = safeHttpUrl(resource.url && resource.url !== "#" ? resource.url : undefined);

  const handleUseInCanvas = () => {
    emitAttach({ kind: "file", url, title });
    toast.success("Enviado al lienzo", { description: `«${title}» se adjuntará a la pizarra abierta.` });
  };

  const handleAttachToPost = () => {
    openComposer({ type: "archivo", content: { url, title } });
    toast.success("Compositor abierto", { description: `«${title}» listo para tu publicación.` });
  };

  const handleSendToMessage = async () => {
    const ref = buildShareRef(resource);
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(ref);
        toast.success("Referencia copiada", { description: "Pégala en un mensaje para compartir este recurso." });
      } else {
        toast.message("Referencia del recurso", { description: ref });
      }
    } catch {
      toast.message("Referencia del recurso", { description: ref });
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("starseed:share-to-message", {
          detail: { id: resource.id, title, url, ref, kind: resource.kind },
        }),
      );
    }
  };

  return (
    <GlassCard
      variant="hover"
      intensity="low"
      className="group flex flex-col gap-3 p-4 border-white/5 bg-gradient-to-br from-white/5 to-transparent"
    >
      <div className="flex items-start gap-3 min-w-0">
        <div className="p-2.5 rounded-xl bg-white/5 shrink-0">
          <Bookmark className="w-6 h-6 text-indigo-300/90" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-100 truncate">{title}</p>
          <p className="text-[11px] text-muted-foreground">
            {savedKindLabel(resource.kind)}
            {resource.origin ? ` · ${resource.origin}` : ""}
          </p>
        </div>
        <button
          onClick={() => onRemove(resource.id)}
          className="flex items-center justify-center h-10 w-10 -m-1.5 rounded-full text-muted-foreground hover:text-rose-300 hover:bg-rose-500/10 transition-colors cursor-pointer sm:opacity-0 sm:group-hover:opacity-100 shrink-0"
          aria-label="Quitar de guardados"
          title="Quitar de guardados"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {url && <FilePreview file={{ url, name: title, type: resource.kind } as FileLike} context="library" actions={false} compact />}

      {resource.content && (
        <p className="line-clamp-4 whitespace-pre-wrap text-xs leading-relaxed text-gray-300">{resource.content}</p>
      )}

      <div className="flex flex-wrap items-center gap-2 mt-auto">
        <Button size="sm" className="gap-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer" onClick={handleUseInCanvas}>
          <LayoutTemplate className="w-3.5 h-3.5" /> Usar en lienzo
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5 text-xs border-white/15 hover:bg-white/10 cursor-pointer" onClick={handleAttachToPost}>
          <PenSquare className="w-3.5 h-3.5" /> Adjuntar a publicación
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5 text-xs border-white/15 hover:bg-white/10 cursor-pointer" onClick={handleSendToMessage}>
          <Send className="w-3.5 h-3.5" /> Enviar a mensaje
        </Button>
        {url && (
          <Button size="sm" variant="ghost" className="gap-1.5 text-xs text-muted-foreground hover:text-white cursor-pointer" asChild>
            <Link href={url}>
              <ExternalLink className="w-3.5 h-3.5" />
              {resource.kind === "artefacto-claude" ? ACCION_ABRIR_EN_CLAUDE : "Abrir"}
            </Link>
          </Button>
        )}
      </div>
    </GlassCard>
  );
}

type EntradaGuardada = {
  id?: string;
  kind: string;
  title: string;
  url?: string;
  origin?: string;
};

function ClaudeArtifactForm({ onSave }: { onSave: (r: EntradaGuardada) => void }) {
  const [url, setUrl] = useState("");
  const [titulo, setTitulo] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const listo = esEnlaceArtefacto(url);

  const guardar = () => {
    const pkg = paqueteDeArtefacto(url, titulo);
    if (!pkg) {
      setAviso("Pega un enlace https://claude.ai/artifact/<id> o https://claude.ai/code/artifact/<uuid>.");
      return;
    }
    const externalUrl = typeof pkg.payload.externalUrl === "string" ? pkg.payload.externalUrl : "";
    onSave({ id: pkg.id, kind: "artefacto-claude", title: pkg.name, url: externalUrl, origin: "claude.ai" });
    setUrl("");
    setTitulo("");
    setAviso(`«${pkg.name}» guardado. ${ACCION_ABRIR_EN_CLAUDE} desde su tarjeta.`);
  };

  return (
    <section className="rounded-2xl border border-cyan-400/20 bg-cyan-500/[0.04] p-3">
      <div className="flex items-start gap-2">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-cyan-300" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-cyan-100">Artefactos de Claude</h3>
          <p className="text-[11px] text-muted-foreground">
            Guarda un enlace de claude.ai como paquete de Biblioteca: queda el enlace y se abre con
            «{ACCION_ABRIR_EN_CLAUDE}»; no se ejecuta aquí.
          </p>
        </div>
      </div>
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://claude.ai/artifact/…"
          aria-label="URL del artefacto de Claude"
          className="flex-1 border-white/10 bg-black/30 text-xs focus-visible:ring-cyan-500/40"
        />
        <Input
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          placeholder="Título (opcional)"
          aria-label="Título del artefacto de Claude"
          className="border-white/10 bg-black/30 text-xs focus-visible:ring-cyan-500/40"
        />
        <Button
          type="button"
          onClick={guardar}
          disabled={!url.trim()}
          className="cursor-pointer gap-2 bg-cyan-600 font-semibold text-white hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-4 w-4" /> Guardar
        </Button>
      </div>
      {url.trim() && !listo ? (
        <p className="mt-1 text-[11px] text-amber-200">Solo enlaces de artefacto de claude.ai.</p>
      ) : null}
      {aviso ? (
        <p role="status" className="mt-1 text-[11px] text-emerald-200">
          {aviso}
        </p>
      ) : null}
    </section>
  );
}

function SavedResourcesPanel({ onGoExplore }: { onGoExplore: () => void }) {
  const { items, remove, save } = useSavedLibrary();

  return (
    <section className="flex flex-col gap-4 w-full">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-500/15 border border-indigo-500/20">
            <Bookmark className="w-5 h-5 text-indigo-300" />
          </div>
          <div>
            <h2 className="text-[clamp(1.25rem,2.5vw,1.75rem)] font-bold font-headline text-indigo-200">Mis recursos guardados</h2>
            <p className="text-xs text-muted-foreground max-w-2xl">
              Tus recursos soberanos (guardados o instalados desde Explorar). Invócalos en un lienzo,
              adjúntalos a una publicación o envíalos por mensaje.
            </p>
          </div>
        </div>
        <Button variant="outline" className="gap-2 border-indigo-500/30 text-indigo-200 hover:bg-indigo-500/10 cursor-pointer shrink-0" onClick={onGoExplore}>
          <Compass className="w-4 h-4" /> Explorar la Librería
        </Button>
      </div>

      <ClaudeArtifactForm onSave={(r) => save(r)} />

      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
          <Bookmark className="w-10 h-10 mb-3 opacity-25" />
          <p className="text-sm">Aún no has guardado recursos.</p>
          <p className="text-xs mt-1">Guarda o instala desde Explorar (apps, cursores, gestos, comandos…): aterrizarán aquí.</p>
          <Button variant="outline" size="sm" className="mt-4 gap-2 border-indigo-500/30 text-indigo-200 hover:bg-indigo-500/10 cursor-pointer" onClick={onGoExplore}>
            <Compass className="w-3.5 h-3.5" /> Ir a Explorar
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,20rem),1fr))] gap-3">
          {items.map((r) => (
            <SavedResourceCard key={r.id} resource={r} onRemove={remove} />
          ))}
        </div>
      )}
    </section>
  );
}

// ══════════════════════════════════════════════════════════════════
// Explorador de archivos (compartido entre "Explorar" y "Mi Biblioteca")
// ------------------------------------------------------------------
// DATOS REALES (Adenda 63 §4, fuera los mocks):
//   · PERSONAL → biblioteca por entidad del usuario (entity-library: folders
//     anidadas + ítems, realtime entre dispositivos) + archivos propios del
//     bucket `os-files` (dedup por URL contra la biblioteca).
//   · GLOBAL   → archivos PÚBLICOS reales de la red (os_files.is_public).
// «Subir a la Red» sube de verdad a Storage y referencia en la biblioteca;
// «Nuevo»/«Nuevo folder» crean una colección sincronizada en la cuenta.
// ══════════════════════════════════════════════════════════════════

function FileSystemExplorer({ mode }: { mode: "GLOBAL" | "PERSONAL" }) {
  const [viewMode, setViewMode] = useState<ViewMode>("GRID");
  const [searchQuery, setSearchQuery] = useState("");
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([{ id: null, name: "Inicio" }]);

  // ── Sesión → biblioteca por entidad del usuario (realtime incluido) ──
  const [uid, setUid] = useState<string | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  useEffect(() => {
    let alive = true;
    createClient()
      .auth.getUser()
      .then((res: { data: { user: { id: string } | null } }) => {
        if (alive) {
          setUid(res.data.user?.id ?? null);
          setAuthChecked(true);
        }
      })
      .catch(() => {
        if (alive) setAuthChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  const userRef = useMemo(() => (uid ? libraryRef("user", uid) : null), [uid]);
  // Hook local-first + nube + realtime: los ítems guardados en OTRO dispositivo
  // aparecen aquí en vivo (canal compartido de entity_state, Adenda 63 §4).
  const { doc, loading: libraryLoading, saveItem, createFolder } = useEntityLibrary(userRef);

  // ── Archivos REALES del bucket `os-files` (propios o públicos de la red) ──
  const [osFiles, setOsFiles] = useState<OsFile[]>([]);
  const [filesLoading, setFilesLoading] = useState(true);
  const loadFiles = useCallback(async () => {
    const list =
      mode === "GLOBAL" ? await listPublicFiles({ limit: 150 }) : await listMyFiles({ limit: 200 });
    setOsFiles(list);
    setFilesLoading(false);
  }, [mode]);

  useEffect(() => {
    setFilesLoading(true);
    void loadFiles();
    // Realtime de os_files: propios (PERSONAL) o cualquier cambio legible (GLOBAL).
    const unsub =
      mode === "PERSONAL"
        ? subscribeMyFiles(() => void loadFiles())
        : onTableChange("os_files", { event: "*" }, () => void loadFiles());
    return unsub;
  }, [mode, loadFiles, uid]);

  // Reset cuando cambia el modo (al cambiar de pestaña).
  useEffect(() => {
    setCurrentFolderId(null);
    setBreadcrumbs([{ id: null, name: "Inicio" }]);
    setSearchQuery("");
  }, [mode]);

  // ── Datos combinados: biblioteca del usuario + archivos del bucket ──
  const realAssets: AssetItem[] = useMemo(() => {
    const out: AssetItem[] = [];
    if (mode === "PERSONAL") {
      const childCount = (fid: string) =>
        doc.items.filter((i) => (i.folderId ?? null) === fid).length +
        doc.folders.filter((f) => (f.parentId ?? null) === fid).length;
      for (const f of doc.folders) {
        out.push({
          id: f.id,
          parentId: f.parentId ?? null,
          name: f.name,
          type: "FOLDER",
          size: `${childCount(f.id)} elementos`,
          modified: shortDate(f.createdAt),
          mode,
          aiTags: f.category ? [f.category] : [],
        });
      }
      const libraryUrls = new Set<string>();
      for (const it of doc.items) {
        if (it.url) libraryUrls.add(it.url);
        out.push({
          id: it.id,
          parentId: it.folderId ?? null,
          name: it.title,
          type: libraryTypeToAssetType(it.type),
          subType: mimeSubType(it.mime),
          modified: shortDate(it.addedAt),
          mode,
          aiTags: it.tags.slice(0, 3),
          href: it.url ?? it.route,
        });
      }
      // Archivos subidos aún NO referenciados en la biblioteca (dedup por URL).
      for (const f of osFiles) {
        if (f.url && libraryUrls.has(f.url)) continue;
        out.push({
          id: `osf-${f.id}`,
          parentId: null,
          name: f.name,
          type: "FILE",
          subType: mimeSubType(f.mime),
          size: humanFileSize(f.size),
          modified: shortDate(f.createdAt),
          mode,
          aiTags: [],
          href: f.url ?? undefined,
        });
      }
    } else {
      // Red: archivos públicos reales de toda la comunidad (os_files.is_public).
      for (const f of osFiles) {
        out.push({
          id: `osf-${f.id}`,
          parentId: null,
          name: f.name,
          type: "FILE",
          subType: mimeSubType(f.mime),
          size: humanFileSize(f.size),
          modified: shortDate(f.createdAt),
          mode,
          aiTags: [],
          author: f.owner === uid ? "Tú" : "Red StarSeed",
          href: f.url ?? undefined,
        });
      }
    }
    return out;
  }, [mode, doc, osFiles, uid]);

  const isLoading = !authChecked || filesLoading || (mode === "PERSONAL" && !!userRef && libraryLoading);

  const filteredAssets = realAssets.filter((asset) => {
    const matchesMode = asset.mode === mode;
    const matchesFolder = asset.parentId === currentFolderId;
    const matchesSearch = searchQuery ? asset.name.toLowerCase().includes(searchQuery.toLowerCase()) : matchesFolder;
    if (searchQuery) return matchesMode && matchesSearch;
    return matchesMode && matchesFolder;
  });

  const handleFolderClick = (folder: AssetItem) => {
    if (folder.type === "FOLDER" || folder.type === "LIBRARY") {
      setCurrentFolderId(folder.id);
      setBreadcrumbs([...breadcrumbs, { id: folder.id, name: folder.name }]);
      setSearchQuery("");
      return;
    }
    // Recurso con enlace real: abrir (nueva pestaña si es URL externa/storage).
    // Puerta de seguridad: solo http(s) o rutas internas del OS.
    const destino = safeHttpUrl(folder.href);
    if (destino) {
      if (/^https?:\/\//i.test(destino)) {
        window.open(destino, "_blank", "noopener,noreferrer");
      } else {
        window.location.assign(destino);
      }
    }
  };

  // ── Subida REAL al bucket `os-files` + referencia en la biblioteca ──
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleUploadClick = () => {
    if (!uid) {
      toast.error("Inicia sesión para subir archivos a la Red.");
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // permite re-seleccionar el mismo archivo
    if (files.length === 0) return;
    setUploading(true);
    try {
      for (const file of files) {
        const res = await uploadFile(file, {
          folder: "biblioteca",
          isPublic: mode === "GLOBAL",
          meta: { context: "library-explorer" },
        });
        if (!res.ok || !res.file) {
          toast.error(res.error ?? `No se pudo subir «${file.name}».`);
          continue;
        }
        // Referencia en la biblioteca (Entidad Única): aparece AL INSTANTE en
        // todos los dispositivos de la cuenta vía realtime de entity_state.
        await saveItem(
          {
            type: "file",
            title: res.file.name,
            url: res.file.url ?? undefined,
            refId: res.file.id,
            mime: res.file.mime ?? undefined,
            tags: mode === "GLOBAL" ? ["red"] : [],
          },
          mode === "PERSONAL" ? currentFolderId : null,
        );
        toast.success(`«${res.file.name}» subido`, {
          description: "Disponible ya en todos tus dispositivos y perfiles.",
        });
      }
      void loadFiles();
    } finally {
      setUploading(false);
    }
  };

  // ── Nueva colección/folder en la biblioteca (sincronizada en la cuenta) ──
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const openFolderCreator = () => {
    if (!uid) {
      toast.error("Inicia sesión para crear colecciones.");
      return;
    }
    setCreatingFolder(true);
  };

  const submitNewFolder = async () => {
    const name = newFolderName.trim();
    if (!name) return;
    await createFolder(name, currentFolderId);
    setNewFolderName("");
    setCreatingFolder(false);
    toast.success(`Colección «${name}» creada`, {
      description: "Sincronizada en todos tus dispositivos.",
    });
  };

  const handleBreadcrumbClick = (index: number) => {
    const target = breadcrumbs[index];
    setCurrentFolderId(target.id);
    setBreadcrumbs(breadcrumbs.slice(0, index + 1));
  };

  const getIconForType = (item: AssetItem) => {
    switch (item.type) {
      case "LIBRARY":
        return <Book className="w-10 h-10 text-indigo-400" />;
      case "FOLDER":
        return <Folder className="w-10 h-10 text-amber-200/80" />;
      case "PROGRAM":
        return <Cpu className="w-10 h-10 text-emerald-400/80" />;
      case "CONCEPT":
        return <Lightbulb className="w-10 h-10 text-purple-400/80" />;
      case "PAGE":
        return <Globe className="w-10 h-10 text-blue-300/80" />;
      default:
        return <FileIcon className="w-10 h-10 text-cyan-200/80" />;
    }
  };

  return (
    <>
      {/* CONTROL BAR */}
      <div className="flex flex-col gap-4 bg-background/20 backdrop-blur-xl border border-white/10 p-4 rounded-2xl shadow-xl">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-primary" />
          <span className="text-sm font-semibold text-white">{mode === "GLOBAL" ? "Archivos de la Red" : "Mis Archivos"}</span>
        </div>

        <div className="flex flex-col md:flex-row justify-between gap-4">
          <div className="flex items-center gap-2 text-sm text-muted-foreground overflow-x-auto scrollbar-hide">
            {breadcrumbs.map((crumb, index) => (
              <div key={crumb.id || "root"} className="flex items-center gap-1 whitespace-nowrap">
                {index > 0 && <ChevronRight className="w-3 h-3 opacity-50" />}
                <button
                  onClick={() => handleBreadcrumbClick(index)}
                  className={cn("hover:text-white cursor-pointer transition-colors", index === breadcrumbs.length - 1 && "text-white font-bold pointer-events-none")}
                >
                  {crumb.name}
                </button>
              </div>
            ))}
          </div>

          <div className="relative w-full md:w-96 group">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
            <Input
              placeholder={mode === "GLOBAL" ? "Buscar en toda la red..." : "Buscar en tus archivos..."}
              className="pl-10 bg-black/20 border-white/5 focus-visible:ring-indigo-500/50"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>

        <div className="h-px bg-white/5 w-full" />

        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 w-full md:w-auto">
            {/* Input real de archivos (oculto): lo disparan los botones de subida. */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleFilesSelected}
              aria-hidden="true"
              tabIndex={-1}
            />
            {mode === "GLOBAL" ? (
              <Button
                onClick={handleUploadClick}
                disabled={uploading}
                className="bg-indigo-600 hover:bg-indigo-500 text-white gap-2 shadow-lg shadow-indigo-500/20 cursor-pointer"
              >
                {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                {uploading ? "Subiendo…" : "Subir a la Red"}
              </Button>
            ) : (
              <>
                <Button
                  onClick={openFolderCreator}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2 shadow-lg shadow-emerald-500/20 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Nuevo
                </Button>
                <Button
                  variant="outline"
                  onClick={openFolderCreator}
                  className="border-white/10 hover:bg-white/5 gap-2 cursor-pointer"
                >
                  <Folder className="w-4 h-4" /> Nuevo folder
                </Button>
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {breadcrumbs.length > 1 && (
              <Button variant="ghost" size="sm" onClick={() => handleBreadcrumbClick(breadcrumbs.length - 2)} className="gap-2 cursor-pointer">
                <ArrowLeft className="w-4 h-4" /> Atrás
              </Button>
            )}
            <div className="w-px h-4 bg-white/10" />
            <div className="flex bg-black/20 rounded-lg p-1 border border-white/5">
              <button onClick={() => setViewMode("GRID")} className={cn("p-1.5 rounded transition-all cursor-pointer", viewMode === "GRID" ? "bg-white/10 text-white" : "text-muted-foreground hover:text-white")}>
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button onClick={() => setViewMode("LIST")} className={cn("p-1.5 rounded transition-all cursor-pointer", viewMode === "LIST" ? "bg-white/10 text-white" : "text-muted-foreground hover:text-white")}>
                <ListIcon className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Creador de colección/folder (sincronizada al instante en la cuenta) */}
        {creatingFolder && mode === "PERSONAL" && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-2">
            <Folder className="ml-1 h-4 w-4 shrink-0 text-emerald-300" />
            <Input
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submitNewFolder();
                if (e.key === "Escape") {
                  setCreatingFolder(false);
                  setNewFolderName("");
                }
              }}
              placeholder="Nombre de la colección…"
              className="h-9 w-full max-w-xs flex-1 border-white/10 bg-black/20 focus-visible:ring-emerald-500/50"
            />
            <Button
              size="sm"
              onClick={() => void submitNewFolder()}
              disabled={!newFolderName.trim()}
              className="bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
            >
              Crear
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setCreatingFolder(false);
                setNewFolderName("");
              }}
              className="text-muted-foreground hover:text-white cursor-pointer"
            >
              Cancelar
            </Button>
          </div>
        )}
      </div>

      {/* CONTENT GRID */}
      {isLoading && filteredAssets.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-20 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
          <Loader2 className="w-8 h-8 mb-3 animate-spin text-primary/70" />
          <p className="text-sm">{mode === "GLOBAL" ? "Cargando archivos de la Red…" : "Cargando tus archivos…"}</p>
        </div>
      ) : viewMode === "GRID" ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-8 gap-[clamp(1rem,2vw,2rem)] w-full">
          {filteredAssets.map((asset) => (
            <GlassCard
              key={asset.id}
              variant="hover"
              onClick={() => handleFolderClick(asset)}
              className={cn(
                "group cursor-pointer p-0 aspect-[1/1] flex flex-col border-white/5 bg-gradient-to-br from-white/5 to-transparent hover:border-primary/50 transition-all duration-300",
                asset.type === "FOLDER" || asset.type === "LIBRARY" ? "hover:scale-[1.02]" : "",
              )}
            >
              <div className="flex-1 flex items-center justify-center relative overflow-hidden">
                <div className="group-hover:scale-110 transition-transform duration-500 p-6 rounded-full bg-white/5 group-hover:bg-white/10">{getIconForType(asset)}</div>
                <div className="absolute top-2 right-2 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                  <Button size="icon" variant="ghost" className="h-10 w-10 sm:h-6 sm:w-6 rounded-full bg-black/50 hover:bg-white hover:text-black cursor-pointer">
                    <MoreVertical className="w-3 h-3" />
                  </Button>
                </div>
              </div>
              <div className="p-3 bg-black/20 border-t border-white/5 backdrop-blur-sm">
                <div className="flex items-center justify-between">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate text-gray-200 group-hover:text-primary transition-colors">{asset.name}</p>
                    <p className="text-[10px] text-muted-foreground flex gap-2">
                      {asset.type === "LIBRARY" || asset.type === "FOLDER" ? (
                        <span>{asset.size}</span>
                      ) : (
                        <span>{[asset.subType ?? asset.type, asset.size].filter(Boolean).join(" • ")}</span>
                      )}
                    </p>
                  </div>
                </div>
                {asset.aiTags.length > 0 && (
                  <div className="flex gap-1 mt-2 overflow-hidden">
                    {asset.aiTags.slice(0, 2).map((tag) => (
                      <span key={tag} className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 text-muted-foreground">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </GlassCard>
          ))}

          {filteredAssets.length === 0 && (
            <div className="col-span-full flex flex-col items-center justify-center p-20 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
              <Folder className="w-12 h-12 mb-4 opacity-30" />
              <p>No hay elementos en esta ubicación.</p>
              {searchQuery ? (
                <p className="text-sm mt-2">Intenta con otra búsqueda.</p>
              ) : authChecked && !uid ? (
                <p className="text-sm mt-2">
                  <Link href="/login" className="text-primary hover:underline cursor-pointer">Inicia sesión</Link>{" "}
                  para ver y subir tus archivos reales.
                </p>
              ) : (
                <p className="text-sm mt-2">
                  {mode === "GLOBAL"
                    ? "Sube el primer archivo con «Subir a la Red»: aparecerá al instante en toda la red."
                    : "Sube archivos o crea una colección con «Nuevo»: se sincronizan en todos tus dispositivos."}
                </p>
              )}
            </div>
          )}
        </div>
      ) : filteredAssets.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-20 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
          <Folder className="w-12 h-12 mb-4 opacity-30" />
          <p>No hay elementos en esta ubicación.</p>
          {searchQuery && <p className="text-sm mt-2">Intenta con otra búsqueda.</p>}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 overflow-hidden bg-black/20 backdrop-blur-md">
          <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full min-w-[640px] text-sm text-left">
            <thead className="text-xs text-muted-foreground uppercase bg-white/5 border-b border-white/5">
              <tr>
                <th className="px-6 py-3">Nombre</th>
                <th className="px-6 py-3">Tipo</th>
                {mode === "GLOBAL" && <th className="px-6 py-3">Autor</th>}
                <th className="px-6 py-3">Etiquetas</th>
                <th className="px-6 py-3">Modificado</th>
                <th className="px-6 py-3 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredAssets.map((asset) => (
                <tr key={asset.id} onClick={() => handleFolderClick(asset)} className="group hover:bg-white/5 transition-colors cursor-pointer">
                  <td className="px-6 py-4 font-medium flex items-center gap-3">
                    {getIconForType(asset)}
                    <span className="group-hover:text-primary transition-colors">{asset.name}</span>
                  </td>
                  <td className="px-6 py-4 text-muted-foreground text-xs">
                    <Badge variant="outline" className="border-white/10">{asset.type}</Badge>
                  </td>
                  {mode === "GLOBAL" && <td className="px-6 py-4 text-muted-foreground text-xs">{asset.author || "Sistema"}</td>}
                  <td className="px-6 py-4 text-muted-foreground text-xs">{asset.aiTags.join(", ")}</td>
                  <td className="px-6 py-4 text-muted-foreground">{asset.modified}</td>
                  <td className="px-6 py-4 text-right">
                    <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-8 sm:w-8 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer">
                      <MoreVertical className="w-4 h-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      )}
    </>
  );
}

// ══════════════════════════════════════════════════════════════════
// Explorador de conocimiento (Librería global)
// ══════════════════════════════════════════════════════════════════

function KnowledgeExplorer({ onOpenDetail }: { onOpenDetail: (item: LibraryDetailItem) => void }) {
  const [activeKind, setActiveKind] = useState<ResourceType>("todos");
  const [sortMode, setSortMode] = useState<SortMode>("recientes");
  const [explorerSearch, setExplorerSearch] = useState("");
  const [explorerViewMode, setExplorerViewMode] = useState<ViewMode>("GRID");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = window.localStorage.getItem("library_sort");
      if (saved === "recientes" || saved === "valorados" || saved === "populares") {
        setSortMode(saved as SortMode);
      }
    }
  }, []);

  const filteredResources = useMemo(() => {
    let items = ALL_RESOURCES;
    if (activeKind !== "todos") items = items.filter((r) => r.kind === activeKind);
    if (explorerSearch.trim()) {
      const q = explorerSearch.toLowerCase();
      items = items.filter(
        (r) => r.title.toLowerCase().includes(q) || (r.author ?? "").toLowerCase().includes(q) || r.tags.some((t) => t.toLowerCase().includes(q)),
      );
    }
    if (sortMode === "valorados") {
      items = [...items].sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    } else if (sortMode === "populares") {
      items = [...items].sort((a, b) => {
        const bScore = (b.likes ?? 0) + (b.members ?? 0);
        const aScore = (a.likes ?? 0) + (a.members ?? 0);
        return bScore - aScore;
      });
    }
    return items;
  }, [activeKind, explorerSearch, sortMode]);

  const handleSortChange = (s: SortMode) => {
    setSortMode(s);
    if (typeof window !== "undefined") window.localStorage.setItem("library_sort", s);
  };

  return (
    <section className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <BookOpen className="w-5 h-5 text-primary" />
        <h2 className="text-lg font-bold text-white">Explorador de Conocimiento</h2>
        <span className="text-xs text-muted-foreground bg-white/5 border border-white/10 px-2 py-0.5 rounded-full">{filteredResources.length} recursos</span>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center bg-background/20 backdrop-blur-xl border border-white/10 rounded-2xl px-4 py-3">
        <div className="relative flex-1 min-w-0 w-full sm:w-auto group">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground group-focus-within:text-primary transition-colors" />
          <Input
            placeholder="Buscar por título, autor o etiqueta..."
            className="pl-10 bg-black/20 border-white/5 focus-visible:ring-indigo-500/50 w-full"
            value={explorerSearch}
            onChange={(e) => setExplorerSearch(e.target.value)}
          />
          {explorerSearch && (
            <button onClick={() => setExplorerSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-white cursor-pointer transition-colors">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="border-white/10 hover:bg-white/5 gap-2 cursor-pointer">
                <ArrowUpDown className="w-3.5 h-3.5" />
                <span className="capitalize">{sortMode}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent className="bg-black/80 border-white/10 backdrop-blur-xl">
              <DropdownMenuLabel className="text-muted-foreground text-xs">Ordenar por</DropdownMenuLabel>
              <DropdownMenuSeparator className="bg-white/5" />
              {(["recientes", "valorados", "populares"] as SortMode[]).map((s) => (
                <DropdownMenuItem key={s} onClick={() => handleSortChange(s)} className={cn("cursor-pointer capitalize", sortMode === s && "text-primary")}>
                  {s}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="flex bg-black/20 rounded-lg p-1 border border-white/5">
            <button onClick={() => setExplorerViewMode("GRID")} className={cn("p-1.5 rounded transition-all cursor-pointer", explorerViewMode === "GRID" ? "bg-white/10 text-white" : "text-muted-foreground hover:text-white")}>
              <LayoutGrid className="w-4 h-4" />
            </button>
            <button onClick={() => setExplorerViewMode("LIST")} className={cn("p-1.5 rounded transition-all cursor-pointer", explorerViewMode === "LIST" ? "bg-white/10 text-white" : "text-muted-foreground hover:text-white")}>
              <ListIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="flex gap-2 flex-nowrap sm:flex-wrap ss-hscroll ss-hscroll-fade -mx-1 px-1 sm:mx-0 sm:px-0">
        {(Object.keys(KIND_CONFIG) as ResourceType[]).map((k) => (
          <button
            key={k}
            onClick={() => setActiveKind(k)}
            className={cn(
              "flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border transition-all duration-200 cursor-pointer shrink-0",
              activeKind === k ? KIND_CONFIG[k].color + " shadow-sm" : "bg-white/5 text-muted-foreground border-white/10 hover:bg-white/10 hover:text-white",
            )}
          >
            {KIND_CONFIG[k].icon}
            {KIND_CONFIG[k].label}
            <span className="opacity-60 text-[10px]">{k === "todos" ? ALL_RESOURCES.length : ALL_RESOURCES.filter((r) => r.kind === k).length}</span>
          </button>
        ))}
      </div>

      {explorerViewMode === "GRID" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredResources.map((r) => (
            <ResourceCard key={r.id} resource={r} view="GRID" onOpenDetail={onOpenDetail} />
          ))}
          {filteredResources.length === 0 && (
            <div className="col-span-full flex flex-col items-center justify-center p-16 text-muted-foreground border border-dashed border-white/10 rounded-3xl bg-white/5">
              <Search className="w-10 h-10 mb-3 opacity-25" />
              <p className="text-sm">Sin resultados para tu búsqueda.</p>
              <button onClick={() => { setExplorerSearch(""); setActiveKind("todos"); }} className="mt-2 text-xs text-primary hover:underline cursor-pointer">
                Limpiar filtros
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 overflow-hidden bg-black/20 backdrop-blur-md">
          {filteredResources.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-16 text-muted-foreground">
              <Search className="w-10 h-10 mb-3 opacity-25" />
              <p className="text-sm">Sin resultados para tu búsqueda.</p>
            </div>
          ) : (
            filteredResources.map((r) => <ResourceCard key={r.id} resource={r} view="LIST" onOpenDetail={onOpenDetail} />)
          )}
        </div>
      )}
    </section>
  );
}

// ══════════════════════════════════════════════════════════════════
// Franja de descarga del OS — cableada a la fuente ÚNICA de versión
// ------------------------------------------------------------------
// La franja la pinta FranjaDescargaOs (components/library/franja-descarga-os):
// versión y fecha salen SIEMPRE de src/lib/version/os-release.ts, el detector
// de la mejor descarga para el dispositivo de src/lib/install/mejor-descarga.ts
// y el botón grande «Información y versiones» abre esta misma ficha del OS.
// Aquí NO puede volver a haber una constante de fecha ni una variable de
// entorno: eso es lo que dejó clavada la versión en el 1 de julio.
// ══════════════════════════════════════════════════════════════════

/** Pestaña de la Biblioteca: píldora, dianas de 40 px (44 en el móvil) y un único estado activo. */
const PESTANA =
  "min-h-10 flex-none cursor-pointer gap-1.5 rounded-full px-4 text-sm max-sm:min-h-11 data-[state=active]:bg-white/[0.12] data-[state=active]:text-foreground data-[state=active]:shadow-sm focus-visible:ring-2 focus-visible:ring-trinity-azure/60";

/**
 * Lista de pestañas centrada. Si no caben en una fila se parten en varias, todas visibles: es la
 * regla global del OS para `[role="tablist"]` (globals.css, Adenda 219), que aquí se respeta.
 */
const LISTA_PESTANAS = "mx-auto h-auto w-full max-w-full gap-1 p-1";

/** Listado oficial del OS (para la ficha rica que abre la franja de descarga). */
const OS_APP_LISTING = STARSEED_APP_LISTINGS.find((a) => a.id === "starseed-os");

/** ¿Es la ficha del OS? (el catálogo la crea con el prefijo «ss-app-»). */
function esFichaDelOS(item: LibraryDetailItem): boolean {
  return item.id === "ss-app-starseed-os" || item.id === "starseed-os";
}

// ══════════════════════════════════════════════════════════════════
// Área BIBLIOTECA — lo GUARDADO por una entidad (Adenda 64)
// ------------------------------------------------------------------
// Distinta de la Librería (catálogo en línea, arriba): aquí se elige la
// entidad (Mi biblioteca + páginas/grupos donde soy dueño/miembro) y se
// muestra su EntityLibraryPanel (folders + guardados propios).
// SOP: architecture/libreria-biblioteca-sync.md (§5)
// ══════════════════════════════════════════════════════════════════

/** Icono por tipo de entidad de biblioteca (coherente con entity-kinds.ts). */
function destinationIcon(kind: LibraryDestination["ref"]["kind"]) {
  switch (kind) {
    case "user":
      return Lock;
    case "group":
      return Users;
    case "page":
      return Globe;
    case "community":
      return Sprout;
    case "event":
      return CalendarDays;
    case "ef":
      return Landmark;
    case "party":
      return Store;
    default:
      return BookMarked;
  }
}

function EntityLibraryArea() {
  const { destinations, loading } = useMyLibraryDestinations();
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [authChecked, setAuthChecked] = useState(false);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    let alive = true;
    createClient()
      .auth.getUser()
      .then((res: { data: { user: { id: string } | null } }) => {
        if (alive) {
          setHasSession(!!res.data.user);
          setAuthChecked(true);
        }
      })
      .catch(() => {
        if (alive) setAuthChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedKey && destinations.length > 0) {
      setSelectedKey(`${destinations[0].ref.kind}:${destinations[0].ref.id}`);
    }
  }, [destinations, selectedKey]);

  const selected = useMemo(
    () => destinations.find((d) => `${d.ref.kind}:${d.ref.id}` === selectedKey) ?? destinations[0] ?? null,
    [destinations, selectedKey],
  );

  // (Ola 1025T · ACC1025B) Sin sesión: la puerta, con una vista neutra de la Biblioteca difuminada detrás.
  if (authChecked && !hasSession) {
    return <PuertaSesion vista="biblioteca" nombrePagina="Tu Biblioteca" />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Selector de entidad: Mi biblioteca + entidades donde soy dueño/miembro */}
      <GlassCard className="flex flex-wrap items-center gap-2 p-3">
        <span className="flex items-center gap-1.5 pl-1 pr-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <BookMarked className="h-3.5 w-3.5" /> Biblioteca de
        </span>
        {loading ? (
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Cargando tus bibliotecas…
          </span>
        ) : destinations.length === 0 ? (
          <span className="text-xs text-muted-foreground">Sin bibliotecas disponibles todavía.</span>
        ) : (
          destinations.map((d) => {
            const Icon = destinationIcon(d.ref.kind);
            const key = `${d.ref.kind}:${d.ref.id}`;
            const active = key === selectedKey;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelectedKey(key)}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                  active
                    ? "border-primary/50 bg-primary/15 text-primary"
                    : "border-white/10 bg-white/[0.02] text-muted-foreground hover:bg-white/5 hover:text-white",
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {d.label}
                {d.hint && <span className="opacity-60">· {d.hint}</span>}
              </button>
            );
          })
        )}

        {/* Cerebros de contexto por biblioteca de perfil (SOP §12) */}
        <div className="ml-auto">
          <LibraryBrainsPopover ref={selected ? selected.ref : null} />
        </div>
      </GlassCard>

      <EntityLibraryPanel
        ref={selected ? selected.ref : null}
        title={selected ? `Biblioteca · ${selected.label}` : "Biblioteca"}
        subtitle="Tus referencias guardadas, organizadas en folders propios. Se guardan enlaces (Entidad Única), no copias."
      />
    </div>
  );
}

// ══════════════════════════════════════════════════════════════════
// Página unificada
// ══════════════════════════════════════════════════════════════════

// Mapea `?view=` (compat) y `?tab=` a las pestañas nuevas SIN romper enlaces:
//   · valores nuevos (destacado|categorias|repos|instalado) → nivel superior.
//   · store|tienda → Destacado (la tienda vuelve, ahora instala de verdad).
//   · valores antiguos (explorar|personal|fuentes|updates) → dentro de
//     «Mi colección», que conserva la Biblioteca anterior intacta.
function resolveInitialTab(
  view: string | null,
  tab: string | null,
): { top: LibraryTab; inner: CollectionTab } {
  const t = (tab ?? "").toLowerCase();
  // Instalación oficial: acepta varios alias de enlace hacia la nueva sección.
  if (t === "instalar-starseed" || t === "instalar" || t === "install") {
    return { top: "instalar-starseed", inner: "explorar" };
  }
  if (t === "modelos-ia" || t === "modelos") return { top: "modelos-ia", inner: "explorar" }; // MOD1110A
  if (t === "destacado" || t === "categorias" || t === "repos" || t === "instalado" || t === "comunidad" || t === "disenos") {
    return { top: t as LibraryTab, inner: "explorar" };
  }
  if (t === "diseños" || t === "designs" || t === "design") return { top: "disenos", inner: "explorar" };
  if (t === "store" || t === "tienda") return { top: "destacado", inner: "explorar" };
  if (t === "coleccion" || t === "colección") return { top: "coleccion", inner: "explorar" };
  if (t === "explorar" || t === "personal" || t === "fuentes" || t === "updates") {
    return { top: "coleccion", inner: t as CollectionTab };
  }
  const v = (view ?? "").toLowerCase();
  if (v === "personal") return { top: "coleccion", inner: "personal" };
  if (v === "fuentes" || v === "sources") return { top: "coleccion", inner: "fuentes" };
  if (v === "updates" || v === "actualizaciones") return { top: "coleccion", inner: "updates" };
  return { top: "destacado", inner: "explorar" };
}

/** Área de nivel superior de /library: catálogo en línea vs. lo guardado por una entidad. */
type LibraryArea = "libreria" | "biblioteca";

function resolveInitialArea(area: string | null): LibraryArea {
  return (area ?? "").toLowerCase() === "biblioteca" ? "biblioteca" : "libreria";
}

function LibraryContent() {
  const searchParams = useSearchParams();
  const initial = resolveInitialTab(searchParams.get("view"), searchParams.get("tab"));
  const [area, setArea] = useState<LibraryArea>(() => resolveInitialArea(searchParams.get("area")));
  const [tab, setTab] = useState<LibraryTab>(initial.top);
  const [collectionTab, setCollectionTab] = useState<CollectionTab>(initial.inner);
  // Buscador grande del hero: filtra los paquetes instalables en vivo.
  const [storeQuery, setStoreQuery] = useState("");

  // Ficha detallada (App Store / Play Store) — modal.
  const [detailItem, setDetailItem] = useState<LibraryDetailItem | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);

  // Capas de la cuenta (BIB1201B)
  const [capas, setCapas] = useState<CapaCuenta[]>([]);
  const [capasLoading, setCapasLoading] = useState(true);
  const [uid, setUid] = useState<string | null>(null);

  const openDetail = (item: LibraryDetailItem) => {
    setDetailItem(item);
    setDetailOpen(true);
  };

  // Cargar UID y capas de la cuenta
  useEffect(() => {
    let alive = true;
    createClient()
      .auth.getUser()
      .then((res: { data: { user: { id: string } | null } }) => {
        if (alive && res.data.user) {
          setUid(res.data.user.id);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setCapasLoading(false);
      });
    return () => { alive = false; };
  }, []);

  // Cargar capas desde entity_state cuando hay UID
  useEffect(() => {
    if (!uid) return;
    let alive = true;
    setCapasLoading(true);
    
    const cargarCapas = async () => {
      try {
        // Leer de entity_state(user:<uid>, 'library-capas')
        const supabase = createClient();
        const { data, error } = await supabase
          .from("entity_state")
          .select("value")
          .eq("entity_type", "user")
          .eq("entity_id", uid)
          .eq("key", "library-capas")
          .maybeSingle();
        
        if (!alive) return;
        
        if (error || !data?.value) {
          // Semilla inicial: punteros de Producción StarSeed
          const punteros = punterosIniciales(uid);
          const capasIniciales = punteros.map((p) => estadoCapaCargando(p));
          setCapas(capasIniciales);
          
          // Intentar cargar manifiesto desde API de producción
          try {
            const resp = await fetch("/api/library/produccion");
            if (resp.ok) {
              const datos = await resp.json();
              if (datos.casos && datos.casos.length > 0) {
                // Transformar a formato de manifiesto
                const { construirArbolDesdeManifiesto } = await import("@/lib/library/capas-cuenta");
                const puntero = punteros[0];
                const manifiesto = {
                  version: 1,
                  actualizadoEn: new Date().toISOString(),
                  categorias: datos.casos.map((caso: any) => ({
                    id: caso.id,
                    nombre: caso.nombre,
                    proyectos: [{
                      id: caso.id,
                      nombre: caso.nombre,
                      etapas: caso.etapas?.map((etapa: string) => ({
                        id: etapa,
                        nombre: etapa,
                        archivos: [],
                      })) || [],
                    }],
                  })),
                };
                const capaLista = estadoCapaLista(puntero, manifiesto);
                setCapas([capaLista]);
              } else {
                // Sin datos en la neurona
                const puntero = punteros[0];
                const capaSinNodo = estadoCapaSinNodo(puntero);
                setCapas([capaSinNodo]);
              }
            } else {
              // Error en API
              const puntero = punteros[0];
              const capaSinNodo = estadoCapaSinNodo(puntero);
              setCapas([capaSinNodo]);
            }
          } catch {
            // Error de red - sin nodo
            const puntero = punteros[0];
            const capaSinNodo = estadoCapaSinNodo(puntero);
            setCapas([capaSinNodo]);
          }
        } else {
          // Datos existentes en entity_state
          const capasGuardadas = data.value as CapaCuenta[];
          setCapas(capasGuardadas);
        }
      } catch {
        // Error general - mostrar semilla en estado sin nodo
        const punteros = punterosIniciales(uid);
        const capasError = punteros.map((p) => estadoCapaSinNodo(p));
        setCapas(capasError);
      } finally {
        if (alive) setCapasLoading(false);
      }
    };
    
    cargarCapas();
    return () => { alive = false; };
  }, [uid]);

  // Reacciona a cambios de query (?view / ?tab / ?area) sin recargar.
  useEffect(() => {
    const next = resolveInitialTab(searchParams.get("view"), searchParams.get("tab"));
    setTab(next.top);
    setCollectionTab(next.inner);
    setArea(resolveInitialArea(searchParams.get("area")));
  }, [searchParams]);

  // Navegación interna de la colección (usada por los paneles conservados).
  const goExplore = () => { setTab("coleccion"); setCollectionTab("explorar"); };
  const goFuentes = () => { setTab("coleccion"); setCollectionTab("fuentes"); };
  const goPersonal = () => { setTab("coleccion"); setCollectionTab("personal"); };

  // Refrescar capas
  const refrescarCapas = async () => {
    if (!uid) return;
    setCapasLoading(true);
    try {
      const resp = await fetch("/api/library/produccion");
      if (resp.ok) {
        const datos = await resp.json();
        if (datos.casos && datos.casos.length > 0) {
          const puntero = punterosIniciales(uid)[0];
          const manifiesto = {
            version: (puntero.versionManifiesto || 0) + 1,
            actualizadoEn: new Date().toISOString(),
            categorias: datos.casos.map((caso: any) => {
              const etapasArray = Array.isArray(caso.etapas) ? caso.etapas : [];
              return {
                id: caso.id,
                nombre: caso.nombre,
                proyectos: [{
                  id: caso.id,
                  nombre: caso.nombre,
                  etapas: etapasArray.map((etapa: string) => ({
                    id: etapa,
                    nombre: etapa,
                    archivos: [],
                  })),
                }],
              };
            }),
          };
          const capaLista = estadoCapaLista(puntero, manifiesto);
          setCapas([capaLista]);
          
          // Guardar en entity_state
          const supabase = createClient();
          await supabase.from("entity_state").upsert({
            entity_type: "user",
            entity_id: uid,
            key: "library-capas",
            value: [capaLista],
          });
        }
      }
    } catch {
      // Silenciar error, el estado anterior se mantiene
    } finally {
      setCapasLoading(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-screen w-full max-w-[1440px] flex-col gap-8 px-4 pb-24 pt-4 sm:px-6 sm:pt-6 lg:gap-10 lg:px-10 lg:pt-8">
      {/* ── Cabecera centrada (LIB1107A): título, área y buscador en un solo eje ── */}
      <header className="relative flex flex-col items-center gap-5 pt-2 text-center sm:pt-6">
        {/* Un solo acento radial de la marca detrás del título (decorativo). */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-8 mx-auto h-56 max-w-3xl"
          style={{ background: "radial-gradient(ellipse 60% 70% at 50% 35%, hsl(var(--trinity-azure-hsl) / 0.12), transparent 70%)" }}
        />
        <div className="relative flex max-w-3xl flex-col items-center gap-3">
          <h1 className="font-headline text-[clamp(2rem,4.5vw,3.25rem)] font-bold leading-[1.05] tracking-tight text-foreground">
            Biblioteca
          </h1>
          <p className="max-w-2xl text-balance text-[clamp(0.95rem,1.2vw,1.1rem)] leading-relaxed text-muted-foreground">
            Instala cualquier cosa en tu OS: fuentes de IA, temas, apps, widgets y repos de la comunidad, de código
            abierto y gratis primero. Lo que aún no existe se marca como «próximamente».
          </p>
        </div>

        {/* Conmutador de área: Librería (catálogo en línea) | Biblioteca (lo guardado).
            SOP: architecture/libreria-biblioteca-sync.md */}
        <div role="group" aria-label="Área de la Biblioteca" className="relative inline-flex gap-1 rounded-full border border-white/10 bg-black/30 p-1 shadow-sm">
          {([
            { id: "libreria", label: "Librería", Icon: Store },
            { id: "biblioteca", label: "Biblioteca", Icon: BookMarked },
          ] as const).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setArea(id)}
              aria-pressed={area === id}
              className={cn(
                "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-5 text-sm font-semibold transition-colors max-sm:min-h-11",
                "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-trinity-azure",
                area === id ? "bg-white/[0.12] text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>

        {/* Buscador de paquetes (filtra en vivo por nombre, etiquetas y tipo). Solo en la Librería. */}
        {area === "libreria" && (
          <form role="search" onSubmit={(e) => e.preventDefault()} className="group relative w-full max-w-2xl">
            <label htmlFor="biblioteca-buscar" className="sr-only">
              Buscar paquetes
            </label>
            <Search
              className="pointer-events-none absolute left-4 top-1/2 z-10 h-5 w-5 -translate-y-1/2 text-muted-foreground transition-colors group-focus-within:text-foreground"
              aria-hidden
            />
            <Input
              id="biblioteca-buscar"
              type="search"
              placeholder="Buscar paquetes: IA, temas, widgets, pizarras, skills…"
              value={storeQuery}
              onChange={(e) => setStoreQuery(e.target.value)}
              className="h-12 rounded-full border-white/12 bg-black/30 pl-12 pr-12 text-base shadow-sm focus-visible:ring-2 focus-visible:ring-trinity-azure/50 [&::-webkit-search-cancel-button]:hidden"
            />
            {storeQuery && (
              <button
                type="button"
                onClick={() => setStoreQuery("")}
                className="absolute right-2 top-1/2 z-10 grid h-9 w-9 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-trinity-azure"
                aria-label="Limpiar búsqueda"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            )}
          </form>
        )}
      </header>

      {/* ── Área BIBLIOTECA: lo guardado por una entidad (usuario/página/grupo…) ── */}
      {area === "biblioteca" && <EntityLibraryArea />}

      {/* ── Área LIBRERÍA: el catálogo en línea de siempre, intacto ── */}
      {area === "libreria" && (
      <>
      {/* Descarga del OS — SIEMPRE arriba (build real, PWA, código y ficha) */}
      <FranjaDescargaOs
        onAbrirFicha={() => {
          if (OS_APP_LISTING) openDetail(starseedAppToDetail(OS_APP_LISTING));
        }}
      />

      {/* Resultados del buscador: sustituyen a las pestañas mientras se escribe */}
      {storeQuery.trim() && <PackageStore section="destacado" query={storeQuery} />}

      {/* Pestañas de la tienda (ocultas mientras hay búsqueda activa) */}
      <Tabs
        value={tab}
        onValueChange={(v) => setTab(v as LibraryTab)}
        className={cn("w-full", storeQuery.trim() && "hidden")}
      >
        {/* Pestañas centradas; si no caben, se parten en filas (regla global del OS). El marco lo
            pone el tema activo. */}
        <TabsList className={LISTA_PESTANAS}>
          <TabsTrigger value="instalar-starseed" className={PESTANA}>
            <SimboloStarSeed size={18} decorativo /> Instalar StarSeed
          </TabsTrigger>
          <TabsTrigger value="destacado" className={PESTANA}>
            <Store className="h-4 w-4" aria-hidden /> Destacado
          </TabsTrigger>
          <TabsTrigger value="categorias" className={PESTANA}>
            <Shapes className="h-4 w-4" aria-hidden /> Categorías
          </TabsTrigger>
          <TabsTrigger value="repos" className={PESTANA}>
            <GitBranch className="h-4 w-4" aria-hidden /> Repos
          </TabsTrigger>
          <TabsTrigger value="comunidad" className={PESTANA}>
            <Users className="h-4 w-4" aria-hidden /> Comunidad
          </TabsTrigger>
          <TabsTrigger value="coleccion" className={PESTANA}>
            <BookMarked className="h-4 w-4" aria-hidden /> Mi colección
          </TabsTrigger>
          <TabsTrigger value="disenos" className={PESTANA}>
            <Palette className="h-4 w-4" aria-hidden /> Diseños
          </TabsTrigger>
          <TabsTrigger value="referencias" className={PESTANA}>
            <Sparkles className="h-4 w-4" aria-hidden /> Referencias
          </TabsTrigger>
          <TabsTrigger value="instalado" className={PESTANA}>
            <PackageCheck className="h-4 w-4" aria-hidden /> Instalado
          </TabsTrigger>
          {/* MOD1110A · modelos locales comparados y recomendados por neurona */}
          <TabsTrigger value="modelos-ia" className={PESTANA}>
            <IconoModelosIa className="h-4 w-4" aria-hidden /> Modelos de IA
          </TabsTrigger>
        </TabsList>

        <TabsContent value="modelos-ia" className="mt-6">
          <ModelosIaPanel />
        </TabsContent>

        {/* ── INSTALACIÓN OFICIAL: OS + compañero de Aurora + modelos locales ── */}
        <TabsContent value="instalar-starseed" className="mt-6">
          <InstallOfficialSection />
        </TabsContent>

        {/* ── TIENDA: Destacado · Categorías · Repos · Instalado ── */}
        {(["destacado", "categorias", "repos", "instalado"] as StoreSection[]).map((section) => (
          <TabsContent key={section} value={section} className="mt-6">
            <PackageStore section={section} />
          </TabsContent>
        ))}

        {/* ── COMUNIDAD: explorar por temas/categorías + catálogo público — Adenda 64 §7 / 66 §5 ── */}
        <TabsContent value="comunidad" className="mt-6 space-y-8">
          <LibraryTopicsExplorer />
          <PublicCatalogSection />
        </TabsContent>

        {/* ── DISEÑOS: archivos .ssdesign.json del sistema/red/biblioteca (Adenda 72 C1) ── */}
        <TabsContent value="disenos" className="mt-6">
          <DesignsLibraryPanel />
         </TabsContent>

         {/* ── REFERENCIAS E INSPIRACIÓN: panel con pestañas por tema, buscador y filtros ── */}
         <TabsContent value="referencias" className="mt-6">
           <ReferenciasPanel />
         </TabsContent>

         {/* ── MI COLECCIÓN: la Biblioteca de siempre, intacta ── */}
        <TabsContent value="coleccion" className="mt-6">
          <Tabs value={collectionTab} onValueChange={(v) => setCollectionTab(v as CollectionTab)} className="w-full">
            <TabsList className={LISTA_PESTANAS}>
              <TabsTrigger value="explorar" className={PESTANA}>
                <Compass className="w-4 h-4" /> Explorar
              </TabsTrigger>
              <TabsTrigger value="personal" className={PESTANA}>
                <Lock className="w-4 h-4" /> Mi Biblioteca
              </TabsTrigger>
              <TabsTrigger value="fuentes" className={PESTANA}>
                <BookMarked className="w-4 h-4" /> Fuentes
              </TabsTrigger>
              <TabsTrigger value="updates" className={PESTANA}>
                <RefreshCw className="w-4 h-4" /> Actualizaciones
              </TabsTrigger>
            </TabsList>

            {/* EXPLORAR — catálogo unificado + intercambio + conocimiento */}
            <TabsContent value="explorar" className="mt-6 flex flex-col gap-[clamp(1.5rem,3vw,2.5rem)]">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Globe className="w-4 h-4 text-indigo-300" />
            Librería Global — apps, recursos y conocimiento compartidos por toda la red StarSeed.
          </div>

          {/* Jerarquía: buscador → chips de categorías → destacados → grid */}
          <LibraryCatalog onOpenDetail={openDetail} onGoFuentes={goFuentes} onGoPersonal={goPersonal} />

          {/* Intercambio de recursos de la comunidad (publicar/instalar/valorar) */}
          <LibraryStorePanel onOpenDetail={openDetail} />

          <KnowledgeExplorer onOpenDetail={openDetail} />
          <FileSystemExplorer mode="GLOBAL" />
          <div className="w-full mt-2">
            <StarSeedKnowledgePanel />
          </div>
          <div className="w-full mt-2">
            <DesignAssetsPanel />
          </div>
        </TabsContent>

        {/* MI BIBLIOTECA — personal */}
        <TabsContent value="personal" className="mt-6 flex flex-col gap-[clamp(1.5rem,3vw,2.5rem)]">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Lock className="w-4 h-4 text-emerald-300" />
            Tu espacio personal seguro para archivos, ideas y proyectos.
          </div>
          {capasLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-300" />
              <span className="ml-2 text-sm text-muted-foreground">Cargando capas de tu cuenta…</span>
            </div>
          ) : (
            <CapasCuentaPanel capas={capas} onRefrescar={refrescarCapas} />
          )}
          <SavedResourcesPanel onGoExplore={goExplore} />
          <InstalledServicesPanel />
          <FileSystemExplorer mode="PERSONAL" />
        </TabsContent>

        {/* FUENTES + servidor/almacenamiento/cerebros */}
        <TabsContent value="fuentes" className="mt-6 flex flex-col gap-6">
          <GlassCard className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <Server className="w-5 h-5 text-cyan-300" />
              <h2 className="text-lg font-bold">Servidor, almacenamiento y cerebro de contexto</h2>
            </div>
            <LibraryStorageSelector />
          </GlassCard>

          <GlassCard className="p-5">
            <div className="mb-3 flex items-center gap-2">
              <BookMarked className="w-5 h-5 text-cyan-300" />
              <h2 className="text-lg font-bold">Catálogo de fuentes</h2>
            </div>
            <p className="mb-4 text-xs text-muted-foreground">
              GitHub, Dribbble, 21st.dev, v0.app, mcpmarket y cualquier servicio/tienda compatible —
              de cualquier tipo, para cualquier área o servicio de todos los sistemas.
            </p>
            <LibrarySourcesPanel />
          </GlassCard>
        </TabsContent>

            {/* ACTUALIZACIONES inteligentes */}
            <TabsContent value="updates" className="mt-6">
              <LibraryUpdatesPanel />
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>
      </>
      )}

      {/* Ficha detallada tipo App Store / Play Store (visible en ambas áreas). La del OS lleva
          DENTRO su Centro de versiones (antes se pintaba detrás de la ventana y con un id que
          nunca coincidía: «ss-app-starseed-os»). */}
      <AppFilePage
        item={detailItem}
        open={detailOpen}
        onOpenChange={setDetailOpen}
        seccionExtra={(it) => (esFichaDelOS(it) ? <VersionesOs /> : null)}
      />
    </div>
  );
}

export default function LibraryPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-screen text-muted-foreground">Cargando librería...</div>}>
      <LibraryContent />
    </Suspense>
  );
}
