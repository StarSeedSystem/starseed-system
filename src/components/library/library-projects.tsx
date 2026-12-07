"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, ChevronRight, ExternalLink, FileText, Folder, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { FilePreview } from "@/components/files/file-preview";
import {
  CAPA_PRODUCCION,
  esCapaProduccion,
  formatoVistaPorNombre,
  migasDeRuta,
  mimeCapaPorNombre,
  resolverUbicacionCapa,
  type EntradaCapa,
  type ListadoCapa,
} from "@/lib/library/capa-navegacion";
import {
  type ProduccionStarSeed,
  CATEGORIAS_PRODUCCION,
  obtenerEstadoDisplay,
} from "@/lib/library/store";

const CATEGORIAS_MAP: Record<string, { label: string; emoji: string }> = {
  peliculas: { label: "Películas y ensayos", emoji: "🎬" },
  explicativos: { label: "Explicativos del OS", emoji: "📖" },
  redes: { label: "Redes y piezas cortas", emoji: "🔗" },
  identidad: { label: "Identidad y personajes", emoji: "👤" },
  alcance: { label: "Alcance y comunidad", emoji: "🌍" },
  "banco-ideas": { label: "Banco de ideas", emoji: "💡" },
};

interface LibraryProjectsProps {
  categoria?: string;
  estado?: string;
  onProjectClick?: (proyecto: ProduccionStarSeed) => void;
  /** Capa que pide el enlace del canal (`produccion-starseed`). */
  capa?: string | null;
  /** Carpeta de la capa que hay que abrir. */
  rutaInicial?: string | null;
  /** Archivo de la capa cuya vista previa hay que abrir. */
  archivoInicial?: string | null;
}

