"use client";

// Vista «Capas de mi cuenta» (BIB1201B): árbol categorías → proyectos → etapas
// → archivos de cada capa de la cuenta, con insignias de origen. Nunca finge
// una lista vacía: cuando el nodo o Drive no están, lo dice con su reintento.
import { useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronRight,
  Cloud,
  ExternalLink,
  File as FileIcon,
  Folder,
  HardDrive,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import {
  type ArchivoManifiesto,
  type ArbolCapaNodo,
  type CapaCuenta,
  type OrigenArchivo,
  badgeToLabel,
  badgeToVariant,
  construirArbolDesdeManifiesto,
  contarArchivosEnArbol,
  filtrarArbolPorBusqueda,
  obtenerEstadisticasCapa,
} from "@/lib/library/capas-cuenta";

export interface CapasCuentaPanelProps {
  capas: CapaCuenta[];
  cargando?: boolean;
  onRefrescar?: () => void;
  onAbrirArchivo?: (archivo: ArchivoManifiesto) => void;
}

function formatearBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function BadgeOrigen({ origen }: { origen: OrigenArchivo }) {
  return (
    <Badge variant={badgeToVariant(origen)} className="gap-1 px-1.5 py-0.5 text-[10px]">
      {badgeToLabel(origen)}
    </Badge>
  );
}

function NodoArbol({
  nodo,
  nivel,
  abiertos,
  onToggle,
  onAbrir,
  buscando,
}: {
  nodo: ArbolCapaNodo;
  nivel: number;
  abiertos: Set<string>;
  onToggle: (id: string) => void;
  onAbrir?: (archivo: ArchivoManifiesto) => void;
  buscando: boolean;
}) {
  const tieneHijos = (nodo.hijos?.length ?? 0) > 0;
  const abierto = buscando || abiertos.has(nodo.id);
  const esArchivo = nodo.tipo === "archivo";
  const Icono = esArchivo ? FileIcon : Folder;
  const color =
    nodo.tipo === "categoria"
      ? "text-amber-300"
      : nodo.tipo === "proyecto"
        ? "text-sky-300"
        : nodo.tipo === "etapa"
          ? "text-violet-300"
          : "text-cyan-300";

  return (
    <div>
      <div
        className="flex items-center gap-2 rounded-lg py-1.5 pr-2 transition-colors hover:bg-white/5"
        style={{ paddingLeft: `${8 + nivel * 16}px` }}
      >
        {tieneHijos ? (
          <button
            type="button"
            onClick={() => onToggle(nodo.id)}
            aria-expanded={abierto}
            aria-label={abierto ? `Colapsar ${nodo.nombre}` : `Expandir ${nodo.nombre}`}
            className="grid h-5 w-5 shrink-0 cursor-pointer place-items-center rounded hover:bg-white/10"
          >
            <ChevronRight
              className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform", abierto && "rotate-90")}
            />
          </button>
        ) : (
          <span className="w-5 shrink-0" aria-hidden />
        )}
        <Icono className={cn("h-4 w-4 shrink-0", color)} aria-hidden />
        <button
          type="button"
          disabled={!esArchivo}
          onClick={() => esArchivo && nodo.archivo && onAbrir?.(nodo.archivo)}
          className={cn(
            "min-w-0 flex-1 truncate text-left text-sm text-foreground",
            esArchivo ? "cursor-pointer hover:text-cyan-200" : "cursor-default font-medium",
          )}
        >
          {nodo.nombre}
        </button>
        {esArchivo && nodo.badge && <BadgeOrigen origen={nodo.badge} />}
        {esArchivo && nodo.archivo && nodo.archivo.tamaño > 0 && (
          <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:inline">
            {formatearBytes(nodo.archivo.tamaño)}
          </span>
        )}
        {esArchivo && nodo.archivo?.enlaceDrive && (
          <a
            href={nodo.archivo.enlaceDrive}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Abrir ${nodo.nombre} en Drive`}
            className="shrink-0 cursor-pointer text-muted-foreground transition-colors hover:text-cyan-300"
            onClick={(e) => e.stopPropagation()}
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
        {!esArchivo && tieneHijos && (
          <span className="shrink-0 text-[10px] text-muted-foreground">
            {contarArchivosEnArbol(nodo.hijos ?? [])} archivos
          </span>
        )}
      </div>
      {tieneHijos && abierto && (
        <div>
          {nodo.hijos?.map((hijo) => (
            <NodoArbol
              key={hijo.id}
              nodo={hijo}
              nivel={nivel + 1}
              abiertos={abiertos}
              onToggle={onToggle}
              onAbrir={onAbrir}
              buscando={buscando}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CapaEnEstado({
  capa,
  onRefrescar,
}: {
  capa: CapaCuenta;
  onRefrescar?: () => void;
}) {
  if (capa.estado === "cargando") {
    return (
      <GlassCard className="flex items-center justify-center gap-3 p-6">
        <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden />
        <span className="text-sm text-muted-foreground">Cargando {capa.puntero.nombre}…</span>
      </GlassCard>
    );
  }

  const sinNodo = capa.estado === "sin-nodo";
  const Icono = sinNodo ? HardDrive : capa.estado === "sin-drive" ? Cloud : AlertCircle;
  const titulo = sinNodo
    ? "Nodo fuera de línea"
    : capa.estado === "sin-drive"
      ? "Drive no disponible"
      : "Error al cargar";

  return (
    <GlassCard className="border-amber-500/30 bg-amber-500/5 p-6">
      <div className="flex items-start gap-3">
        <Icono className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-amber-200">
            {titulo}: {capa.puntero.nombre}
          </h3>
          <p className="mt-1 text-sm text-amber-300/90">{capa.error}</p>
          {onRefrescar && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRefrescar}
              className="mt-3 cursor-pointer gap-2 border-amber-500/30 text-amber-300 hover:bg-amber-500/10"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Reintentar
            </Button>
          )}
        </div>
      </div>
    </GlassCard>
  );
}

function CapaCard({
  capa,
  busqueda,
  onRefrescar,
  onAbrirArchivo,
}: {
  capa: CapaCuenta;
  busqueda: string;
  onRefrescar?: () => void;
  onAbrirArchivo?: (archivo: ArchivoManifiesto) => void;
}) {
  const [abiertos, setAbiertos] = useState<Set<string>>(() => {
    const iniciales = new Set<string>();
    for (const categoria of capa.manifiesto?.categorias ?? []) iniciales.add(categoria.id);
    return iniciales;
  });

  const arbol = useMemo(
    () => (capa.manifiesto ? construirArbolDesdeManifiesto(capa.manifiesto) : []),
    [capa.manifiesto],
  );
  const filtrado = useMemo(() => filtrarArbolPorBusqueda(arbol, busqueda), [arbol, busqueda]);
  const stats = obtenerEstadisticasCapa(capa);
  const buscando = busqueda.trim().length > 0;

  const toggle = (id: string) =>
    setAbiertos((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });

  if (capa.estado !== "listo") {
    return <CapaEnEstado capa={capa} onRefrescar={onRefrescar} />;
  }

  return (
    <GlassCard className="flex h-full flex-col">
      <div className="border-b border-white/10 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/15 p-2">
              <HardDrive className="h-5 w-5 text-indigo-300" aria-hidden />
            </div>
            <div>
              <h3 className="font-semibold text-foreground">{capa.puntero.nombre}</h3>
              <p className="text-xs text-muted-foreground">
                Nodo: {capa.puntero.nodo}
                {capa.puntero.canalMetaGenesis ? ` · ${capa.puntero.canalMetaGenesis}` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>{stats.categorias} cat.</span>
            <span>{stats.proyectos} proj.</span>
            <span>{stats.etapas} etapas</span>
            <span className="font-medium text-cyan-300">{stats.archivos} archivos</span>
            {typeof capa.puntero.versionManifiesto === "number" && (
              <span className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5">
                v{capa.puntero.versionManifiesto}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 space-y-1 overflow-y-auto p-4">
        {filtrado.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/5 py-10 text-center text-muted-foreground">
            <Folder className="mb-3 h-9 w-9 opacity-30" aria-hidden />
            <p className="text-sm">
              {buscando
                ? "Ningún archivo coincide con la búsqueda."
                : "Esta capa todavía no publica un manifiesto con proyectos."}
            </p>
          </div>
        ) : (
          filtrado.map((nodo) => (
            <NodoArbol
              key={nodo.id}
              nodo={nodo}
              nivel={0}
              abiertos={abiertos}
              onToggle={toggle}
              onAbrir={onAbrirArchivo}
              buscando={buscando}
            />
          ))
        )}
      </div>
    </GlassCard>
  );
}

export function CapasCuentaPanel({
  capas,
  cargando = false,
  onRefrescar,
  onAbrirArchivo,
}: CapasCuentaPanelProps) {
  const [busqueda, setBusqueda] = useState("");

  return (
    <section className="flex w-full flex-col gap-4" aria-label="Capas de mi cuenta">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/15 p-2">
            <HardDrive className="h-5 w-5 text-emerald-300" aria-hidden />
          </div>
          <div>
            <h2 className="text-lg font-bold text-emerald-200">Capas de mi cuenta</h2>
            <p className="max-w-2xl text-xs text-muted-foreground">
              Árbol de proyectos sincronizado desde la Maggabox y Drive. Insignias: Maggabox · Drive · En ambos ·
              Difiere · Fuera de línea.
            </p>
          </div>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative flex-1 sm:w-64">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <input
              type="search"
              placeholder="Buscar en capas…"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              aria-label="Buscar en capas de la cuenta"
              className="h-9 w-full rounded-lg border border-white/10 bg-black/30 pl-9 pr-3 text-sm focus-visible:ring-2 focus-visible:ring-emerald-500/50"
            />
          </div>
          {onRefrescar && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRefrescar}
              className="cursor-pointer gap-1.5 border-white/15 hover:bg-white/10"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Actualizar
            </Button>
          )}
        </div>
      </div>

      {cargando && capas.length === 0 ? (
        <GlassCard className="flex items-center justify-center gap-3 p-8">
          <Loader2 className="h-5 w-5 animate-spin text-primary" aria-hidden />
          <span className="text-sm text-muted-foreground">Leyendo las capas de tu cuenta…</span>
        </GlassCard>
      ) : capas.length === 0 ? (
        <GlassCard className="border-dashed border-white/10 p-8 text-center">
          <HardDrive className="mx-auto mb-3 h-10 w-10 opacity-25" aria-hidden />
          <p className="text-sm text-muted-foreground">
            No hay capas registradas para esta cuenta todavía.
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            La capa semilla «Producción StarSeed» se crea al sincronizar desde la Maggabox o Drive.
          </p>
        </GlassCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {capas.map((capa) => (
            <CapaCard
              key={capa.puntero.id}
              capa={capa}
              busqueda={busqueda}
              onRefrescar={onRefrescar}
              onAbrirArchivo={onAbrirArchivo}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default CapasCuentaPanel;
