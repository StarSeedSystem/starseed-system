"use client";

// src/components/creacion/centro-creacion.tsx
// ─────────────────────────────────────────────────────────────────────────────
// CENTRO DE CREACIÓN (/crear) — barra de pestañas con menú, cambio de área,
// búsqueda de herramientas, arrastrar para ordenar.
// ─────────────────────────────────────────────────────────────────────────────

import { useCallback, useEffect, useState, useRef } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";
import { Sparkles, Edit3, EyeOff, LayoutDashboard, Search, X } from "lucide-react";
import { pestanasPorDefecto, type PestanaCreacion } from "@/lib/creacion/pestanas";
import { areaIdDePestana, mapearAreaAId, type AreaId } from "@/lib/creacion/centro-creacion-puro";
import { type CreationDest } from "@/components/creation/creation-config";

type AreaTool = "lienzo" | "editor" | "fragua" | "pizarras" | "publicar" | "entidades";

interface PestanaContenidaProps {
  areaId: AreaTool;
  initialDest?: CreationDest;
}

function PestanaContenida({ areaId, initialDest }: PestanaContenidaProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
      <h3 className="text-lg font-medium text-white/90 mb-3">{areaId.charAt(0).toUpperCase() + areaId.slice(1)}</h3>
      <p className="text-sm text-white/45">
        Contenido de {areaId}
        {initialDest && ` · Destino: ${initialDest}`}
      </p>
    </div>
  );
}

function cargarPestanas(): PestanaCreacion[] {
  try {
    const almacen = typeof localStorage !== "undefined" ? localStorage : null;
    const guardadas = almacen ? JSON.parse(almacen.getItem("starseed.creacion.pestanas.v1") ?? "[]") as PestanaCreacion[] : [];
    const defecto = pestanasPorDefecto();
    const mapa = new Map<string, PestanaCreacion>();
    for (const p of defecto) mapa.set(p.id, p);
    for (const p of guardadas) mapa.set(p.id, p);
    return Array.from(mapa.values()).sort((a, b) => a.orden - b.orden);
  } catch {
    return pestanasPorDefecto();
  }
}

export function CreationCenter() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [area, setArea] = useState<AreaTool>(() => {
    const urlArea = searchParams.get("area");
    if (!urlArea) return "lienzo";
    const mapped = mapearAreaAId(urlArea);
    return mapped as AreaTool;
  });
  const [pestanas, setPestanas] = useState<PestanaCreacion[]>(() => cargarPestanas());
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (pestanas.length > 0) {
      const pestanaConArea = pestanas.find((p) => areaIdDePestana(p) === area);
      if (!pestanaConArea && pestanas.length > 0) setArea(areaIdDePestana(pestanas[0]) as AreaTool);
    }
  }, [pestanas, area]);

  const handleSwitchArea = useCallback((next: AreaTool) => {
    setArea(next);
    const q = new URLSearchParams();
    q.set("area", next);
    const dest = searchParams.get("dest");
    if (dest) q.set("dest", dest);
    router.replace(`/crear?${q.toString()}`, { scroll: false });
  }, [router, searchParams]);

  const handleRenombrar = (id: string) => {
    const p = pestanas.find((p) => p.id === id);
    if (!p) return;
    const nuevo = prompt("Nuevo nombre:", p.nombre);
    if (nuevo?.trim()) {
      const actualizadas = pestanas.map((pest) => pest.id === id ? { ...pest, nombre: nuevo.trim() } : pest);
      setPestanas(actualizadas);
      localStorage.setItem("starseed.creacion.pestanas.v1", JSON.stringify(actualizadas));
    }
  };

  const handleOcultar = (id: string) => {
    const actualizadas = pestanas.map((pest) => pest.id === id ? { ...pest, visible: false } : pest);
    setPestanas(actualizadas.filter((p) => p.visible));
  };

  const handleAbrirVentana = (id: string) => {
    window.dispatchEvent(new CustomEvent("starseed:creacion:abrir", { detail: { id, ventana: true } }));
  };

  const handleNuevaPestana = () => {
    const nueva: PestanaCreacion = {
      id: `personal-${Date.now()}`, nombre: "Nueva herramienta", icono: "Sparkles",
      area: "lienzo", ruta: "/crear?area=lienzo", visible: true, orden: pestanas.length,
      origen: "cuenta", esPersonalizada: true,
    };
    const actualizadas = [...pestanas, nueva];
    setPestanas(actualizadas);
    localStorage.setItem("starseed.creacion.pestanas.v1", JSON.stringify(actualizadas));
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6">
      <header>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <Sparkles className="text-emerald-300" /> Centro de Creación
        </h1>
        <p className="text-sm text-white/45">El eje Horizon: crea, edita y publica.</p>
      </header>

      {/* Barra de pestañas con drag-drop */}
      <nav className="flex gap-2 overflow-x-auto pb-2" aria-label="Pestañas del Centro de Creación">
        {pestanas.filter((p) => p.visible).map((p, idx) => (
          <div
            key={p.id}
            draggable
            onDragStart={(e) => { setDragIdx(idx); e.dataTransfer.setData("text/plain", p.id); }}
            onDragEnd={() => setDragIdx(null)}
          >
            <button
              type="button"
              onClick={() => handleSwitchArea(areaIdDePestana(p) as AreaTool)}
              className={cn(
                "flex items-center gap-2 px-4 py-2 rounded-xl border text-sm font-medium transition-all",
                area === areaIdDePestana(p)
                  ? "bg-emerald-500/10 border-emerald-400 text-emerald-100"
                  : "bg-white/5 border-white/10 text-white/70 hover:text-white"
              )}
            >
              <Sparkles className="w-4 h-4" />
              {p.nombre}
            </button>

            {/* Menú StarSeed (4 bordes) */}
            <div className="absolute -top-9 right-2 flex gap-1 bg-popover/95 backdrop-blur-sm border border-border rounded-lg p-1">
              <button
                type="button"
                onClick={() => handleRenombrar(p.id)}
                className="grid size-6 place-items-center rounded-md text-white/50 hover:text-white hover:bg-white/10"
                title="Renombrar"
                aria-label="Renombrar pestaña"
              >
                <Edit3 className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => handleOcultar(p.id)}
                className="grid size-6 place-items-center rounded-md text-white/50 hover:text-white hover:bg-white/10"
                title="Ocultar"
                aria-label="Ocultar pestaña"
              >
                <EyeOff className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => handleAbrirVentana(p.id)}
                className="grid size-6 place-items-center rounded-md text-white/50 hover:text-white hover:bg-white/10"
                title="Abrir en ventana"
                aria-label="Abrir en ventana"
              >
                <LayoutDashboard className="w-3 h-3" />
              </button>
            </div>
          </div>
        ))}
      </nav>

      {/* Botón + para nueva pestaña */}
      <button
        type="button"
        onClick={handleNuevaPestana}
        className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-dashed border-white/20 text-white/60 hover:text-white cursor-pointer"
        aria-label="Añadir nueva pestaña"
      >
        <Sparkles className="w-4 h-4" />
        + Añadir pestaña
      </button>

      {/* Contenido de la herramienta activa */}
      <PestanaContenida
        areaId={area}
        initialDest={searchParams.get("createEntity") ? undefined : undefined}
      />
    </div>
  );
}