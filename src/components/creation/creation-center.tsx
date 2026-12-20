"use client";

// src/components/creation/creation-center.tsx
// ─────────────────────────────────────────────────────────────────────────────
// CENTRO DE CREACIÓN (/crear) — página completa de la cortina del Menú StarSeed
// (SOP: architecture/centro-creacion-sync-permisos.md §2). Cuatro áreas:
//
//   · Lienzo Universal  (?area=lienzo)   → publicaciones específicas por bloques
//   · Fragua de Widgets (?area=fragua)   → widgets IA ('starseed:open-forge',
//                                          responde el GlobalForgeHost del root)
//   · Pizarras          (?area=pizarras) → espacio de trabajo ilimitado
//   · Zona de Publicación (?area=publicar&dest=…) → publicar por contexto
//
// + fila de accesos para CREAR ENTIDADES (proyecto, grupo, página, partido,
//   E.F., asamblea, comunidad, evento) reutilizando los flujos existentes
//   (?createEntity=… → GlobalEntityCreator del layout (app)). La fila lee sus
//   etiquetas, iconos y destinos del registro canónico src/lib/entity-kinds.ts.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { LienzoComposer } from "@/components/creation/lienzo-composer";
import { QuickPublisher } from "@/components/creation/quick-publisher";
import { PizarrasPanel } from "@/components/creation/pizarras-panel";
import { PestanaPublicacion } from "@/components/creacion/pestana-publicacion";
import { PestanaCreadores } from "@/components/creacion/pestana-creadores";
import { abrirHerramientaCreacion } from "@/lib/creacion/ventanas";
import {
    parseDestParam,
    type CreationDest,
} from "@/components/creation/creation-config";
import {
    Sparkles,
    Hammer,
    Presentation,
    Send,
    LayoutDashboard,
    Layers,
    Eye,
    Cpu,
    Pencil,
    Edit3,
    EyeOff,
} from "lucide-react";
import {
    mapearAreaAId,
    areaIdDePestana,
} from "@/lib/creacion/centro-creacion-puro";
import {
    renombrarPestana,
    ocultarPestana,
} from "@/lib/creacion/pestanas";
import {
    leerPestanas,
    guardarPestanas,
    pestanasPorDefecto,
    PestanaCreacion,
    CLAVE_PESTANAS_CREACION,
} from "@/lib/creacion/pestanas";
import { EntityCreationRow } from "@/components/creation/creation-fields";

// ── Áreas ────────────────────────────────────────────────────────────────────

type AreaId = "lienzo" | "editor" | "fragua" | "pizarras" | "publicar" | "entidades";
// Type alias for internal use
type AreaIdInternal = "lienzo" | "editor" | "fragua" | "pizarras" | "publicar" | "entidades";

// ── Cargar pestanas del almacenamiento (o por defecto) ────────────────────

function cargarPestanas(): PestanaCreacion[] {
    const almacen = typeof localStorage !== "undefined" ? localStorage : undefined;
    const guardadas = leerPestanas(almacen);
    const defecto = pestanasPorDefecto();
    const mapa = new Map<string, PestanaCreacion>();

    for (const p of defecto) mapa.set(p.id, p);
    for (const p of guardadas) mapa.set(p.id, p);

    return Array.from(mapa.values()).sort((a, b) => a.orden - b.orden);
}

/* Usamos Sparkles como icono por defecto para todas las pestañas.
   Cada pestana puede personalizar su icono en el menú de renombrado. */

/**
 * Parsea ?geo=<lat>,<lng> (Mapa del Hub, SOP §12): el Lienzo adjunta esa
 * geolocalización a la metadata ss:meta del post para que aparezca como
 * marcador en la capa "Publicaciones" de /hub/mapa.
 */
