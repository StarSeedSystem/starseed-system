"use client";

// Panel «Capas de mi cuenta» (BIB1201B · architecture/biblioteca-capas-cuenta-1201.md §3).
// Muestra el árbol categorías → proyectos → etapas → archivos de cada capa de la
// cuenta, leído del manifiesto.json vivo (nodo Maggabox/A1 o Drive). Insignias por
// archivo: Maggabox · Drive · en ambos · difiere · fuera de línea. Nunca finge una
// lista vacía: si falta el nodo o la sesión de Drive, lo dice. Estética Trinity.

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Cloud,
  Download,
  ExternalLink,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_INSIGNIA,
  cargarEstadoCapa,
  cargarRegistroCapas,
  contarArchivos,
  descargarArchivoNodo,
  urlDriveArchivo,
  type ArchivoCapa,
  type CapaCuenta,
  type EstadoCapa,
  type Insignia,
  type NodoArbolCapa,
} from "@/lib/library/capas-cuenta";

const ESTILO_INSIGNIA: Record<Insignia, string> = {
  maggabox: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  drive: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
  ambos: "border-violet-400/40 bg-violet-400/10 text-violet-200",
  difiere: "border-amber-400/40 bg-amber-400/10 text-amber-200",
  "fuera-de-linea": "border-rose-400/40 bg-rose-400/10 text-rose-200",
};

function InsigniaArchivo({ insignia }: { insignia: Insignia }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
        ESTILO_INSIGNIA[insignia],
      )}
    >
      {ETIQUETA_INSIGNIA[insignia]}
    </span>
  );
}

export type AbrirArchivo = (capa: CapaCuenta, archivo: ArchivoCapa) => void;