export function LibraryProjects({
  categoria,
  estado,
  onProjectClick,
  capa,
  rutaInicial,
  archivoInicial,
}: LibraryProjectsProps) {
  const capaActiva = esCapaProduccion(capa);
  const ubicacionInicial = resolverUbicacionCapa(capa, rutaInicial, archivoInicial);
  const [ruta, setRuta] = useState(ubicacionInicial?.ruta ?? "");
  const [archivo, setArchivo] = useState<string | null>(ubicacionInicial?.archivo ?? null);
  const [listado, setListado] = useState<ListadoCapa | null>(null);
  const [cargandoCapa, setCargandoCapa] = useState(false);
  const [errorCapa, setErrorCapa] = useState<string | null>(null);
  const [proyectos, setProyectos] = useState<ProduccionStarSeed[]>([]);
  const [loading, setLoading] = useState(true);
  const [sinConexion, setSinConexion] = useState(false);

  // El enlace del canal manda: al cambiar capa/ruta/archivo se reabre esa ubicación.
  useEffect(() => {
    const ubicacion = resolverUbicacionCapa(capa, rutaInicial, archivoInicial);
    if (ubicacion) {
      setRuta(ubicacion.ruta);
      setArchivo(ubicacion.archivo);
    }
  }, [capa, rutaInicial, archivoInicial]);

  // Listado real de la carpeta de la capa (local-first).
  useEffect(() => {
    if (!capaActiva) return;
    let vivo = true;
    setCargandoCapa(true);
    setErrorCapa(null);
    const params = new URLSearchParams({ ruta });
    fetch(`/api/library/produccion?${params.toString()}`, { cache: "no-store" })
      .then(async (respuesta) => {
        if (!respuesta.ok) throw new Error("No se pudo leer la carpeta");
        return (await respuesta.json()) as ListadoCapa;
      })
      .then((datos) => {
        if (vivo) setListado(datos);
      })
      .catch(() => {
        if (vivo) {
          setListado(null);
          setErrorCapa("No se pudo abrir la capa: la neurona no responde.");
        }
      })
      .finally(() => {
        if (vivo) setCargandoCapa(false);
      });
    return () => {
      vivo = false;
    };
  }, [capaActiva, ruta]);

  useEffect(() => {
    if (capaActiva) {
      setLoading(false);
      return;
    }
    const cargarProyectos = async () => {
      setLoading(true);
      try {
        const respuesta = await fetch("/api/library/produccion");
        if (!respuesta.ok) {
          throw new Error("Error al cargar proyectos");
        }
        const datos = await respuesta.json();
        setProyectos(datos.casos || []);
      } catch {
        setSinConexion(true);
      } finally {
        setLoading(false);
      }
    };

    cargarProyectos();
  }, [capaActiva]);

  const irA = (nuevaRuta: string, nuevoArchivo: string | null) => {
    setRuta(nuevaRuta);
    setArchivo(nuevoArchivo);
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    params.set("tab", "personal");
    params.set("capa", CAPA_PRODUCCION);
    if (nuevaRuta) params.set("ruta", nuevaRuta);
    else params.delete("ruta");
    if (nuevoArchivo) params.set("archivo", nuevoArchivo);
    else params.delete("archivo");
    window.history.replaceState(null, "", `${window.location.pathname}?${params.toString()}`);
  };

  const abrirEntrada = (entrada: EntradaCapa) => {
    if (entrada.tipo === "carpeta") irA(entrada.ruta, null);
    else irA(ruta, entrada.ruta);
  };

  if (capaActiva) {
    const migas = migasDeRuta(ruta);
    const nombreArchivo = archivo ? archivo.split("/").pop() ?? archivo : "";

    return (
      <Card className="border-white/10 bg-white/[0.03]">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Producción StarSeed</CardTitle>
              <CardDescription>
                Capa local-first servida por la neurona desde la Maggabox.
              </CardDescription>
            </div>
            {listado?.driveUrl && (
              <a
                href={listado.driveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Abrir en Google Drive
              </a>
            )}
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <nav aria-label="Ruta en la capa" className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={() => irA("", null)}
              className="cursor-pointer font-semibold text-emerald-200 hover:underline"
            >
              Producción StarSeed
            </button>
            {migas.map((miga) => (
              <span key={miga.ruta} className="flex items-center gap-1">
                <ChevronRight className="h-3 w-3 opacity-60" />
                <button
                  type="button"
                  onClick={() => irA(miga.ruta, null)}
                  className="cursor-pointer hover:text-white hover:underline"
                >
                  {miga.nombre}
                </button>
              </span>
            ))}
          </nav>

          {archivo ? (
            <section className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-gray-100">
                  <FileText className="h-4 w-4 text-cyan-300" /> {nombreArchivo}
                </p>
                <button
                  type="button"
                  onClick={() => irA(ruta, null)}
                  className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 px-3 text-xs text-muted-foreground hover:bg-white/5 hover:text-white"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Volver a la carpeta
                </button>
              </div>
              <FilePreview
                file={{
                  url: `/api/library/produccion?archivo=${encodeURIComponent(archivo)}`,
                  name: nombreArchivo,
                  mime: mimeCapaPorNombre(archivo),
                  type: formatoVistaPorNombre(archivo),
                }}
                context="library"
              />
            </section>
          ) : cargandoCapa ? (
            <p className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Leyendo la carpeta…
            </p>
          ) : errorCapa ? (
            <div className="rounded-xl border border-amber-400/20 bg-amber-500/5 p-4 text-sm text-amber-100">
              {errorCapa}
            </div>
          ) : listado && listado.entradas.length > 0 ? (
            <ul className="grid gap-2">
              {listado.entradas.map((entrada) => (
                <li key={entrada.ruta}>
                  <button
                    type="button"
                    onClick={() => abrirEntrada(entrada)}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 text-left transition-colors hover:border-emerald-400/30 hover:bg-emerald-500/5"
                  >
                    {entrada.tipo === "carpeta" ? (
                      <Folder className="h-5 w-5 shrink-0 text-amber-200/90" />
                    ) : (
                      <FileText className="h-5 w-5 shrink-0 text-cyan-200/90" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-100">
                        {entrada.nombre}
                      </span>
                      <span className="block text-[11px] text-muted-foreground">
                        {entrada.tipo === "carpeta" ? "Carpeta" : formatoVistaPorNombre(entrada.nombre)}
                        {entrada.tamano !== undefined
                          ? ` · ${entrada.tamano.toLocaleString("es-ES")} bytes`
                          : ""}
                      </span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-muted-foreground">
              Esta carpeta está vacía o aún no se ha espejado en la capa.
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  const proyectosFiltrados = proyectos.filter((p) => {
    if (categoria && p.categoria !== categoria) return false;
    if (estado && p.estado !== estado) return false;
    return true;
  });

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Producción StarSeed</CardTitle>
          <CardDescription>Cargando proyectos de la capa personal...</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  if (sinConexion || proyectos.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Producción StarSeed</CardTitle>
          <CardDescription>
            {sinConexion
              ? "No hay conexión a la neurona para cargar proyectos en tiempo real."
              : "No hay proyectos en la capa personal"}
          </CardDescription>
        </CardHeader>
        {sinConexion && (
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Los enlaces de Drive están disponibles en:{" "}
              <a
                href="https://drive.google.com"
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline cursor-pointer"
              >
                StarSeed Almacen
              </a>
            </p>
          </CardContent>
        )}
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Producción StarSeed</CardTitle>
        <CardDescription>Proyectos ordenados y fichas vivas</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid gap-4">
          {proyectosFiltrados.map((proyecto) => {
            const categoriaInfo = CATEGORIAS_MAP[proyecto.categoria] || CATEGORIAS_MAP["banco-ideas"];
            const estadoActual = proyecto.etapas.length > 0 ? "en-trabajo" : proyecto.estado;

            return (
              <div
                key={proyecto.id}
                className="border rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                onClick={() => onProjectClick?.(proyecto)}
              >
                <div className="flex items-start gap-3">
                  <div className="text-2xl">{categoriaInfo.emoji}</div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="font-medium text-base">{proyecto.nombre}</h3>
                      {proyecto.hay && (
                        <Badge variant="secondary" className="text-xs">
                          Instalado
                        </Badge>
                      )}
                      <Badge variant="outline" className="text-xs">
                        {obtenerEstadoDisplay(estadoActual)}
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground line-clamp-2">
                      {proyecto.falta.join(", ") || "Falta definir etapas"}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {proyecto.tags?.slice(0, 3).map((tag: string) => (
                        <Badge key={tag} variant="outline" className="text-xs">
                          #{tag}
                        </Badge>
                      ))}
                    </div>
                    {proyecto.driveLink && (
                      <a
                        href={proyecto.driveLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs text-primary hover:underline cursor-pointer mt-2"
                      >
                        <ExternalLink className="h-3 w-3" /> Ver en Drive
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

export default LibraryProjects;