function parseGeoParam(raw: string | null): { lat: number; lng: number } | null {
    const parts = (raw ?? "").split(",");
    if (parts.length !== 2) return null;
    const lat = Number(parts[0]);
    const lng = Number(parts[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { lat, lng };
}

// ── Fragua (panel explicativo; el diálogo lo abre el GlobalForgeHost) ────────

function FraguaPanel() {
    const openForge = useCallback(() => {
        if (typeof window === "undefined") return;
        window.dispatchEvent(new CustomEvent("starseed:open-forge"));
    }, []);

    const phases = [
        { icon: Layers, title: "Estructura", desc: "Elige la topología base del widget." },
        { icon: Eye, title: "Variaciones", desc: "La IA forja 3 prototipos visuales." },
        { icon: Cpu, title: "Metamorfosis", desc: "Ajusta aspecto, código e inteligencia." },
    ];

    return (
        <div className="mx-auto w-full max-w-3xl">
            <div className="rounded-3xl border border-indigo-500/25 bg-white/[0.04] backdrop-blur-xl p-5 sm:p-8 text-center space-y-5">
                <div className="mx-auto w-14 h-14 rounded-full bg-gradient-to-br from-indigo-500/30 to-purple-600/30 border border-indigo-400/30 flex items-center justify-center shadow-[0_0_25px_rgba(99,102,241,0.25)]">
                    <Hammer className="w-7 h-7 text-indigo-200" />
                </div>
                <div>
                    <h3 className="text-xl font-light text-white">La Fragua de Interfaces</h3>
                    <p className="text-sm text-white/45 mt-1 max-w-md mx-auto">
                        Describe el widget que imaginas y la IA forjará su estructura, su
                        aspecto y su código en tres fases. El resultado se añade a tu
                        Dashboard automáticamente.
                    </p>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                    {phases.map((p) => {
                        const Icon = p.icon;
                        return (
                            <div
                                key={p.title}
                                className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-left space-y-1.5"
                            >
                                <Icon className="w-4 h-4 text-indigo-300" />
                                <p className="text-xs font-semibold text-white/85">{p.title}</p>
                                <p className="text-[11px] text-white/40 leading-snug">{p.desc}</p>
                            </div>
                        );
                    })}
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-1">
                    <Button
                        size="lg"
                        onClick={openForge}
                        className="cursor-pointer gap-2 rounded-2xl bg-indigo-500/25 border border-indigo-400/40 text-indigo-100 hover:bg-indigo-500/35 transition-all duration-200 shadow-[0_0_20px_rgba(99,102,241,0.15)] w-full sm:w-auto"
                    >
                        <Sparkles className="w-4 h-4" />
                        Abrir la Fragua
                    </Button>
                    <Link href="/dashboard" className="w-full sm:w-auto">
                        <Button
                            size="lg"
                            variant="outline"
                            className="cursor-pointer gap-2 rounded-2xl border-white/15 bg-white/[0.03] hover:bg-white/[0.08] transition-colors duration-200 w-full"
                        >
                            <LayoutDashboard className="w-4 h-4" />
                            Ver mis widgets en el Dashboard
                        </Button>
                    </Link>
                </div>
            </div>
        </div>
    );
}

// ── Editor Universal (dispara el host global 'starseed:open-editor') ──────────

function EditorPanel() {
    const openEditor = useCallback(() => {
        if (typeof window === "undefined") return;
        window.dispatchEvent(new CustomEvent("starseed:open-editor"));
    }, []);

    return (
        <div className="mx-auto w-full max-w-3xl">
            <div className="rounded-3xl border border-violet-500/25 bg-white/[0.04] backdrop-blur-xl p-5 sm:p-8 text-center space-y-5">
                <div className="mx-auto w-14 h-14 rounded-full bg-gradient-to-br from-violet-500/30 to-fuchsia-600/30 border border-violet-400/30 flex items-center justify-center shadow-[0_0_25px_rgba(139,92,246,0.25)]">
                    <Pencil className="w-7 h-7 text-violet-200" />
                </div>
                <div>
                    <h3 className="text-xl font-light text-white">Editor Universal</h3>
                    <p className="text-sm text-white/45 mt-1 max-w-md mx-auto">
                        La puerta única para editar cualquier sección del OS: diseño y
                        estilos, disposición, funcionamiento, con IA o con código, e
                        importar desde la Biblioteca.
                    </p>
                </div>
                <Button
                    size="lg"
                    onClick={openEditor}
                    className="cursor-pointer gap-2 rounded-2xl bg-violet-500/25 border border-violet-400/40 text-violet-100 hover:bg-violet-500/35 transition-all duration-200 shadow-[0_0_20px_rgba(139,92,246,0.15)] w-full sm:w-auto min-h-[44px]"
                >
                    <Pencil className="w-4 h-4" />
                    Abrir el Editor Universal
                </Button>
            </div>
        </div>
    );
}

// ── PestanaContenida: muestra el panel correspondiente a un área de pestaña ───

function PestanaContenida({ areaId, initialDest, initialGeo }: { 
    areaId: AreaId; 
    initialDest?: string;
    initialGeo?: { lat: number; lng: number } | null;
}) {
    const dest = initialDest as CreationDest | undefined;
    switch (areaId) {
        case "lienzo":
            return <LienzoComposer initialDest={dest} initialGeo={initialGeo ?? undefined} />;
        case "editor":
            return <EditorPanel />;
        case "fragua":
            return <FraguaPanel />;
        case "pizarras":
            return <PizarrasPanel />;
        case "publicar":
            return <PestanaPublicacion initialDest={dest} />;
        case "entidades":
            return <PestanaCreadores />;
        default:
            return <div className="h-full flex items-center justify-center text-white/45">Pestaña vacía</div>;
    }
}

// ── Menú de pestaña (renombrar, ocultar, abrir en ventana) ──────────────────

function MenuPestana({
    pestana,
    onRenombrar,
    onOcultar,
    onAbrirVentana,
}: {
    pestana: PestanaCreacion;
    onRenombrar: (nuevoNombre: string) => void;
    onOcultar: () => void;
    onAbrirVentana: () => void;
}) {
    return (
        <div className="flex gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="rounded-full p-1 hover:bg-white/10 transition-colors"
            title="Renombrar"
            onClick={() => {
              const nuevo = prompt("Nuevo nombre:", pestana.nombre);
              if (nuevo && nuevo.trim()) onRenombrar(nuevo.trim());
            }}
          >
            <Edit3 className="w-4 h-4 text-white/40" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="rounded-full p-1 hover:bg-white/10 transition-colors"
            title="Ocultar"
            onClick={onOcultar}
          >
            <EyeOff className="w-4 h-4 text-white/40" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            className="rounded-full p-1 hover:bg-white/10 transition-colors"
            title="Abrir en ventana"
            onClick={onAbrirVentana}
          >
            <LayoutDashboard className="w-4 h-4 text-white/40" />
          </Button>
        </div>
    );
}

// ── Centro de Creación ───────────────────────────────────────────────────────

export function CreationCenter() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const [area, setArea] = useState<AreaId>(() => {
        const urlArea = searchParams.get("area");
        return urlArea ? mapearAreaAId(urlArea) : "lienzo";
    });
    const dest: CreationDest | null = parseDestParam(searchParams.get("dest"));
    // Geo opcional (?geo=lat,lng) enviada por el Mapa del Hub ("Crear aquí").
    const initialGeo = parseGeoParam(searchParams.get("geo"));

    // Cargar pestanas del almacenamiento (o por defecto) y sincronizar el área.
    const [pestanas, setPestanas] = useState<PestanaCreacion[]>(() => cargarPestanas());

    // Sincroniza el área activa con la pestaña seleccionada cuando cambian las pestanas.
    useEffect(() => {
        if (pestanas.length > 0) {
            const pestanaConArea = pestanas.find((p) => areaIdDePestana(p) === area);
            if (!pestanaConArea) setArea(areaIdDePestana(pestanas[0]));
        }
    }, [pestanas, area]);

    const switchArea = useCallback(
        (next: AreaId) => {
            setArea(next);
            const q = new URLSearchParams();
            q.set("area", next);
            const d = parseDestParam(searchParams.get("dest"));
            if (next === "publicar" && d) q.set("dest", d);
            router.replace(`/crear?${q.toString()}`, { scroll: false });
        },
        [router, searchParams],
    );

    return (
        <div className="mx-auto w-full max-w-6xl space-y-6">
            {/* Cabecera */}
            <header className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-bold font-headline flex items-center gap-2.5">
                    <span className="inline-flex w-9 h-9 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 items-center justify-center shadow-[0_0_18px_rgba(16,185,129,0.15)]">
                        <Sparkles className="w-5 h-5 text-emerald-300" />
                    </span>
                    Centro de Creación
                </h1>
                <p className="text-sm text-white/45">
                    El eje Horizon del Menú StarSeed: crea publicaciones, widgets,
                    pizarras y entidades desde un solo lugar.
                </p>
            </header>

{/* Pestañas de áreas */}
            <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {pestanas.length > 0 ? (
                  <>{pestanas.map((p) => (
                    <div key={p.id} className="relative">
                      <button
                        type="button"
                        onClick={() => setArea(areaIdDePestana(p))}
                        className={cn(
                            "flex h-full w-full flex-col items-start gap-1 rounded-2xl border p-3 sm:p-4 text-left transition-all duration-200 cursor-pointer",
                            area === areaIdDePestana(p)
                                ? "border-emerald-400/50 bg-emerald-500/10 text-emerald-100 shadow-[0_0_22px_rgba(16,185,129,0.12)]"
                                : "border-white/10 bg-white/[0.06] hover:text-white/85",
                        )}
                      >
                        <Sparkles className={cn("w-4 h-4", area === areaIdDePestana(p) ? "text-emerald-300" : "text-white/40")} />
                            <span className="text-xs sm:text-sm font-medium leading-tight">{p.nombre}</span>
                          </button>
                      <div
                        className="absolute right-2 top-2 rounded-lg px-2 py-1 text-[10px] text-white/50 hover:bg-white/10 hover:text-white/85 cursor-pointer transition-colors"
                        title="Menú de pestaña"
                      >
                        <MenuPestana
                          pestana={p}
                          onRenombrar={(nuevoNombre) => {
                            renombrarPestana(p.id, nuevoNombre);
                            setArea(areaIdDePestana({
                              ...p,
                              nombre: nuevoNombre,
                            }));
                          }}
                          onOcultar={() => ocultarPestana(p.id)}
                          onAbrirVentana={() => window.dispatchEvent(abrirHerramientaCreacion(p.id, { ventana: true }))}
                        />
                      </div>
                    </div>
                  ))}
                  <div
                    key="nuevo"
                    onClick={() => {
                      const nueva: PestanaCreacion = {
                        id: `personal-${Date.now()}`,
                        nombre: "Nueva herramienta",
                        icono: "Sparkles",
                        area: "lienzo",
                        ruta: "/crear?area=lienzo",
                        visible: true,
                        orden: pestanas.length,
                        origen: "cuenta",
                        esPersonalizada: true,
                      };
                      const pestanasActualizadas = [...pestanas, nueva];
                      guardarPestanas(pestanasActualizadas);
                      setArea("lienzo");
                    }}
                    className="relative cursor-pointer select-none"
                  >
                    <Button
                      size="icon"
                      variant="outline"
                      className="rounded-full p-2 hover:bg-white/10 transition-colors"
                      title="Añadir nueva pestaña"
                    >
                      <Sparkles className="w-4 h-4 text-white/40" />
                    </Button>
                    <div
                      className="absolute right-2 top-2 rounded-lg px-2 py-1 text-[10px] text-white/50 hover:bg-white/10 hover:text-white/85 cursor-pointer transition-colors"
                      title="Añadir nueva pestaña"
                    >
                      +</div>
                  </div>
                  </>
                ) : (
                  <div className="col-span-5 text-center text-white/45 py-8">No hay pestañas guardadas. Haz + para añadir.</div>
                )}
            </nav>

            {/* Área activa */}
            <div className="min-h-[320px]">
              {pestanas.length > 0 && (
                <PestanaContenida
                  areaId={areaIdDePestana(
                    pestanas.find((p) => area === areaIdDePestana(p)) || pestanas[0]
                  )}
                  initialDest={dest ?? undefined}
                  initialGeo={initialGeo ?? undefined}
                />
              )}
            </div>

            {/* Crear entidades (siempre visible) */}
            <EntityCreationRow area={area} />
        </div>
    );
}