function FilaArbol({
  nodo,
  capa,
  abrir,
  nivel,
}: {
  nodo: NodoArbolCapa;
  capa: CapaCuenta;
  abrir: AbrirArchivo;
  nivel: number;
}) {
  const [abierto, setAbierto] = useState(nivel < 2);

  if (nodo.tipo === "archivo") {
    const archivo = nodo.archivo;
    if (!archivo) return null;
    const enDrive = urlDriveArchivo(archivo.driveId) !== null;
    return (
      <button
        type="button"
        onClick={() => abrir(capa, archivo)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-foreground/90 transition-colors hover:bg-white/5 cursor-pointer"
      >
        <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate">{nodo.nombre}</span>
        {nodo.insignia && <InsigniaArchivo insignia={nodo.insignia} />}
        {enDrive ? (
          <ExternalLink className="h-3 w-3 shrink-0 text-muted-foreground" />
        ) : (
          <Download className="h-3 w-3 shrink-0 text-muted-foreground" />
        )}
      </button>
    );
  }

  const total = contarArchivos(nodo.hijos);
  return (
    <div>
      <button
        type="button"
        onClick={() => setAbierto((previo) => !previo)}
        className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-white/5 cursor-pointer"
      >
        {abierto ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        )}
        {abierto ? (
          <FolderOpen className="h-4 w-4 shrink-0 text-primary" />
        ) : (
          <Folder className="h-4 w-4 shrink-0 text-primary" />
        )}
        <span className="min-w-0 flex-1 truncate">{nodo.nombre}</span>
        <span className="shrink-0 text-[10px] text-muted-foreground">{total}</span>
      </button>
      {abierto && (
        <div className="ml-3 border-l border-white/10 pl-2">
          {nodo.hijos.map((hijo) => (
            <FilaArbol
              key={hijo.ruta}
              nodo={hijo}
              capa={capa}
              abrir={abrir}
              nivel={nivel + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TarjetaCapa({
  capa,
  estado,
  abrir,
}: {
  capa: CapaCuenta;
  estado?: EstadoCapa;
  abrir: AbrirArchivo;
}) {
  return (
    <section className="rounded-lg border border-white/10 bg-background/30 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-medium text-foreground">{capa.nombre}</h3>
        <Badge variant="outline" className="text-[10px]">
          {capa.estado}
        </Badge>
        {estado?.nodoEnLinea && (
          <Badge className="gap-1 border-sky-400/40 bg-sky-400/10 text-sky-200" variant="outline">
            <HardDrive className="h-3 w-3" /> Maggabox
          </Badge>
        )}
        {estado?.driveEnLinea && (
          <Badge className="gap-1 border-emerald-400/40 bg-emerald-400/10 text-emerald-200" variant="outline">
            <Cloud className="h-3 w-3" /> Drive
          </Badge>
        )}
        {estado && (
          <span className="text-xs text-muted-foreground">
            {estado.totalArchivos} archivo{estado.totalArchivos === 1 ? "" : "s"}
          </span>
        )}
        {capa.canal && (
          <span className="text-xs text-muted-foreground">· {capa.canal}</span>
        )}
      </div>

      {capa.estado === "propuesta" && (
        <p className="mt-1 text-xs text-muted-foreground">
          Capa propuesta por la sincronía; se activa cuando la dirección la apruebe.
        </p>
      )}

      {!estado && (
        <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" /> Leyendo el manifiesto…
        </p>
      )}

      {estado?.aviso && (
        <p className="mt-2 flex items-start gap-2 text-xs text-amber-300/90">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{estado.aviso}</span>
        </p>
      )}

      {estado && estado.arbol.length > 0 && (
        <div className="mt-3">
          {estado.arbol.map((nodo) => (
            <FilaArbol
              key={nodo.ruta}
              nodo={nodo}
              capa={capa}
              abrir={abrir}
              nivel={0}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/** Carga y muestra las capas de la cuenta autenticada. */
export function CapasCuentaPanel() {
  const [capas, setCapas] = useState<CapaCuenta[]>([]);
  const [estados, setEstados] = useState<Record<string, EstadoCapa>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const lista = await cargarRegistroCapas();
      setCapas(lista);
      const resultados = await Promise.all(lista.map((capa) => cargarEstadoCapa(capa)));
      setEstados(
        Object.fromEntries(resultados.map((estado) => [estado.capa.id, estado])),
      );
    } catch (e) {
      setError((e as Error)?.message ?? "No se pudieron cargar las capas de la cuenta.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const abrir = useCallback(async (capa: CapaCuenta, archivo: ArchivoCapa) => {
    const enDrive = urlDriveArchivo(archivo.driveId);
    if (enDrive) {
      window.open(enDrive, "_blank", "noopener,noreferrer");
      return;
    }
    const descarga = await descargarArchivoNodo(capa, archivo.ruta);
    if (!descarga.ok || !descarga.bytes) {
      setError(descarga.error ?? "No se pudo descargar el archivo del nodo.");
      return;
    }
    const copia = new Uint8Array(descarga.bytes.byteLength);
    copia.set(descarga.bytes);
    const blob = new Blob([copia.buffer as ArrayBuffer]);
    const enlace = document.createElement("a");
    enlace.href = URL.createObjectURL(blob);
    enlace.download = archivo.nombre;
    enlace.click();
    URL.revokeObjectURL(enlace.href);
  }, []);

  return (
    <GlassCard className="p-5 sm:p-6" intensity="medium">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <FolderOpen className="h-5 w-5 text-primary" /> Capas de mi cuenta
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            El árbol vivo de Producción StarSeed y de tus áreas, con lo que hay en la
            Maggabox y en Drive. Se lee del manifiesto de cada capa y se refresca al
            cambiar su versión.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void cargar()}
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
      </header>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-md border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}

      {cargando && capas.length === 0 && (
        <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Leyendo las capas de tu cuenta…
        </p>
      )}

      <div className="mt-4 space-y-4">
        {capas.map((capa) => (
          <TarjetaCapa
            key={capa.id}
            capa={capa}
            estado={estados[capa.id]}
            abrir={(capaAbierta, archivo) => void abrir(capaAbierta, archivo)}
          />
        ))}
      </div>
    </GlassCard>
  );
}
