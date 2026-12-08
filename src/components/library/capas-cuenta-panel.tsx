"use client";

// Vista «Capas de mi cuenta» (BIB1201B): árbol categorías → proyectos → etapas
// → archivos de cada capa de la cuenta, con insignias de origen. Nunca finge
// una lista vacía: cuando el nodo o Drive no están, lo dice con su reintento.
import { useMemo, useState } from "react";
import {
  AlertTriangle,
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
  type ArchivoCapa,
  type EstadoCapa,
  type Insignia,
  type NodoArbolCapa,
  ETIQUETA_INSIGNIA,
  construirArbol,
  contarArchivos,
} from "@/lib/library/capas-cuenta";

export interface CapasCuentaPanelProps {
  capas: EstadoCapa[];
  cargando?: boolean;
  onRefrescar?: () => void;
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
}

function formatearBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function BadgeOrigen({ insignia }: { insignia: Insignia }) {
  return (
    <Badge variant="outline" className="gap-1 px-1.5 py-0.5 text-[10px]">
      {ETIQUETA_INSIGNIA[insignia]}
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
  nodo: NodoArbolCapa;
  nivel: number;
  abiertos: Set<string>;
  onToggle: (id: string) => void;
  onAbrir?: (archivo: ArchivoCapa) => void;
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
        {esArchivo && nodo.insignia && <BadgeOrigen insignia={nodo.insignia} />}
        {esArchivo && nodo.archivo && nodo.archivo.sizeBytes > 0 && (
          <span className="hidden shrink-0 font-mono text-[10px] text-muted-foreground sm:inline">
            {formatearBytes(nodo.archivo.sizeBytes)}
          </span>
        )}
        {esArchivo && nodo.archivo?.driveId && (
          <a
            href={`https://drive.google.com/file/d/${nodo.archivo.driveId}/view`}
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
            {contarArchivos(nodo.hijos ?? [])} archivos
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
  estado,
  onRefrescar,
}: {
  estado: EstadoCapa;
  onRefrescar?: () => void;
}) {
  const { capa, aviso, nodoEnLinea, driveEnLinea } = estado;
  const sinNodo = !nodoEnLinea;
  const Icono = sinNodo ? HardDrive : !driveEnLinea ? Cloud : AlertTriangle;
  const titulo = sinNodo
    ? "Nodo fuera de línea"
    : !driveEnLinea
      ? "Drive no disponible"
      : "Error al cargar";

  return (
    <GlassCard className="border-amber-500/30 bg-amber-500/5 p-6">
      <div className="flex items-start gap-3">
        <Icono className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-amber-200">
            {titulo}: {capa.nombre}
          </h3>
          <p className="mt-1 text-sm text-amber-300/90">{aviso}</p>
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
  estado,
  busqueda,
  onRefrescar,
  onAbrirArchivo,
}: {
  estado: EstadoCapa;
  busqueda: string;
  onRefrescar?: () => void;
  onAbrirArchivo?: (archivo: ArchivoCapa) => void;
}) {
  const [abiertos, setAbiertos] = useState<Set<string>>(() => {
    const iniciales = new Set<string>();
    for (const categoria of estado.arbol) if (categoria.tipo === "categoria") iniciales.add(categoria.id);
    return iniciales;
  });

  const filtrado = useMemo(() => {
    if (!busqueda.trim()) return estado.arbol;
    const q = busqueda.trim().toLowerCase();

    const filtrarNodo = (nodo: NodoArbolCapa): NodoArbolCapa | null => {
      const coincide = nodo.nombre.toLowerCase().includes(q);
      if (nodo.tipo === "archivo") return coincide ? nodo : null;
      const hijos = (nodo.hijos ?? []).map(filtrarNodo).filter((h): h is NodoArbolCapa => h !== null);
      return coincide || hijos.length > 0 ? { ...nodo, hijos } : null;
    };

    return estado.arbol.map(filtrarNodo).filter((n): n is NodoArbolCapa => n !== null);
  }, [estado.arbol, busqueda]);

  const buscando = busqueda.trim().length > 0;

  const toggle = (id: string) =>
    setAbiertos((prev) => {
      const siguiente = new Set(prev);
      if (siguiente.has(id)) siguiente.delete(id);
      else siguiente.add(id);
      return siguiente;
    });

  if (!estado.manifiesto) {
    return <CapaEnEstado estado={estado} onRefrescar={onRefrescar} />;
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
              <h3 className="font-semibold text-foreground">{estado.capa.nombre}</h3>
              <p className="text-xs text-muted-foreground">
                Nodo: {estado.capa.nodo}
                {estado.capa.canal ? ` · ${estado.capa.canal}` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
            <span>{estado.arbol.filter((n) => n.tipo === "categoria").length} cat.</span>
            <span>{estado.arbol.flatMap((c) => c.hijos.filter((p) => p.tipo === "proyecto")).length} proj.</span>
            <span>{estado.totalArchivos} archivos</span>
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
            <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
              <Folder className="h-5 w-5 text-primary" /> Capas de mi cuenta
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              El árbol vivo de Producción StarSeed y de tus áreas, con lo que hay en la
              Maggabox y en Drive. Se lee del manifiesto de cada capa y se refresca al
              cambiar su versión.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void onRefrescar?.()}
          disabled={cargando}
          className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-background/40 px-4 py-2 text-sm text-foreground transition-colors hover:bg-white/10 disabled:opacity-50 cursor-pointer"
        >
          {cargando ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
          Actualizar
        </button>
      </div>

      {cargando && capas.length === 0 && (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Leyendo las capas de tu cuenta…
        </p>
      )}

      <div className="mt-4 space-y-4">
        {capas.map((estado) => (
          <CapaCard
            key={estado.capa.id}
            estado={estado}
            busqueda={busqueda}
            onRefrescar={onRefrescar}
            onAbrirArchivo={onAbrirArchivo}
          />
        ))}
      </div>
    </section>
  );
}

export default CapasCuentaPanel;