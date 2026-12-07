"use client";

"use client";

import { useState, useMemo } from "react";
import { ChevronRight, Folder, File, HardDrive, Cloud, AlertCircle, Loader2, Search, ExternalLink, Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  type CapaCuenta,
  type ArbolCapaNodo,
  type OrigenArchivo,
  badgeToLabel,
  badgeToVariant,
  filtrarArbolPorBusqueda,
  contarArchivosEnArbol,
  obtenerEstadisticasCapa,
  construirArbolDesdeManifiesto,
} from "@/lib/library/capas-cuenta";

interface CapasCuentaPanelProps {
  capas: CapaCuenta[];
  onRefrescar?: () => Promise<void>;
}

function BadgeOrigen({ origen }: { origen: OrigenArchivo }) {
  return (
    <Badge variant={badgeToVariant(origen)} className="text-[10px] px-1.5 py-0.5 gap-1">
      {badgeToLabel(origen)}
    </Badge>
  );
}

function NodoArbol({
  nodo,
  nivel = 0,
  nodosAbiertos,
  onToggle,
  onArchivoClick,
  busqueda,
}: {
  nodo: ArbolCapaNodo;
  nivel?: number;
  nodosAbiertos: Set<string>;
  onToggle: (id: string) => void;
  onArchivoClick?: (archivo: ArbolCapaNodo["archivo"]) => void;
  busqueda?: string;
}) {
  const estaAbierto = nodosAbiertos.has(nodo.id);
  const tieneHijos = nodo.hijos && nodo.hijos.length > 0;
  const esArchivo = nodo.tipo === "archivo";
  const indentacion = nivel * 16;

  const iconos: Record<string, React.ReactNode> = {
    categoria: <Folder className="w-4 h-4 text-amber-300" />,
    proyecto: <Folder className="w-4 h-4 text-blue-300" />,
    etapa: <Folder className="w-4 h-4 text-purple-300" />,
    archivo: <File className="w-4 h-4 text-cyan-300" />,
  };

  const matchBusqueda = busqueda && nodo.nombre.toLowerCase().includes(busqueda.toLowerCase());

  return (
    <div className={cn("flex items-center gap-2 transition-colors", matchBusqueda && "bg-primary/10 rounded px-1")}>
      <div style={{ paddingLeft: `${indentacion}px` }} className="flex items-center gap-2 w-full min-w-0">
        {tieneHijos ? (
          <button
            onClick={() => onToggle(nodo.id)}
            className={cn(
              "flex items-center justify-center w-5 h-5 rounded hover:bg-white/10 transition-colors cursor-pointer",
              !estaAbierto && "rotate-90"
            )}
            aria-label={estaAbierto ? "Colapsar" : "Expandir"}
            aria-expanded={estaAbierto}
          >
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />
          </button>
        ) : (
          <div className="w-5" />
        )}

        <span className="flex items-center gap-2 flex-1 min-w-0 cursor-pointer" onClick={() => esArchivo && onArchivoClick?.(nodo.archivo!)}>
          {iconos[nodo.tipo] || <File className="w-4 h-4 text-muted-foreground" />}
          <span className={cn("truncate font-medium text-sm", matchBusqueda && "text-primary font-semibold")}>
            {nodo.nombre}
          </span>
        </span>

        {esArchivo && nodo.archivo && (
          <>
            <BadgeOrigen origen={nodo.badge!} />
            {nodo.archivo.tamaño > 0 && (
              <span className="text-[10px] text-muted-foreground font-mono">
                {(nodo.archivo.tamaño / 1024).toFixed(1)} KB
              </span>
            )}
            {nodo.archivo.enlaceDrive && (
              <a
                href={nodo.archivo.enlaceDrive}
                target="_blank"
                rel="noopener noreferrer"
                className="text-muted-foreground hover:text-cyan-300 cursor-pointer transition-colors"
                aria-label="Abrir en Drive"
                onClick={(e) => e.stopPropagation()}
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </>
        )}

        {!esArchivo && tieneHijos && (
          <span className="text-[10px] text-muted-foreground">
            {contarArchivosEnArbol(nodo.hijos!)} archivos
          </span>
        )}
      </div>

      {tieneHijos && estaAbierto && (
        <div className="mt-1 space-y-1">
          {nodo.hijos!.map((hijo) => (
            <NodoArbol
              key={hijo.id}
              nodo={hijo}
              nivel={nivel + 1}
              nodosAbiertos={nodosAbiertos}
              onToggle={onToggle}
              onArchivoClick={onArchivoClick}
              busqueda={busqueda}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CapaCard({ capa, onRefrescar, busqueda }: { capa: CapaCuenta; onRefrescar?: () => Promise<void>; busqueda?: string }) {
  const [nodosAbiertos, setNodosAbiertos] = useState<Set<string>>(new Set());
  const [archivoSeleccionado, setArchivoSeleccionado] = useState<ArbolCapaNodo["archivo"] | null>(null);

  const arbol = useMemo(() => {
    if (!capa.manifiesto) return [] as ArbolCapaNodo[];
    return construirArbolDesdeManifiesto(capa.manifiesto);
  }, [capa.manifiesto]);

  const arbolFiltrado = useMemo(() => {
    const filtrado = filtrarArbolPorBusqueda(arbol, busqueda ?? "");
    if (busqueda && busqueda.trim()) {
      const todosIds = new Set<string>();
      function recopilarIds(nodos: ArbolCapaNodo[]) {
        for (const n of nodos) {
          todosIds.add(n.id);
          if (n.hijos) recopilarIds(n.hijos);
        }
      }
      recopilarIds(filtrado);
      todosIds.forEach((id) => nodosAbiertos.add(id));
    }
    return filtrado;
  }, [arbol, busqueda]);
  const stats = obtenerEstadisticasCapa(capa);

  const toggleNodo = (id: string) => {
    setNodosAbiertos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const manejarArchivoClick = (archivo: ArbolCapaNodo["archivo"]) => {
    setArchivoSeleccionado(archivo);
  };

  if (capa.estado === "cargando") {
    return (
      <GlassCard className="p-6 flex items-center justify-center gap-4">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">Cargando {capa.puntero.nombre}…</span>
      </GlassCard>
    );
  }

  if (capa.estado === "sin-nodo" || capa.estado === "sin-drive" || capa.estado === "error") {
    const Icono = capa.estado === "sin-nodo" ? HardDrive : capa.estado === "sin-drive" ? Cloud : AlertCircle;
    const titulo = capa.estado === "sin-nodo" ? "Nodo fuera de línea" : capa.estado === "sin-drive" ? "Drive no disponible" : "Error al cargar";

    return (
      <GlassCard className="p-6 border-amber-500/30 bg-amber-500/5">
        <div className="flex items-start gap-4">
          <Icono className="w-6 h-6 text-amber-400 mt-0.5 shrink-0" aria-hidden />
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-amber-200">{titulo}: {capa.puntero.nombre}</h3>
            <p className="text-sm text-amber-300/90 mt-1">{capa.error}</p>
            {onRefrescar && (
              <Button size="sm" variant="outline" className="mt-3 gap-2 border-amber-500/30 text-amber-300 hover:bg-amber-500/10 cursor-pointer" onClick={onRefrescar}>
                <Loader2 className="w-3.5 h-3.5" /> Reintentar
              </Button>
            )}
          </div>
        </div>
      </GlassCard>
    );
  }

  return (
    <GlassCard className="flex flex-col h-full">
      <div className="p-4 border-b border-white/10">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-indigo-500/15 border border-indigo-500/20">
              <HardDrive className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <h3 className="font-semibold text-white">{capa.puntero.nombre}</h3>
              <p className="text-xs text-muted-foreground">
                {capa.puntero.nodo === "maggabox" && "Nodo: Maggabox"}
                {capa.puntero.driveRootId && ` · Drive: ${capa.puntero.driveRootId.slice(0, 12)}…`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-4 text-xs text-muted-foreground">
            <span>{stats.categorias} cat.</span>
            <span>{stats.proyectos} proj.</span>
            <span>{stats.etapas} etapas</span>
            <span className="font-medium text-cyan-300">{stats.archivos} archivos</span>
            {capa.puntero.versionManifiesto && (
              <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10">v{capa.puntero.versionManifiesto}</span>
            )}
            {capa.puntero.actualizadoEn && (
              <span className="hidden sm:inline">
                Actualizado {new Date(capa.puntero.actualizadoEn).toLocaleDateString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-1">
        {arbolFiltrado.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center text-muted-foreground border border-dashed border-white/10 rounded-2xl bg-white/5">
            <Folder className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm">No hay elementos en esta capa</p>
            {busqueda && <p className="text-xs mt-1">Intenta con otra búsqueda.</p>}
          </div>
        ) : (
          arbolFiltrado.map((nodo) => (
            <NodoArbol
              key={nodo.id}
              nodo={nodo}
              nodosAbiertos={nodosAbiertos}
              onToggle={toggleNodo}
              onArchivoClick={manejarArchivoClick}
              busqueda={busqueda}
            />
          ))
        )}
      </div>

      {archivoSeleccionado && (
        <div className="p-4 border-t border-white/10 bg-black/20 backdrop-blur-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <File className="w-4 h-4 text-cyan-300" />
              <span className="font-medium">{archivoSeleccionado.nombre}</span>
              <BadgeOrigen origen={determinarOrigenDesdeArchivo(archivoSeleccionado)} />
            </div>
            <div className="flex items-center gap-2">
              {archivoSeleccionado.enlaceDrive && (
                <Button size="sm" variant="outline" className="gap-1.5 border-white/15 hover:bg-white/10 cursor-pointer" asChild>
                  <a href={archivoSeleccionado.enlaceDrive} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="w-3.5 h-3.5" /> Abrir en Drive
                  </a>
                </Button>
              )}
              <Button size="sm" variant="outline" className="gap-1.5 border-white/15 hover:bg-white/10 cursor-pointer" onClick={() => setArchivoSeleccionado(null)}>
                <Download className="w-3.5 h-3.5" /> Descargar
              </Button>
            </div>
          </div>
          {archivoSeleccionado.mime && (
            <p className="text-xs text-muted-foreground mt-1">{archivoSeleccionado.mime} · {(archivoSeleccionado.tamaño / 1024).toFixed(1)} KB</p>
          )}
        </div>
      )}
    </GlassCard>
  );
}

function determinarOrigenDesdeArchivo(archivo: ArbolCapaNodo["archivo"]): OrigenArchivo {
  if (!archivo) return "fuera-de-linea";
  const enMaggabox = !!archivo.maggaboxRuta;
  const enDrive = !!archivo.driveId;
  return enMaggabox && enDrive
    ? archivo.sha256 && archivo.sha256 !== "drive-sha"
      ? "difiere"
      : "ambos"
    : enMaggabox
    ? "maggabox"
    : enDrive
    ? "drive"
    : "fuera-de-linea";
}

export function CapasCuentaPanel({ capas, onRefrescar }: CapasCuentaPanelProps) {
  const [busqueda, setBusqueda] = useState("");

  return (
    <section className="flex flex-col gap-4 w-full">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/20">
            <HardDrive className="w-5 h-5 text-emerald-300" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-emerald-200">Capas de mi cuenta</h2>
            <p className="text-xs text-muted-foreground max-w-2xl">
              Árbol de proyectos sincronizado desde la Maggabox y Drive. Insignias: Maggabox · Drive · En ambos · Difiere · Fuera de línea.
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="search"
            placeholder="Buscar en capas…"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="pl-10 w-full h-9 rounded-lg border-white/10 bg-black/30 text-sm focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            aria-label="Buscar en capas de la cuenta"
          />
          {busqueda && (
            <button
              onClick={() => setBusqueda("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-white cursor-pointer transition-colors"
              aria-label="Limpiar búsqueda"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {capas.length === 0 ? (
        <GlassCard className="p-8 text-center border-dashed border-white/10">
          <HardDrive className="w-12 h-12 mx-auto mb-4 opacity-25" />
          <p className="text-sm text-muted-foreground">No hay capas registradas para esta cuenta.</p>
          <p className="text-xs text-muted-foreground mt-1">La capa semilla «Producción StarSeed» debería aparecer automáticamente.</p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {capas.map((capa) => (
            <CapaCard key={capa.puntero.id} capa={capa} onRefrescar={onRefrescar} busqueda={busqueda} />
          ))}
        </div>
      )}
    </section>
  );
}

export default CapasCuentaPanel;