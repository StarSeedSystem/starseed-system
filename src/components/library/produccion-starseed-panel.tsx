"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  Film,
  BookOpen,
  Share2,
  Users,
  MessageSquare,
  Lightbulb,
  FileText,
  FolderOpen,
  ExternalLink,
  Brain,
  Sparkles,
  ChevronRight,
  ChevronDown,
  Loader2,
  CheckCircle,
  AlertCircle,
  Clock,
  PauseCircle,
  type LucideIcon,
} from "lucide-react";
import type {
  CategoriaProduccion,
  CasoProduccion,
  CategoriaConProyectos,
  CapaProduccionIndex,
  ResumenCaso,
} from "@/lib/capas-personales/produccion-starseed/types";
import {
  getCapaProduccionIndex,
  getCasosByCategoria,
  getAllCasos,
  getEtapasParaCategoria,
  estadoOrden,
  faseLabel,
  barraFase,
  CATEGORIAS_PRODUCCION,
} from "@/lib/capas-personales/produccion-starseed";
import { useMallaNeuronasEstado } from "@/lib/network/malla-neuronas";

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  Film,
  BookOpen,
  Share2,
  Users,
  MessageSquare,
  Lightbulb,
  Brain,
  Sparkles,
};

function CategoriaIcon({ nombre }: { nombre: string }) {
  const Icon = ICON_MAP[nombre] ?? Sparkles;
  return <Icon className="w-5 h-5 text-fuchsia-300" />;
}

const ESTADO_ICONS: Record<string, LucideIcon> = {
  "✅": CheckCircle,
  "🔄": Loader2,
  "🟡": AlertCircle,
  "⏸": PauseCircle,
  "en-desarrollo": Clock,
};

const ETAPA_ICONS: Record<string, LucideIcon> = {
  "00-ficha-plan": FileText,
  "01-guion": FileText,
  "02-storyboard": Sparkles,
  "03-plan-escenas": Brain,
  "04-bocetos-blender": Sparkles,
  "05-referencias": BookOpen,
  "06-assets": FolderOpen,
  "07-higgsfield": Brain,
  "08-montaje-finales": Film,
  "09-publicacion-difusion": Share2,
  "01-investigacion-canal": Brain,
  "02-mensajes": MessageSquare,
  "03-respuestas-seguimiento": ChevronRight,
};

interface ProduccionStarSeedPanelProps {
  /** Callback cuando se abre una ficha desde el botón "Ficha" */
  onOpenFicha?: (caso: CasoProduccion) => void;
  /** Si está en modo compacto (para usar dentro de tabs) */
  compact?: boolean;
}

