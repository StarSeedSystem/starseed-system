"use client";

import { useState, useEffect, useCallback } from "react";
import { ChevronRight, Folder, FileText, Loader2, ArrowLeft, Clock } from "lucide-react";
import { VisorArchivoCapa } from "@/components/library/visor-archivo-capa";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EtapaProduccion =
  | "00-ficha"
  | "01-guion"
  | "02-storyboard"
  | "03-plan-escenas"
  | "04-bocetos-3d"
  | "05-referencias"
  | "06-assets"
  | "07-higgsfield"
  | "08-montaje"
  | "09-publicacion";

export interface ProyectoCapa {
  id: string;
  nombre: string;
  categoria: string;
  modificado: string;
}

export interface ItemCarpeta {
  nombre: string;
  tipo: "folder" | "file";
  ruta: string;
  extension?: string;
  tamaño?: number;
  modificado?: string;
  driveLink?: string;
  conteoHijos?: number;
}

interface RespuestaCarpeta {
  items: ItemCarpeta[];
  ruta: string;
  capa: string;
  actualizado: string;
  driveFolderId?: string;
  driveLink?: string;
}

const CATEGORIAS_PRODUCCION = [
  "peliculas",
  "explicativos",
  "redes",
  "identidad",
  "alcance",
  "banco-ideas",
] as const;

const ETAPAS_NUMEROS = [
  "00",
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
  "07",
  "08",
  "09",
] as const;

const STORAGE_KEY = "metagenesis-proyecto-seleccionado";

function leerSeleccionGuardada(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function guardarSeleccion(id: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignorar errores de localStorage
  }
}

function formatearFecha(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return "—";
  }
}

function esReciente(iso: string): boolean {
  try {
    const d = new Date(iso);
    const haceTresDias = Date.now() - 3 * 24 * 60 * 60 * 1000;
    return d.getTime() > haceTresDias;
  } catch {
    return false;
  }
}

function humanFileSize(bytes?: number): string {
  if (!bytes) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}

