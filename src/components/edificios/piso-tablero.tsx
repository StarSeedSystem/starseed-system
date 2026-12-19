"use client";

/**
 * PisoTablero — Tablero 2D de un piso (EDI1205B · fase E2).
 * Carpetas y archivos dinámicos como tablas, gráficas o pizarra con datos reales.
 * Identidad Trinity Liquid Crystal, accesible, móvil, modo eco.
 */

import { useEffect, useMemo, useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import Link from "next/link";
import { UnifiedCalendar } from "@/components/calendar/unified-calendar";
import {
  FolderOpen,
  FileText,
  Table,
  BarChart2,
  RefreshCw,
  Eye,
  Settings,
  Plus,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle,
  XCircle,
  HelpCircle,
  Globe,
  CreditCard,
  Database,
  Zap,
  Wifi,
  Server,
  HardDrive,
  Cpu,
  LayoutGrid,
  List,
  Grid,
  Calendar,
  Trash2,
  Edit2,
  X,
} from "lucide-react";
import type { Piso, CarpetaDinamica, ArchivoDinamico } from "@/lib/edificios/tipos";
import type { DefinicionFuente, RespuestaFuente, MetadatosFuente, FormatoFuente } from "@/lib/edificios/fuentes";
import { obtenerFuente, formatearMetadatos } from "@/lib/edificios/fuentes";

interface PisoTableroProps {
  piso: Piso;
  fuentesDisponibles: DefinicionFuente<unknown>[];
  onActualizarPiso: (parche: { carpetas?: CarpetaDinamica[]; archivos?: ArchivoDinamico[] }) => void;
  modoEco: boolean;
}

const FORMATOS_DISPONIBLES: { id: FormatoFuente; nombre: string; icono: React.ComponentType<{ className?: string }>; descripcion: string }[] = [
  { id: "tabla", nombre: "Tabla", icono: Table, descripcion: "Filas y columnas ordenables" },
  { id: "grilla", nombre: "Grilla", icono: Grid, descripcion: "Tarjetas en cuadrícula" },
  { id: "galeria", nombre: "Galería", icono: LayoutGrid, descripcion: "Vista visual de elementos" },
  { id: "lista", nombre: "Lista", icono: List, descripcion: "Elementos uno por línea" },
  { id: "detalle", nombre: "Detalle", icono: FileText, descripcion: "Vista completa de un item" },
  { id: "calendario", nombre: "Calendario", icono: Calendar, descripcion: "Eventos en línea temporal" },
];

const ICONOS_MEDIO: Record<string, React.ComponentType<{ className?: string }>> = {
  mando: Database,
  neuronas: Zap,
  cerebros: Globe,
  organos: Cpu,
  telepatia: Wifi,
  local: HardDrive,
  recursos: CreditCard,
  servidores: Server,
};

function IndicadorEstado({ metadatos }: { metadatos: MetadatosFuente }) {
  const IconoMedio = ICONOS_MEDIO[metadatos.medio] || HelpCircle;

  if (metadatos.error) {
    return (
      <div className="flex items-center gap-1.5 text-amber-400" title={formatearMetadatos(metadatos)}>
        <AlertCircle className="h-4 w-4" />
        <span className="text-sm">Error: {metadatos.error}</span>
        <IconoMedio className="h-3.5 w-3.5" aria-hidden="true" />
      </div>
    );
  }
  if (metadatos.vacio) {
    return (
      <div className="flex items-center gap-1.5 text-white/50" title={formatearMetadatos(metadatos)}>
        <XCircle className="h-4 w-4" />
        <span className="text-sm">Sin datos</span>
        <IconoMedio className="h-3.5 w-3.5" aria-hidden="true" />
      </div>
    );
  }
  return (
    <div className="flex items-center gap-1.5 text-emerald-400" title={formatearMetadatos(metadatos)}>
      <CheckCircle className="h-4 w-4" />
      <span className="text-sm">Datos actuales</span>
      <IconoMedio className="h-3.5 w-3.5" aria-hidden="true" />
    </div>
  );
}

function VistaTabla({ datos }: { datos: unknown }) {
  if (!datos || (Array.isArray(datos) && datos.length === 0) || (typeof datos === "object" && Object.keys(datos).length === 0)) {
    return <div className="text-center py-8 text-white/40">No hay datos para mostrar</div>;
  }

  const filas = Array.isArray(datos) ? datos : [datos];
  if (filas.length === 0) return <div className="text-center py-8 text-white/40">No hay datos para mostrar</div>;

  const columnas = Object.keys(filas[0] as Record<string, unknown>);

  return (
    <div className="overflow-x-auto rounded-lg border border-white/10 bg-white/5">
      <table className="w-full text-sm" role="grid">
        <thead>
          <tr className="border-b border-white/10 bg-white/5">
            {columnas.map((col) => (
              <th key={col} className="px-3 py-2 text-left font-medium text-white/70 uppercase tracking-wider text-[11px]">
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.slice(0, 100).map((fila, i) => (
            <tr key={i} className={cn("border-b border-white/5", i % 2 === 0 && "bg-white/5")}>
              {columnas.map((col) => (
                <td key={col} className="px-3 py-2 text-white/80 truncate max-w-[200px]">
                  {String((fila as Record<string, unknown>)[col] ?? "")}
                </td>
              ))}
            </tr>
          ))}
          {filas.length > 100 && (
            <tr>
              <td colSpan={columnas.length} className="px-3 py-2 text-center text-white/40 text-sm">
                Mostrando 100 de {filas.length} filas
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function VistaGrilla({ datos }: { datos: unknown }) {
  if (!datos || (Array.isArray(datos) && datos.length === 0)) {
    return <div className="text-center py-8 text-white/40">No hay datos para mostrar</div>;
  }

  const items = Array.isArray(datos) ? datos : [datos];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.slice(0, 50).map((item, i) => (
        <Card key={i} className="border-white/10 bg-white/5">
          <CardContent className="p-4">
            <pre className="text-[10px] text-white/70 overflow-auto max-h-40 whitespace-pre-wrap">
              {JSON.stringify(item, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ))}
      {items.length > 50 && (
        <div className="col-span-full text-center text-white/40 text-sm">
          Mostrando 50 de {items.length} elementos
        </div>
      )}
    </div>
  );
}

function VistaGaleria({ datos }: { datos: unknown }) {
  if (!datos || (Array.isArray(datos) && datos.length === 0)) {
    return <div className="text-center py-8 text-white/40">No hay datos para mostrar</div>;
  }

  const items = Array.isArray(datos) ? datos : [datos];

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.slice(0, 30).map((item, i) => (
        <Card key={i} className="border-white/10 bg-white/5 relative">
          <CardContent className="p-4">
            <div className="flex items-center gap-2 mb-2">
              <FileText className="h-5 w-5 text-cyan-400" />
              <span className="font-medium text-white truncate">Elemento {i + 1}</span>
            </div>
            <pre className="text-[9px] text-white/50 overflow-auto max-h-32 whitespace-pre-wrap">
              {JSON.stringify(item, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ))}
      {items.length > 30 && (
        <div className="col-span-full text-center text-white/40 text-sm">
          Mostrando 30 de {items.length} elementos
        </div>
      )}
    </div>
  );
}

function VistaLista({ datos }: { datos: unknown }) {
  if (!datos || (Array.isArray(datos) && datos.length === 0)) {
    return <div className="text-center py-8 text-white/40">No hay datos para mostrar</div>;
  }

  const items = Array.isArray(datos) ? datos : [datos];

  return (
    <div className="space-y-2 max-h-[500px] overflow-y-auto">
      {items.slice(0, 100).map((item, i) => (
        <div key={i} className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300 text-sm font-mono">
            {i + 1}
          </span>
          <pre className="flex-1 text-[11px] text-white/70 overflow-hidden whitespace-pre-wrap">
            {JSON.stringify(item)}
          </pre>
        </div>
      ))}
      {items.length > 100 && (
        <div className="text-center text-white/40 text-sm py-2">
          Mostrando 100 de {items.length} elementos
        </div>
      )}
    </div>
  );
}

function VistaDetalle({ datos }: { datos: unknown }) {
  if (!datos) return <div className="text-center py-8 text-white/40">No hay datos para mostrar</div>;

  return (
    <div className="rounded-lg border border-white/10 bg-white/5 p-4 max-h-[500px] overflow-auto">
      <pre className="text-[11px] text-white/70 whitespace-pre-wrap">{JSON.stringify(datos, null, 2)}</pre>
    </div>
  );
}

/** Rejilla real del calendario del proveedor (compacta) y enlace a la app completa. */
function CalendarioDelProveedor() {
  return (
    <div className="mb-4 space-y-2" data-testid="calendario-proveedor">
      <div className="h-[420px] overflow-hidden rounded-lg border border-white/10">
        <UnifiedCalendar
          showAgenda={false}
          title="Calendario"
          subtitle="Mismo calendario que el Hub y la app Calendario."
          className="h-full"
        />
      </div>
      <Link
        href="/calendario"
        className="inline-flex cursor-pointer items-center gap-1 text-xs text-cyan-300 hover:underline"
      >
        <Calendar className="h-3 w-3" /> Abrir como app
      </Link>
    </div>
  );
}

function VistaCalendario({ datos }: { datos: unknown }) {
  if (!datos || (Array.isArray(datos) && datos.length === 0)) {
    return (
      <div>
        <CalendarioDelProveedor />
        <div className="text-center py-8 text-white/40">No hay eventos del piso para mostrar</div>
      </div>
    );
  }

  const items = Array.isArray(datos) ? datos : [datos];

  return (
    <div className="space-y-2 max-h-[900px] overflow-y-auto">
      <CalendarioDelProveedor />
      {items.slice(0, 50).map((item, i) => {
        const obj = item as Record<string, unknown>;
        const fecha = obj.fecha || obj.fechaInicio || obj.createdAt || obj.timestamp || obj.ultimaConexion || obj.ultimaSenial || obj.latido;
        return (
          <div key={i} className="flex items-start gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
            <div className="flex flex-col items-center justify-center rounded-lg bg-cyan-500/20 p-2 min-w-[60px]">
              <span className="text-cyan-300 font-mono text-xs">
                {fecha ? new Date(Number(fecha)).toLocaleDateString("es-ES") : "—"}
              </span>
              <span className="text-cyan-300 font-mono text-[10px]">
                {fecha ? new Date(Number(fecha)).toLocaleTimeString("es-ES", { hour12: false }) : "—"}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-medium text-white truncate">{String(obj.nombre || obj.titulo || obj.id || `Evento ${i + 1}`)}</p>
              <pre className="mt-1 text-[10px] text-white/50 overflow-hidden whitespace-pre-wrap">
                {JSON.stringify(item)}
              </pre>
            </div>
          </div>
        );
      })}
      {items.length > 50 && (
        <div className="text-center text-white/40 text-sm py-2">
          Mostrando 50 de {items.length} eventos
        </div>
      )}
    </div>
  );
}

function renderizarVista(formato: FormatoFuente, datos: unknown) {
  switch (formato) {
    case "tabla":
      return <VistaTabla datos={datos} />;
    case "grilla":
      return <VistaGrilla datos={datos} />;
    case "galeria":
      return <VistaGaleria datos={datos} />;
    case "lista":
      return <VistaLista datos={datos} />;
    case "detalle":
      return <VistaDetalle datos={datos} />;
    case "calendario":
      return <VistaCalendario datos={datos} />;
    default:
      return <VistaTabla datos={datos} />;
  }
}

function BloqueFuente({
  definicion,
  formato,
  onCambiarFormato,
  onRefrescar,
  modoEco,
}: {
  definicion: DefinicionFuente<unknown>;
  formato: FormatoFuente;
  onCambiarFormato: (formato: FormatoFuente) => void;
  onRefrescar: () => void;
  modoEco: boolean;
}) {
  const [respuesta, setRespuesta] = useState<RespuestaFuente<unknown> | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const datos = await definicion.fetcher({ timeoutMs: 8000 });
      setRespuesta(datos);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error desconocido");
      setRespuesta({ datos: null, metadatos: { medio: definicion.medio, obtenidoEn: Date.now(), error: String(e), vacio: true } });
    } finally {
      setCargando(false);
    }
  }, [definicion]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const formatoInfo = FORMATOS_DISPONIBLES.find((f) => f.id === formato) || FORMATOS_DISPONIBLES[0];
  const IconoFormato = formatoInfo.icono;
  const IconoMedioFuente = ICONOS_MEDIO[definicion.medio] || HelpCircle;

  return (
    <Card className="border-white/10 bg-white/5">
      <CardHeader className="flex flex-row items-center justify-between py-3 px-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-500/20">
            <IconoMedioFuente className="h-5 w-5 text-cyan-400" aria-hidden="true" />
          </div>
          <div>
            <CardTitle className="text-sm font-semibold text-white">{definicion.nombre}</CardTitle>
            <p className="text-[11px] text-white/50">{definicion.descripcion}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <IndicadorEstado metadatos={respuesta?.metadatos || { medio: definicion.medio, obtenidoEn: null, error: error, vacio: !respuesta?.datos }} />
          <select
            value={formato}
            onChange={(e) => onCambiarFormato(e.target.value as FormatoFuente)}
            className="rounded-md border border-white/15 bg-black/30 px-2 py-1 text-[11px] text-white"
            aria-label="Formato de vista"
            disabled={cargando}
          >
            {FORMATOS_DISPONIBLES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1.5 border-white/15 text-white/70"
            onClick={cargar}
            disabled={cargando}
            aria-label="Actualizar datos"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", cargando && "animate-spin")} />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-4">
        {cargando ? (
          <div className="flex items-center justify-center py-8">
            <RefreshCw className="h-6 w-6 animate-spin text-cyan-400" />
            <span className="ml-2 text-sm text-white/60">Cargando datos de {definicion.medio}…</span>
          </div>
        ) : (
          renderizarVista(formato, respuesta?.datos)
        )}
      </CardContent>
    </Card>
  );
}

export default function PisoTablero({
  piso,
  fuentesDisponibles,
  onActualizarPiso,
  modoEco,
}: PisoTableroProps) {
  const [formatosPorFuente, setFormatosPorFuente] = useState<Record<string, FormatoFuente>>({});
  const [carpetasLocales, setCarpetasLocales] = useState<CarpetaDinamica[]>(piso.carpetas);
  const [archivosLocales, setArchivosLocales] = useState<ArchivoDinamico[]>(piso.archivos);
  const [mostrarAgregarCarpeta, setMostrarAgregarCarpeta] = useState(false);
  const [nuevaCarpetaNombre, setNuevaCarpetaNombre] = useState("");
  const [nuevaCarpetaFuenteId, setNuevaCarpetaFuenteId] = useState<string>("");
  const [nuevaCarpetaFormato, setNuevaCarpetaFormato] = useState<FormatoFuente>("tabla");

  useEffect(() => {
    const iniciales: Record<string, FormatoFuente> = {};
    fuentesDisponibles.forEach((f) => {
      iniciales[f.id] = f.formatoPorDefecto;
    });
    piso.carpetas.forEach((c) => {
      // El modelo guarda el formato como texto libre: solo cuenta si es uno de los que hay.
      if (c.formato && FORMATOS_DISPONIBLES.some((f) => f.id === c.formato)) {
        iniciales[c.fuente] = c.formato as FormatoFuente;
      }
    });
    setFormatosPorFuente(iniciales);
    setCarpetasLocales(piso.carpetas);
    setArchivosLocales(piso.archivos);
  }, [piso.carpetas, piso.archivos, fuentesDisponibles]);

  const handleAgregarCarpeta = useCallback(() => {
    const nombre = nuevaCarpetaNombre.trim() || "Carpeta nueva";
    if (!nuevaCarpetaFuenteId) return;
    const ahora = Date.now();
    const carpeta: CarpetaDinamica = {
      id: `carp-${ahora.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      pisoId: piso.id,
      nombre,
      fuente: nuevaCarpetaFuenteId,
      formato: nuevaCarpetaFormato,
      creadoEn: ahora,
    };
    const actualizadas = [...carpetasLocales, carpeta];
    setCarpetasLocales(actualizadas);
    onActualizarPiso({ carpetas: actualizadas });
    setMostrarAgregarCarpeta(false);
    setNuevaCarpetaNombre("");
    setNuevaCarpetaFuenteId("");
    setNuevaCarpetaFormato("tabla");
    toast.success(`Carpeta «${nombre}» añadida.`);
  }, [carpetasLocales, nuevaCarpetaNombre, nuevaCarpetaFuenteId, nuevaCarpetaFormato, piso.id, onActualizarPiso]);

  const handleEliminarCarpeta = useCallback((carpetaId: string) => {
    const actualizadas = carpetasLocales.filter((c) => c.id !== carpetaId);
    setCarpetasLocales(actualizadas);
    onActualizarPiso({ carpetas: actualizadas });
    toast.success("Carpeta eliminada.");
  }, [carpetasLocales, onActualizarPiso]);

  const handleCambiarFormato = useCallback((fuenteId: string, formato: FormatoFuente) => {
    setFormatosPorFuente((prev) => ({ ...prev, [fuenteId]: formato }));
    const actualizadas = carpetasLocales.map((c) =>
      c.fuente === fuenteId ? { ...c, formato } : c
    );
    setCarpetasLocales(actualizadas);
    onActualizarPiso({ carpetas: actualizadas });
  }, [carpetasLocales, onActualizarPiso]);

  if (fuentesDisponibles.length === 0 && carpetasLocales.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-8 text-center" role="status">
        <FolderOpen className="mx-auto h-16 w-16 text-white/20" />
        <h3 className="mt-4 text-lg font-medium text-white">Piso sin fuentes configuradas</h3>
        <p className="mt-2 text-sm text-white/50 max-w-md mx-auto">
          Este piso no tiene fuentes de datos disponibles para su función ({piso.funcion}).
          Añade carpetas dinámicas conectando fuentes del catálogo o crea las tuyas propias.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="outline" className="gap-2 border-white/15 text-white/80" onClick={() => setMostrarAgregarCarpeta(true)}>
            <Plus className="h-4 w-4" /> Añadir carpeta local
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" role="main" aria-label={`Tablero 2D del piso ${piso.nombre}`}>
      {/* Encabezado del piso */}
      <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-fuchsia-600">
              <LayoutGrid className="h-6 w-6 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-white">{piso.nombre}</h2>
              <div className="flex items-center gap-2 mt-1">
                <Badge variant="outline" className="border-cyan-400/40 text-cyan-300 text-[10px]">
                  {piso.funcion}
                </Badge>
                <Badge variant="outline" className="border-white/15 text-white/60 text-[10px]">
                  {piso.carpetas.length} carpetas · {piso.archivos.length} archivos
                </Badge>
                <span className="text-[11px] text-white/40">Vista 2D</span>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-2 border-white/15 text-white/80"
              onClick={() => setMostrarAgregarCarpeta(true)}
            >
              <Plus className="h-4 w-4" /> Añadir carpeta
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="gap-1.5 text-white/60"
              onClick={() => {
                carpetasLocales.forEach((c) => {
                  const fuente = obtenerFuente(c.fuente as any);
                  if (fuente) {
                    // Forzar recarga disparando actualización
                    onActualizarPiso({ carpetas: [...carpetasLocales] });
                  }
                });
              }}
            >
              <RefreshCw className="h-4 w-4" /> Actualizar todo
            </Button>
          </div>
        </div>

        {/* Formulario añadir carpeta */}
        {mostrarAgregarCarpeta && (
          <div className="mt-4 flex flex-wrap items-center gap-2" role="dialog" aria-label="Añadir carpeta dinámica">
            <Input
              value={nuevaCarpetaNombre}
              onChange={(e) => setNuevaCarpetaNombre(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleAgregarCarpeta()}
              placeholder="Nombre de la carpeta"
              className="min-w-[180px] border-white/15 bg-black/30 text-white placeholder:text-white/30"
              autoFocus
            />
            <select
              value={nuevaCarpetaFuenteId}
              onChange={(e) => setNuevaCarpetaFuenteId(e.target.value)}
              className="min-w-[200px] rounded-md border border-white/15 bg-black/30 px-3 py-2 text-sm text-white"
              aria-label="Fuente de datos"
            >
              <option value="">— Seleccionar fuente —</option>
              {fuentesDisponibles.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nombre} ({f.medio})
                </option>
              ))}
              {piso.carpetas.length === 0 && fuentesDisponibles.length === 0 && (
                <option value="local-documentos">Documentos locales (ejemplo)</option>
              )}
            </select>
            <select
              value={nuevaCarpetaFormato}
              onChange={(e) => setNuevaCarpetaFormato(e.target.value as FormatoFuente)}
              className="rounded-md border border-white/15 bg-black/30 px-3 py-2 text-sm text-white"
              aria-label="Formato de vista"
            >
              {FORMATOS_DISPONIBLES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nombre}
                </option>
              ))}
            </select>
            <Button size="sm" className="gap-2 bg-cyan-600" onClick={handleAgregarCarpeta}>
              Crear
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMostrarAgregarCarpeta(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {/* Fuentes dinámicas (carpetas del piso) */}
      {(carpetasLocales.length > 0 || fuentesDisponibles.length > 0) && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
            <FolderOpen className="h-3.5 w-3.5" /> Carpetas dinámicas ({carpetasLocales.length})
          </div>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {carpetasLocales.map((carpeta) => {
              const fuente = obtenerFuente(carpeta.fuente as any);
              const formatoActual = formatosPorFuente[carpeta.fuente] || carpeta.formato || "tabla";
              return (
                <BloqueFuente
                  key={carpeta.id}
                  definicion={fuente || {
                    id: carpeta.fuente,
                    nombre: carpeta.nombre,
                    descripcion: "Fuente personalizada",
                    medio: "local",
                    formatoPorDefecto: formatoActual,
                    fetcher: async () => ({
                      datos: null,
                      metadatos: { medio: "local", obtenidoEn: Date.now(), error: "Fuente no encontrada en catálogo", vacio: true },
                    }),
                  }}
                  formato={formatoActual}
                  onCambiarFormato={(f) => handleCambiarFormato(carpeta.fuente, f)}
                  onRefrescar={() => {}}
                  modoEco={modoEco}
                />
              );
            })}
            {carpetasLocales.length === 0 && fuentesDisponibles.length > 0 && (
              <div className="col-span-2 rounded-xl border border-white/10 bg-white/5 p-8 text-center">
                <FolderOpen className="mx-auto h-12 w-12 text-white/30" />
                <p className="mt-3 text-white/60">No hay carpetas configuradas aún.</p>
                <p className="mt-1 text-sm text-white/40">Pulsa «Añadir carpeta» para conectar una fuente de datos.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Archivos dinámicos */}
      {archivosLocales.length > 0 && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 text-[11px] uppercase tracking-widest text-amber-300/60">
            <FileText className="h-3.5 w-3.5" /> Archivos dinámicos ({archivosLocales.length})
          </div>
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {archivosLocales.map((archivo) => (
                <div key={archivo.id} className="flex items-center gap-3 rounded-lg border border-white/10 bg-black/20 p-3">
                  <FileText className="h-5 w-5 text-amber-400" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-white truncate">{archivo.nombre}</p>
                    <p className="text-[11px] text-white/50">Fuente: {archivo.fuente} · Formato: {archivo.formato}</p>
                  </div>
                  <Button size="sm" variant="ghost" className="text-white/60">
                    <Eye className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Sin datos ni carpetas */}
      {carpetasLocales.length === 0 && fuentesDisponibles.length === 0 && archivosLocales.length === 0 && (
        <div className="rounded-xl border border-white/10 bg-white/5 p-8 text-center">
          <LayoutGrid className="mx-auto h-16 w-16 text-white/20" />
          <h3 className="mt-4 text-lg font-medium text-white">Tablero vacío</h3>
          <p className="mt-2 text-sm text-white/50 max-w-md mx-auto">
            No hay carpetas ni archivos en este piso. Crea una carpeta dinámica conectando una fuente
            del catálogo o añade archivos locales para empezar a visualizar datos en tiempo real.
          </p>
        </div>
      )}
    </div>
  );
}