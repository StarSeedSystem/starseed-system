"use client";

import { useEffect, useState, useCallback, useMemo } from "react";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Folder,
  File,
  HardDrive,
  Cloud,
  AlertTriangle,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Eye,
  ExternalLink,
  Download,
  Server,
  GitBranch,
  Layers,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getCapasCuenta,
  subscribeCapasCuenta,
  leerManifiestoDesdeNodo,
  fusionarManifiestos,
  manifiestoAArbol,
  type CapaCuenta,
  type ArbolCapa,
  type NodoArbol,
  type EstadoCapa,
  type InsigniaArchivo,
} from "@/lib/library/capas-cuenta";
import { createClient } from "@/utils/supabase/client";

const ICONOS_INSIGNIA: Record<InsigniaArchivo, React.ReactNode> = {
  maggabox: <Server className="w-3 h-3 text-emerald-400" title="Maggabox" />,
  drive: <Cloud className="w-3 h-3 text-blue-400" title="Google Drive" />,
  ambos: <GitBranch className="w-3 h-3 text-indigo-400" title="En ambos (sincronizado)" />,
  difiere: <AlertTriangle className="w-3 h-3 text-amber-400" title="En ambos (con diferencias)" />,
  "fuera-de-linea": <HardDrive className="w-3 h-3 text-muted-foreground" title="Fuera de línea" />,
};

const ETIQUETAS_INSIGNIA: Record<InsigniaArchivo, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-de-linea": "Fuera de línea",
};

const COLORES_INSIGNIA: Record<InsigniaArchivo, string> = {
  maggabox: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  drive: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  ambos: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  difiere: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  "fuera-de-linea": "bg-white/10 text-muted-foreground border-white/20",
};

interface CapasCuentaPanelProps {
  uid?: string | null;
  className?: string;
}