export function ProduccionStarSeedPanel({ onOpenFicha, compact = false }: ProduccionStarSeedPanelProps) {
  const [categoriaAbierta, setCategoriaAbierta] = useState<CategoriaProduccion | null>(null);
  const [casoExpandido, setCasoExpandido] = useState<string | null>(null);
  const [indiceNeurona, setIndiceNeurona] = useState<CapaProduccionIndex | null>(null);
  const [cargandoNeurona, setCargandoNeurona] = useState(true);
  const [errorNeurona, setErrorNeurona] = useState<string | null>(null);
  const [usandoFallback, setUsandoFallback] = useState(false);

  const { misDispositivos } = useMallaNeuronasEstado();

  const hayNeuronasOnline = useMemo(() => {
    return misDispositivos.some((d) => d.online && !d.esEsteDispositivo && d.enlace.estado === "conectado");
  }, [misDispositivos]);

  const cargarDesdeNeurona = useCallback(async () => {
    if (!hayNeuronasOnline) {
      setCargandoNeurona(false);
      setUsandoFallback(true);
      return;
    }

    try {
      setCargandoNeurona(true);
      setErrorNeurona(null);

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const respuesta = await fetch("/api/capas-personales/produccion-starseed", {
        signal: controller.signal,
        cache: "no-store",
      });

      clearTimeout(timeout);

      if (respuesta.ok) {
        const data = await respuesta.json();
        setIndiceNeurona(data);
        setUsandoFallback(false);
      } else {
        throw new Error(`HTTP ${respuesta.status}`);
      }
    } catch (e) {
      const mensaje = e instanceof Error ? e.message : "Error desconocido";
      setErrorNeurona(mensaje);
      setUsandoFallback(true);
    } finally {
      setCargandoNeurona(false);
    }
  }, [hayNeuronasOnline]);

  useEffect(() => {
    cargarDesdeNeurona();
  }, [cargarDesdeNeurona]);

  const indiceLocal = useMemo(() => getCapaProduccionIndex(), []);
  const indice = indiceNeurona ?? indiceLocal;

  const categoriasConDatos = useMemo((): CategoriaConProyectos[] => {
    return CATEGORIAS_PRODUCCION.map((cat) => {
      const casos = getCasosByCategoria(cat.id);
      return {
        id: cat.id,
        label: cat.label,
        icon: cat.icon,
        descripcion: cat.descripcion,
        proyectos: casos.map((caso) => ({
          id: caso.id,
          numero: caso.numero,
          nombre: caso.nombre,
          categoria: caso.categoria,
          casos: [caso],
        })),
      };
    });
  }, []);

  const totalCasos = indice.resumenCasos.length;
  const casosCompletados = indice.resumenCasos.filter((c) => c.estado === "✅").length;
  const casosEnProgreso = indice.resumenCasos.filter((c) => c.estado === "🔄" || c.estado === "🟡").length;
  const casosPendientes = indice.resumenCasos.filter((c) => c.estado === "⏸" || c.estado === "en-desarrollo").length;

  const toggleCategoria = (catId: CategoriaProduccion) => {
    setCategoriaAbierta((prev) => (prev === catId ? null : catId));
  };

  const toggleCaso = (casoId: string) => {
    setCasoExpandido((prev) => (prev === casoId ? null : casoId));
  };

  const handleAbrirFicha = (caso: CasoProduccion) => {
    if (onOpenFicha) {
      onOpenFicha(caso);
    } else if (caso.ficha.url) {
      window.open(caso.ficha.url, "_blank", "noopener,noreferrer");
    }
  };

  const handleAbrirDrive = (url: string) => {
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleAbrirNeurona = (caso: CasoProduccion) => {
    if (hayNeuronasOnline) {
      window.open(`/malla?caso=${caso.id}`, "_blank", "noopener,noreferrer");
    } else {
      handleAbrirDrive(caso.drive.url);
    }
  };

  const EstadoBadge = ({ estado }: { estado: string }) => {
    const Icon = ESTADO_ICONS[estado] ?? Clock;
    const colores: Record<string, string> = {
      "✅": "border-emerald-400/30 bg-emerald-500/10 text-emerald-300",
      "🔄": "border-cyan-400/30 bg-cyan-500/10 text-cyan-300",
      "🟡": "border-amber-400/30 bg-amber-500/10 text-amber-300",
      "⏸": "border-white/15 bg-white/5 text-white/70",
      "en-desarrollo": "border-violet-400/30 bg-violet-500/10 text-violet-300",
    };
    return (
      <Badge variant="outline" className={cn("gap-1 text-xs", colores[estado] ?? colores["en-desarrollo"])}>
        <Icon className="h-3 w-3" />
        {estado}
      </Badge>
    );
  };

  if (compact) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/20">
            <Sparkles className="w-5 h-5 text-fuchsia-300" />
          </div>
          <div>
            <h3 className="font-semibold text-white">Producción StarSeed</h3>
            <p className="text-xs text-muted-foreground">
              {totalCasos} proyectos · {casosCompletados} completados · {casosEnProgreso} en curso · {casosPendientes} pendientes
            </p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categoriasConDatos.map((cat) => (
            <GlassCard
              key={cat.id}
              variant="hover"
              className="flex flex-col gap-3 p-4 cursor-pointer transition-all hover:border-fuchsia-400/30"
              onClick={() => toggleCategoria(cat.id)}
            >
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-fuchsia-500/10">
                  <CategoriaIcon nombre={cat.icon} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-white truncate">{cat.label}</p>
                  <p className="text-xs text-muted-foreground">{cat.proyectos.length} proyecto(s)</p>
                </div>
                <ChevronRight className="w-4 h-4 text-muted-foreground" />
              </div>
              <div className="flex items-center gap-2 text-xs">
                <EstadoBadge estado="✅" />
                <span className="text-emerald-300">{casosCompletados}</span>
                <EstadoBadge estado="🔄" />
                <span className="text-cyan-300">{casosEnProgreso}</span>
                <EstadoBadge estado="en-desarrollo" />
                <span className="text-violet-300">{casosPendientes}</span>
              </div>
            </GlassCard>
          ))}
        </div>
        {usandoFallback && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 text-xs text-amber-200">
            <AlertCircle className="w-3 h-3 inline mr-1" /> Modo local: la neurona no respondió, se muestran enlaces de Drive.
          </div>
        )}
      </div>
    );
  }

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-fuchsia-500/15 border border-fuchsia-500/20">
            <Sparkles className="w-6 h-6 text-fuchsia-300" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Producción StarSeed</h2>
            <p className="text-sm text-muted-foreground">
              Capa personal local-first · {totalCasos} proyectos organizados en 7 categorías · Índice servido por la neurona del dueño
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <GlassCard className="p-3 text-center">
            <p className="text-2xl font-bold text-emerald-300">{casosCompletados}</p>
            <p className="text-xs text-muted-foreground">Completados</p>
          </GlassCard>
          <GlassCard className="p-3 text-center">
            <p className="text-2xl font-bold text-cyan-300">{casosEnProgreso}</p>
            <p className="text-xs text-muted-foreground">En curso</p>
          </GlassCard>
          <GlassCard className="p-3 text-center">
            <p className="text-2xl font-bold text-violet-300">{casosPendientes}</p>
            <p className="text-xs text-muted-foreground">Pendientes</p>
          </GlassCard>
          <GlassCard className="p-3 text-center">
            <p className="text-2xl font-bold text-white">{totalCasos}</p>
            <p className="text-xs text-muted-foreground">Total</p>
          </GlassCard>
        </div>

        {cargandoNeurona && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Consultando neurona del dueño…
          </div>
        )}

        {errorNeurona && !cargandoNeurona && (
          <div className="rounded-xl border border-rose-400/30 bg-rose-500/5 p-3 text-xs text-rose-200">
            <AlertCircle className="w-3 h-3 inline mr-1" />
            No se pudo contactar la neurona: {errorNeurona}. Mostrando datos locales y enlaces de Drive.
          </div>
        )}

        {usandoFallback && !cargandoNeurona && !errorNeurona && (
          <div className="rounded-xl border border-amber-400/30 bg-amber-500/5 p-3 text-xs text-amber-200">
            <AlertCircle className="w-3 h-3 inline mr-1" />
            Modo local: la neurona no está disponible. Se muestran enlaces de Drive.{" "}
            <Button variant="ghost" size="sm" className="ml-2 h-6 px-2 text-xs" onClick={cargarDesdeNeurona}>
              Reintentar
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-4">
          {categoriasConDatos.map((cat) => {
            const casos = getCasosByCategoria(cat.id);
            const abiertos = casos.filter((c) => c.estado !== "✅" && c.estado !== "en-desarrollo").length;
            const estaAbierta = categoriaAbierta === cat.id;

            return (
              <GlassCard key={cat.id} className="overflow-hidden">
                <button
                  type="button"
                  onClick={() => toggleCategoria(cat.id)}
                  className="w-full flex items-center gap-3 p-4 cursor-pointer hover:bg-white/5 transition-colors"
                >
                  <div className="p-2 rounded-xl bg-fuchsia-500/10">
                    <CategoriaIcon nombre={cat.icon} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-white">{cat.label}</p>
                    <p className="text-xs text-muted-foreground">{cat.descripcion}</p>
                  </div>
                  <div className="flex items-center gap-3 text-xs">
                    <EstadoBadge estado="✅" />
                    <span className="text-emerald-300">{casos.filter((c) => c.estado === "✅").length}</span>
                    <EstadoBadge estado="🔄" />
                    <span className="text-cyan-300">{casos.filter((c) => c.estado === "🔄").length}</span>
                    <EstadoBadge estado="🟡" />
                    <span className="text-amber-300">{casos.filter((c) => c.estado === "🟡").length}</span>
                    <EstadoBadge estado="en-desarrollo" />
                    <span className="text-violet-300">{casos.filter((c) => c.estado === "en-desarrollo").length}</span>
                  </div>
                  <ChevronDown
                    className={cn("w-4 h-4 text-muted-foreground transition-transform", estaAbierta && "rotate-180")}
                  />
                </button>

                {estaAbierta && (
                  <div className="border-t border-white/10 p-4 space-y-4">
                    {casos
                      .sort((a, b) => estadoOrden(a.estado) - estadoOrden(b.estado) || a.numero - b.numero)
                      .map((caso) => {
                        const estaExpandido = casoExpandido === caso.id;
                        const etapas = getEtapasParaCategoria(caso.categoria);

                        return (
                          <GlassCard
                            key={caso.id}
                            intensity="low"
                            className={cn(
                              "overflow-hidden transition-all duration-200",
                              estaExpandido ? "border-fuchsia-400/30" : ""
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => toggleCaso(caso.id)}
                              className="w-full flex items-start gap-4 p-3 cursor-pointer hover:bg-white/5 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-[60px]">
                                <EstadoBadge estado={caso.estado} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-xs text-fuchsia-300">#{caso.numero.toString().padStart(2, "0")}</span>
                                  <h4 className="font-semibold text-white truncate">{caso.nombre}</h4>
                                  <Badge variant="outline" className="border-fuchsia-400/30 text-fuchsia-300 text-[10px]">
                                    {faseLabel(caso.fase)}
                                  </Badge>
                                </div>
                                <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                  <span className="font-mono">{barraFase(caso.fase)}</span>
                                  <span>· Siguiente: {caso.siguientePaso}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Button
                                  size="sm"
                                  variant={caso.ficha.existe ? "default" : "outline"}
                                  className="gap-1.5 h-8"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAbrirFicha(caso);
                                  }}
                                  disabled={!caso.ficha.existe}
                                >
                                  <FileText className="w-3.5 h-3.5" /> Ficha
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="gap-1.5 h-8"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAbrirDrive(caso.drive.url);
                                  }}
                                >
                                  <FolderOpen className="w-3.5 h-3.5" /> Drive
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={cn("gap-1.5 h-8", hayNeuronasOnline ? "" : "opacity-60")}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleAbrirNeurona(caso);
                                  }}
                                  disabled={!hayNeuronasOnline && caso.estado === "en-desarrollo"}
                                >
                                  <Brain className="w-3.5 h-3.5" /> Neurona
                                </Button>
                              </div>
                              <ChevronDown
                                className={cn("w-4 h-4 text-muted-foreground shrink-0 transition-transform", estaExpandido && "rotate-180")}
                              />
                            </button>

                            {estaExpandido && (
                              <div className="border-t border-white/10 p-4 space-y-4 bg-black/20">
                                <div className="grid gap-2 sm:grid-cols-2">
                                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Enlace Drive</p>
                                    <a
                                      href={caso.drive.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-xs text-cyan-300 hover:underline cursor-pointer truncate block"
                                    >
                                      {caso.drive.url}
                                    </a>
                                  </div>
                                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Ruta Maggabox</p>
                                    <p className="text-xs text-white/70 font-mono truncate">{caso.maggabox.ruta}</p>
                                  </div>
                                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Proyecto Higgsfield</p>
                                    <p className="text-xs text-white/70 font-mono">{caso.higgsfield.proyectoId}</p>
                                  </div>
                                  <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                                    <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Carpeta Higgsfield</p>
                                    <p className="text-xs text-white/70 font-mono truncate">{caso.higgsfield.carpetaId}</p>
                                  </div>
                                </div>

                                <div className="rounded-xl border border-white/10 bg-white/5 p-3">
                                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">Etapas del proyecto</p>
                                  <div className="flex flex-wrap gap-1.5">
                                    {etapas.map((etapa) => {
                                      const Icon = ETAPA_ICONS[etapa.id] ?? FileText;
                                      const completada = etapa.orden < caso.fase;
                                      const actual = etapa.orden === caso.fase;
                                      return (
                                        <button
                                          key={etapa.id}
                                          type="button"
                                          disabled
                                          className={cn(
                                            "flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-colors",
                                            completada
                                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-400/30"
                                              : actual
                                              ? "bg-cyan-500/15 text-cyan-300 border border-cyan-400/30"
                                              : "bg-white/5 text-white/50 border border-white/10"
                                          )}
                                        >
                                          <Icon className="w-3 h-3" />
                                          <span>{etapa.label}</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                <div className="flex flex-wrap gap-2">
                                  <Button
                                    size="sm"
                                    variant={caso.ficha.existe ? "default" : "outline"}
                                    className="gap-1.5"
                                    onClick={handleAbrirFicha}
                                    disabled={!caso.ficha.existe}
                                  >
                                    <FileText className="w-3.5 h-3.5" /> Abrir ficha
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="gap-1.5"
                                    onClick={() => handleAbrirDrive(caso.drive.url)}
                                  >
                                    <FolderOpen className="w-3.5 h-3.5" /> Abrir en Drive
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className={cn("gap-1.5", hayNeuronasOnline ? "" : "opacity-60")}
                                    onClick={() => handleAbrirNeurona(caso)}
                                    disabled={!hayNeuronasOnline}
                                  >
                                    <Brain className="w-3.5 h-3.5" /> Abrir en neurona
                                  </Button>
                                  {caso.guion.existe && (
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="gap-1.5"
                                      onClick={() => window.open(caso.guion.url!, "_blank", "noopener,noreferrer")}
                                    >
                                      <FileText className="w-3.5 h-3.5" /> Ver guion
                                    </Button>
                                  )}
                                </div>
                              </div>
                            )}
                          </GlassCard>
                        );
                      })}
                  </div>
                )}
              </GlassCard>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export default ProduccionStarSeedPanel;