export function ArchivosPasoProyecto({ etapaActiva }: { etapaActiva: EtapaProduccion }) {
  const [proyectos, setProyectos] = useState<ProyectoCapa[]>([]);
  const [proyectoSeleccionado, setProyectoSeleccionado] = useState<string | null>(null);
  const [cargandoProyectos, setCargandoProyectos] = useState(true);
  const [items, setItems] = useState<ItemCarpeta[]>([]);
  const [rutaActual, setRutaActual] = useState<string>("");
  const [cargandoItems, setCargandoItems] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visorAbierto, setVisorAbierto] = useState<string | null>(null);
  const [historialRutas, setHistorialRutas] = useState<string[]>([]);

  // Cargar proyectos de todas las categorías
  useEffect(() => {
    let activo = true;
    const cargar = async () => {
      setCargandoProyectos(true);
      const todos: ProyectoCapa[] = [];
      for (const cat of CATEGORIAS_PRODUCCION) {
        try {
          const resp = await fetch(`/api/library/produccion?accion=carpeta&ruta=${encodeURIComponent(cat)}`, {
            cache: "no-store",
          });
          if (!resp.ok) continue;
          const data = (await resp.json()) as RespuestaCarpeta;
          for (const item of data.items) {
            if (item.tipo === "folder" && item.nombre.startsWith("#")) {
              todos.push({
                id: item.ruta,
                nombre: item.nombre,
                categoria: cat,
                modificado: item.modificado || data.actualizado,
              });
            }
          }
        } catch {
          // Ignorar errores de categoría individual
        }
      }
      if (activo) {
        todos.sort((a, b) => new Date(b.modificado).getTime() - new Date(a.modificado).getTime());
        setProyectos(todos);
        const guardado = leerSeleccionGuardada();
        const inicial = guardado && todos.some((p) => p.id === guardado) ? guardado : todos[0]?.id || null;
        setProyectoSeleccionado(inicial);
        if (inicial) guardarSeleccion(inicial);
      }
      setCargandoProyectos(false);
    };
    cargar();
    return () => {
      activo = false;
    };
  }, []);

  // Cargar items del paso dentro del proyecto seleccionado
  const cargarItemsPaso = useCallback(
    async (proyectoId: string, rutaPaso: string) => {
      setCargandoItems(true);
      setError(null);
      try {
        const resp = await fetch(
          `/api/library/produccion?accion=carpeta&ruta=${encodeURIComponent(rutaPaso)}`,
          { cache: "no-store" }
        );
        if (resp.status === 401) {
          setError("Inicia sesión como dueño de la capa");
          setItems([]);
          return;
        }
        if (resp.status === 403) {
          setError("Inicia sesión como dueño de la capa");
          setItems([]);
          return;
        }
        if (!resp.ok) throw new Error("Error al cargar la carpeta");
        const data = (await resp.json()) as RespuestaCarpeta;
        setItems(data.items);
        setRutaActual(data.ruta);
        setHistorialRutas((prev) => (prev[prev.length - 1] === data.ruta ? prev : [...prev, data.ruta]));
      } catch {
        setError("Error al cargar los archivos");
        setItems([]);
      } finally {
        setCargandoItems(false);
      }
    },
    []
  );

  // Detectar carpetas del paso y cargar la primera
  useEffect(() => {
    if (!proyectoSeleccionado || cargandoProyectos) return;
    const proyecto = proyectos.find((p) => p.id === proyectoSeleccionado);
    if (!proyecto) return;

    const numEtapa = etapaActiva.split("-")[0];
    const carpetasPaso = proyectos
      .flatMap((p) => p.id === proyectoSeleccionado ? [] : [])
      .filter(() => false); // placeholder, se filtra abajo

    // Buscar carpetas que empiezan con el número del paso dentro del proyecto
    // Usamos la API para listar el proyecto y filtrar
    let activo = true;
    const buscar = async () => {
      try {
        const resp = await fetch(
          `/api/library/produccion?accion=carpeta&ruta=${encodeURIComponent(proyectoSeleccionado)}`,
          { cache: "no-store" }
        );
        if (!resp.ok) return;
        const data = (await resp.json()) as RespuestaCarpeta;
        const carpetasDelPaso = data.items.filter(
          (item) => item.tipo === "folder" && item.nombre.startsWith(numEtapa)
        );
        if (activo && carpetasDelPaso.length > 0) {
          // Cargar la primera carpeta del paso (o todas combinadas)
          await cargarItemsPaso(proyectoSeleccionado, carpetasDelPaso[0].ruta);
        } else if (activo) {
          setItems([]);
          setRutaActual("");
          setHistorialRutas([]);
        }
      } catch {
        // Ignorar
      }
    };
    buscar();
    return () => {
      activo = false;
    };
  }, [proyectoSeleccionado, etapaActiva, cargandoProyectos, cargarItemsPaso]);

  const handleSeleccionarProyecto = (id: string) => {
    setProyectoSeleccionado(id);
    guardarSeleccion(id);
    setItems([]);
    setRutaActual("");
    setHistorialRutas([]);
  };

  const handleEntrarCarpeta = (ruta: string) => {
    cargarItemsPaso(proyectoSeleccionado!, ruta);
  };

  const handleVolver = () => {
    if (historialRutas.length <= 1) return;
    const nuevoHistorial = historialRutas.slice(0, -1);
    setHistorialRutas(nuevoHistorial);
    const rutaAnterior = nuevoHistorial[nuevoHistorial.length - 1];
    cargarItemsPaso(proyectoSeleccionado!, rutaAnterior);
  };

  const handleAbrirArchivo = (ruta: string) => {
    setVisorAbierto(ruta);
  };

  const handleCerrarVisor = () => {
    setVisorAbierto(null);
  };

  if (cargandoProyectos) {
    return (
      <div className="flex items-center justify-center p-8 text-white/50">
        <Loader2 className="w-6 h-6 animate-spin" aria-hidden />
        <span className="ml-2">Cargando proyectos…</span>
      </div>
    );
  }

  if (proyectos.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-white/50">
        No hay proyectos en la capa de producción.
      </div>
    );
  }

  const numEtapa = etapaActiva.split("-")[0];
  const etiquetaEtapa = etapaActiva.replace(/^\d{2}-/, "").replace(/-/g, " ");

  return (
    <section aria-label={`Archivos del paso ${etiquetaEtapa}`} className="space-y-4">
      {/* Selector de proyecto */}
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="proyecto-selector" className="text-sm font-medium text-white/70">
          Proyecto:
        </label>
        <select
          id="proyecto-selector"
          value={proyectoSeleccionado || ""}
          onChange={(e) => handleSeleccionarProyecto(e.target.value)}
          className="flex-1 min-w-[200px] cursor-pointer rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white/90 focus:outline-none focus:ring-2 focus:ring-trinity-violet/40"
          aria-label="Seleccionar proyecto"
        >
          {proyectos.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre} ({formatearFecha(p.modificado)})
            </option>
          ))}
        </select>
      </div>

      {/* Migas de pan */}
      {rutaActual && (
        <nav aria-label="Navegación de carpetas" className="flex flex-wrap items-center gap-1.5 text-xs text-white/50">
          <Button
            variant="ghost"
            size="sm"
            className="cursor-pointer h-6 px-2 py-0 gap-1 text-white/60 hover:text-white"
            onClick={() => handleEntrarCarpeta(proyectoSeleccionado!)}
            aria-label="Raíz del proyecto"
          >
            <span className="font-medium">Proyecto</span>
          </Button>
          {historialRutas.map((ruta, idx) => (
            <span key={ruta} className="flex items-center gap-1.5">
              <ChevronRight className="w-3 h-3 shrink-0" aria-hidden />
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "cursor-pointer h-6 px-2 py-0 gap-1 truncate max-w-[150px]",
                  idx === historialRutas.length - 1 ? "text-white font-medium" : "text-white/60 hover:text-white"
                )}
                onClick={() => {
                  const nuevoHistorial = historialRutas.slice(0, idx + 1);
                  setHistorialRutas(nuevoHistorial);
                  cargarItemsPaso(proyectoSeleccionado!, ruta);
                }}
                aria-label={ruta}
              >
                {ruta.split("/").pop() || ruta}
              </Button>
            </span>
          ))}
        </nav>
      )}

      {/* Contenido */}
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-rose-200">
          {error}
        </div>
      )}

      {cargandoItems && !error && (
        <div className="flex items-center justify-center p-8 text-white/50">
          <Loader2 className="w-6 h-6 animate-spin" aria-hidden />
          <span className="ml-2">Cargando archivos…</span>
        </div>
      )}

      {!cargandoItems && !error && items.length === 0 && (
        <div className="rounded-xl border border-dashed border-white/15 p-6 text-center text-white/50">
          Este paso aún no tiene archivos
        </div>
      )}

      {!cargandoItems && !error && items.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <article
              key={item.ruta}
              className="rounded-xl border border-white/10 bg-black/20 p-3 backdrop-blur group"
            >
              {item.tipo === "folder" ? (
                <button
                  onClick={() => handleEntrarCarpeta(item.ruta)}
                  className="w-full cursor-pointer flex items-start gap-3 p-2 rounded-lg hover:bg-white/5 transition-colors text-left"
                  aria-label={`Entrar en carpeta ${item.nombre}`}
                >
                  <Folder className="w-6 h-6 text-trinity-violet/80 shrink-0 mt-0.5" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white/90 truncate">{item.nombre}</span>
                      {item.conteoHijos !== undefined && (
                        <span className="text-[11px] text-white/40">{item.conteoHijos} items</span>
                      )}
                      {esReciente(item.modificado || "") && (
                        <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300">
                          nuevo
                        </span>
                      )}
                    </div>
                    {item.modificado && (
                      <p className="text-[11px] text-white/40 mt-0.5">
                        {formatearFecha(item.modificado)}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-white/30 shrink-0" aria-hidden />
                </button>
              ) : (
                <button
                  onClick={() => handleAbrirArchivo(item.ruta)}
                  className="w-full cursor-pointer flex items-start gap-3 p-2 rounded-lg hover:bg-white/5 transition-colors text-left"
                  aria-label={`Abrir archivo ${item.nombre}`}
                >
                  <FileText className="w-6 h-6 text-sky-400/80 shrink-0 mt-0.5" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-medium text-white/90 truncate">{item.nombre}</span>
                      {esReciente(item.modificado || "") && (
                        <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/20 text-emerald-300">
                          nuevo
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5 text-[11px] text-white/40">
                      {item.modificado && <span>{formatearFecha(item.modificado)}</span>}
                      {item.tamaño && <span>{humanFileSize(item.tamaño)}</span>}
                    </div>
                  </div>
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Visor de archivo */}
      {visorAbierto && (
        <VisorArchivoCapa ruta={visorAbierto} onCerrar={handleCerrarVisor} />
      )}
    </section>
  );
}

export default ArchivosPasoProyecto;