function NodoArbolItem({
  nodo,
  nivel = 0,
  onToggle,
  onArchivoClick,
  expandidos,
  buscarTexto = "",
}: {
  nodo: NodoArbol;
  nivel?: number;
  onToggle: (id: string) => void;
  onArchivoClick: (archivo: NodoArbol["archivo"]) => void;
  expandidos: Set<string>;
  buscarTexto?: string;
}) {
  const tieneHijos = nodo.tipo !== "archivo" && (nodo.hijos?.length ?? 0) > 0;
  const expandido = expandidos.has(nodo.id);
  const coincideBusqueda = buscarTexto
    ? nodo.nombre.toLowerCase().includes(buscarTexto.toLowerCase()) ||
      (nodo.archivo?.nombre?.toLowerCase().includes(buscarTexto.toLowerCase()) ?? false)
    : true;

  const hijosCoinciden = nodo.hijos?.some((h) =>
    buscarTexto
      ? h.nombre.toLowerCase().includes(buscarTexto.toLowerCase()) ||
        (h.archivo?.nombre?.toLowerCase().includes(buscarTexto.toLowerCase()) ?? false)
      : true
  );

  if (!coincideBusqueda && !hijosCoinciden) return null;

  const indent = nivel * 16;

  if (nodo.tipo === "archivo") {
    return (
      <div
        key={nodo.id}
        className={cn(
          "flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors cursor-pointer",
          "hover:bg-white/5",
          "text-sm text-gray-200"
        )}
        style={{ paddingLeft: indent + 24 }}
        onClick={() => onArchivoClick(nodo.archivo!)}
      >
        <File className="w-4 h-4 text-cyan-300/80 shrink-0" />
        <span className="truncate flex-1">{nodo.nombre}</span>
        {nodo.insignia && (
          <Badge
            variant="outline"
            className={cn("text-[10px] px-1.5 py-0.5 gap-1", COLORES_INSIGNIA[nodo.insignia])}
          >
            {ICONOS_INSIGNIA[nodo.insignia]}
            {ETIQUETAS_INSIGNIA[nodo.insignia]}
          </Badge>
        )}
      </div>
    );
  }

  return (
    <div key={nodo.id} className="flex flex-col">
      <button
        onClick={() => onToggle(nodo.id)}
        className={cn(
          "flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors cursor-pointer w-full text-left",
          "hover:bg-white/5",
          "text-sm font-medium text-gray-100"
        )}
        style={{ paddingLeft: indent + 8 }}
        aria-expanded={expandido}
      >
        {tieneHijos && (
          <span className="flex items-center justify-center w-5 h-5 shrink-0 text-muted-foreground">
            {expandido ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </span>
        )}
        {!tieneHijos && <span className="w-5 h-5 shrink-0" />}
        {nodo.tipo === "categoria" && <Layers className="w-4 h-4 text-indigo-400 shrink-0" />}
        {nodo.tipo === "proyecto" && <Folder className="w-4 h-4 text-amber-300/80 shrink-0" />}
        {nodo.tipo === "etapa" && <GitBranch className="w-4 h-4 text-emerald-400/80 shrink-0" />}
        <span className="truncate flex-1">{nodo.nombre}</span>
      </button>
      {expandido && tieneHijos && (
        <div className="flex flex-col">
          {nodo.hijos?.map((hijo) => (
            <NodoArbolItem
              key={hijo.id}
              nodo={hijo}
              nivel={nivel + 1}
              onToggle={onToggle}
              onArchivoClick={onArchivoClick}
              expandidos={expandidos}
              buscarTexto={buscarTexto}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CapaEstadoCard({
  estado,
  onRefrescar,
}: {
  estado: EstadoCapa;
  onRefrescar: () => void;
}) {
  const { capa, arbol, cargando, error, detalleError } = estado;

  if (cargando && !arbol) {
    return (
      <GlassCard variant="hover" intensity="low" className="p-6 text-center">
        <RefreshCw className="w-8 h-8 mx-auto mb-3 animate-spin text-primary/70" />
        <p className="text-sm text-muted-foreground">Cargando «{capa.nombre}»…</p>
      </GlassCard>
    );
  }

  if (error) {
    const mensajes: Record<EstadoCapa["error"], string> = {
      "nodo-fuera-de-linea": "El nodo Maggabox no está accesible desde el navegador.",
      "drive-sesion-caducada": "La sesión de Google Drive ha caducado.",
      "manifiesto-no-encontrado": "No se encontró el manifiesto de la capa.",
      error: "Error al cargar la capa.",
    };
    return (
      <GlassCard variant="hover" intensity="low" className="p-6" style={{ borderColor: "rgba(239, 68, 68, 0.3)" }}>
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 mt-0.5 text-rose-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-rose-200">{mensajes[error] || error}</p>
            {detalleError && <p className="text-xs text-muted-foreground mt-1">{detalleError}</p>}
            <Button
              size="sm"
              variant="outline"
              className="mt-3 gap-1.5 border-rose-500/30 text-rose-300 hover:bg-rose-500/10 cursor-pointer"
              onClick={onRefrescar}
            >
              <RefreshCw className="w-3.5 h-3.5" /> Reintentar
            </Button>
          </div>
        </div>
      </GlassCard>
    );
  }

  if (!arbol || arbol.categorias.length === 0) {
    return (
      <GlassCard variant="hover" intensity="low" className="p-6 text-center border-dashed border-white/10">
        <Folder className="w-10 h-10 mx-auto mb-3 opacity-30 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Esta capa no tiene contenido visible.</p>
        <p className="text-xs text-muted-foreground mt-1">
          {capa.nodo === "maggabox"
            ? "El manifiesto se leerá cuando el nodo esté en línea."
            : "Conecta Google Drive y selecciona la carpeta raíz para ver el contenido."}
        </p>
      </GlassCard>
    );
  }

  const totalArchivos = useMemo(() => {
    let count = 0;
    const contar = (nodos: NodoArbol[]) => {
      for (const n of nodos) {
        if (n.tipo === "archivo") count++;
        else if (n.hijos) contar(n.hijos);
      }
    };
    contar(arbol.categorias);
    return count;
  }, [arbol]);

  return (
    <GlassCard variant="hover" intensity="low" className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 p-4 border-b border-white/5">
        <div className="flex items-center gap-3">
          <div
            className={cn(
              "p-2 rounded-xl shrink-0",
              capa.nodo === "maggabox" && "bg-emerald-500/15 border border-emerald-500/20",
              capa.nodo === "drive" && "bg-blue-500/15 border border-blue-500/20",
              capa.nodo === "local" && "bg-amber-500/15 border border-amber-500/20"
            )}
          >
            {capa.nodo === "maggabox" && <Server className="w-5 h-5 text-emerald-400" />}
            {capa.nodo === "drive" && <Cloud className="w-5 h-5 text-blue-400" />}
            {capa.nodo === "local" && <HardDrive className="w-5 h-5 text-amber-400" />}
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-100 truncate">{capa.nombre}</p>
            <p className="text-[11px] text-muted-foreground">
              {capa.nodo === "maggabox" ? "Maggabox" : capa.nodo === "drive" ? "Google Drive" : "Local"} ·
              {totalArchivos} archivo{totalArchivos !== 1 ? "s" : ""}
            </p>
          </div>
        </div>
        <Badge variant="outline" className={cn("text-[10px]", COLORES_INSIGNIA[capa.nodo === "maggabox" ? "maggabox" : capa.nodo === "drive" ? "drive" : "fuera-de-linea"])}>
          {ICONOS_INSIGNIA[capa.nodo === "maggabox" ? "maggabox" : capa.nodo === "drive" ? "drive" : "fuera-de-linea"]}
          {capa.nodo === "maggabox" ? "Maggabox" : capa.nodo === "drive" ? "Drive" : "Local"}
        </Badge>
      </div>

      <div className="flex-1 overflow-auto p-4">
        <div className="flex flex-col gap-1">
          {arbol.categorias.map((cat) => (
            <NodoArbolItem
              key={cat.id}
              nodo={cat}
              onToggle={() => {}}
              onArchivoClick={() => {}}
              expandidos={new Set(arbol.categorias.map((c) => c.id))}
            />
          ))}
        </div>
      </div>
    </GlassCard>
  );
}

export function CapasCuentaPanel({ uid, className }: CapasCuentaPanelProps) {
  const [capas, setCapas] = useState<CapaCuenta[]>([]);
  const [estados, setEstados] = useState<Map<string, EstadoCapa>>(new Map());
  const [cargando, setCargando] = useState(true);
  const [buscarTexto, setBuscarTexto] = useState("");
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());

  const cargarCapas = useCallback(async () => {
    if (!uid) {
      setCapas([]);
      setCargando(false);
      return;
    }
    setCargando(true);
    try {
      const doc = await getCapasCuenta(uid);
      setCapas(doc.capas);
      const nuevosEstados = new Map<string, EstadoCapa>();
      for (const capa of doc.capas) {
        nuevosEstados.set(capa.id, { capa, arbol: null, cargando: true });
      }
      setEstados(nuevosEstados);
      for (const capa of doc.capas) {
        try {
          let manifiestoFinal = null;
          if (capa.nodo === "maggabox" || capa.nodo === "drive") {
            const resultado = await leerManifiestoDesdeNodo(capa.nodo, capa.rutaRelativa, capa.driveRootFolderId);
            if (resultado.ok) {
              manifiestoFinal = resultado.manifiesto;
            } else {
              setEstados((prev) => {
                const next = new Map(prev);
                next.set(capa.id, {
                  capa,
                  arbol: null,
                  cargando: false,
                  error: resultado.error,
                  detalleError: resultado.detalle,
                });
                return next;
              });
              continue;
            }
          }
          if (manifiestoFinal) {
            const arbol = manifiestoAArbol(manifiestoFinal);
            setEstados((prev) => {
              const next = new Map(prev);
              next.set(capa.id, { capa, arbol, cargando: false });
              return next;
            });
          }
        } catch (e) {
          setEstados((prev) => {
            const next = new Map(prev);
            next.set(capa.id, {
              capa,
              arbol: null,
              cargando: false,
              error: "error",
              detalleError: (e as Error)?.message,
            });
            return next;
          });
        }
      }
    } catch {
      setCapas([]);
    } finally {
      setCargando(false);
    }
  }, [uid]);

  useEffect(() => {
    if (!uid) {
      setCapas([]);
      setEstados(new Map());
      setCargando(false);
      return;
    }
    cargarCapas();
    const unsub = subscribeCapasCuenta(uid, (doc) => {
      setCapas(doc.capas);
    });
    return () => unsub();
  }, [uid, cargarCapas]);

  const handleToggleExpandido = useCallback((id: string) => {
    setExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleArchivoClick = useCallback((archivo: NodoArbol["archivo"]) => {
    if (!archivo) return;
    if (archivo.enlaceDrive) {
      window.open(archivo.enlaceDrive, "_blank", "noopener,noreferrer");
    }
  }, []);

  if (cargando) {
    return (
      <GlassCard variant="hover" intensity="low" className={cn("p-8 text-center", className)}>
        <RefreshCw className="w-8 h-8 mx-auto mb-3 animate-spin text-primary/70" />
        <p className="text-sm text-muted-foreground">Cargando capas de la cuenta…</p>
      </GlassCard>
    );
  }

  if (capas.length === 0) {
    return (
      <GlassCard variant="hover" intensity="low" className={cn("p-8 text-center border-dashed border-white/10", className)}>
        <Layers className="w-12 h-12 mx-auto mb-3 opacity-25 text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Esta cuenta no tiene capas registradas.</p>
        <p className="text-xs text-muted-foreground mt-1">
          La capa «Producción StarSeed» se añadirá automáticamente al sincronizar.
        </p>
        <Button
          size="sm"
          variant="outline"
          className="mt-4 gap-2 border-indigo-500/30 text-indigo-200 hover:bg-indigo-500/10 cursor-pointer"
          onClick={cargarCapas}
        >
          <RefreshCw className="w-3.5 h-3.5" /> Refrescar
        </Button>
      </GlassCard>
    );
  }

  return (
    <div className={cn("flex flex-col gap-4 w-full", className)}>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-indigo-500/15 border border-indigo-500/20">
            <Layers className="w-5 h-5 text-indigo-300" />
          </div>
          <div>
            <h2 className="text-[clamp(1.125rem,2vw,1.5rem)] font-bold font-headline text-indigo-200">Capas de mi cuenta</h2>
            <p className="text-xs text-muted-foreground max-w-2xl">
              Árbol de categorías → proyectos → etapas → archivos desde el manifiesto.json de cada capa.
              Leído en vivo de Maggabox (vía malla/neurona) o de Google Drive con tu token.
            </p>
          </div>
        </div>
        <div className="relative w-full md:w-64 shrink-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar en capas…"
            className="pl-10 bg-black/20 border-white/5 focus-visible:ring-indigo-500/50 text-sm"
            value={buscarTexto}
            onChange={(e) => setBuscarTexto(e.target.value)}
          />
        </div>
      </div>

      <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3">
        {capas.map((capa) => {
          const estado = estados.get(capa.id) ?? { capa, arbol: null, cargando: true };
          return (
            <CapaEstadoCard
              key={capa.id}
              estado={estado}
              onRefrescar={cargarCapas}
            />
          );
        })}
      </div>

      <style jsx>{`
        .truncate {
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
      `}</style>
    </div>
  );
}