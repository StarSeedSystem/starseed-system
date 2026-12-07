"use client";

// src/components/library/capas-cuenta-panel.tsx
// Vista de «Capas de mi cuenta» en la Biblioteca (BIB1201B).
//
// Muestra el árbol vivo de cada capa: categorías → proyectos → etapas → archivos.
// Los datos salen del manifiesto del nodo (Maggabox) y, si el nodo no está en
// línea, de Drive con el token del usuario. Cada archivo lleva su insignia
// (Maggabox · Drive · en ambos · difiere · fuera de línea) y, cuando no hay
// fuente, se dice qué falta en vez de fingir una lista vacía.
//
// Estética Trinity: cristal, borde iluminado y tokens del sistema de diseño.

import * as React from "react";
import {
  AlertTriangle,
  ChevronRight,
  Cloud,
  FileImage,
  FileText,
  FolderTree,
  Layers,
  Loader2,
  RefreshCw,
  Server,
  WifiOff,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import {
  ETIQUETA_INSIGNIA,
  cargarArbolCapa,
  fuentesReales,
  leerRegistroCapas,
  type ArchivoArbol,
  type CategoriaArbol,
  type InsigniaArchivo,
  type PunteroCapa,
  type RegistroCapas,
  type ResultadoArbol,
} from "@/lib/library/capas-cuenta";

const ESTILO_INSIGNIA: Record<InsigniaArchivo, string> = {
  maggabox: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  drive: "border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400",
  ambos: "border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400",
  difiere: "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400",
  "fuera-linea": "border-muted-foreground/30 bg-muted/40 text-muted-foreground",
};

const ICONO_INSIGNIA: Record<InsigniaArchivo, React.ComponentType<{ className?: string }>> = {
  maggabox: Server,
  drive: Cloud,
  ambos: Layers,
  difiere: AlertTriangle,
  "fuera-linea": WifiOff,
};

function tamanoLegible(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  const unidades = ["B", "KB", "MB", "GB", "TB"];
  let valor = bytes;
  let indice = 0;
  while (valor >= 1024 && indice < unidades.length - 1) {
    valor /= 1024;
    indice += 1;
  }
  return `${valor.toFixed(valor >= 10 || indice === 0 ? 0 : 1)} ${unidades[indice]}`;
}

function fechaLegible(iso: string | null): string {
  if (!iso) return "";
  const fecha = new Date(iso);
  if (Number.isNaN(fecha.getTime())) return iso;
  return fecha.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
}

function urlArchivo(archivo: ArchivoArbol, capa: PunteroCapa): string | null {
  if (archivo.driveId) return `https://drive.google.com/open?id=${archivo.driveId}`;
  if (archivo.insignia === "fuera-linea") return null;
  return `/api/mando/canal-preview?archivo=${encodeURIComponent(`${capa.id}/${archivo.rutaRelativa}`)}`;
}

function IconoArchivo({ nombre }: { nombre: string }) {
  const imagen = /\.(png|jpe?g|gif|webp|svg|avif)$/i.test(nombre);
  return imagen
    ? <FileImage className="h-4 w-4 shrink-0 text-sky-500" />
    : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />;
}

export interface CapasCuentaPanelProps {
  userId?: string | null;
  className?: string;
}

export function CapasCuentaPanel({ userId, className }: CapasCuentaPanelProps) {
  const [registro, setRegistro] = React.useState<RegistroCapas | null>(null);
  const [capaActivaId, setCapaActivaId] = React.useState<string | null>(null);
  const [arbol, setArbol] = React.useState<ResultadoArbol | null>(null);
  const [cargando, setCargando] = React.useState(true);
  const [cargandoArbol, setCargandoArbol] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [versionCarga, setVersionCarga] = React.useState(0);

  React.useEffect(() => {
    let vivo = true;
    async function cargarRegistro() {
      setCargando(true);
      setError(null);
      try {
        let uid = userId ?? null;
        if (!uid) {
          const { currentUserRef } = await import("@/lib/sync/entity-state");
          const ref = await currentUserRef();
          uid = ref?.id ?? null;
        }
        if (!uid) {
          if (vivo) {
            setRegistro(null);
            setError("Inicia sesión para ver las capas de tu cuenta.");
          }
          return;
        }
        const datos = await leerRegistroCapas(uid);
        if (!vivo) return;
        setRegistro(datos);
        setCapaActivaId((actual) => actual ?? datos.capas[0]?.id ?? null);
      } catch {
        if (vivo) setError("No se pudo leer el registro de capas de tu cuenta.");
      } finally {
        if (vivo) setCargando(false);
      }
    }
    void cargarRegistro();
    return () => {
      vivo = false;
    };
  }, [userId]);

  const capaActiva = registro?.capas.find((capa) => capa.id === capaActivaId) ?? null;

  React.useEffect(() => {
    if (!capaActiva) {
      setArbol(null);
      return;
    }
    let vivo = true;
    setCargandoArbol(true);
    void cargarArbolCapa(capaActiva, fuentesReales())
      .then((resultado) => {
        if (vivo) setArbol(resultado);
      })
      .catch(() => {
        if (vivo) setArbol(null);
      })
      .finally(() => {
        if (vivo) setCargandoArbol(false);
      });
    return () => {
      vivo = false;
    };
  }, [capaActiva, versionCarga]);

  const refrescar = React.useCallback(() => setVersionCarga((valor) => valor + 1), []);

  React.useEffect(() => {
    const alVolver = () => setVersionCarga((valor) => valor + 1);
    window.addEventListener("focus", alVolver);
    return () => window.removeEventListener("focus", alVolver);
  }, []);

  return (
    <GlassCard className={cn("p-5", className)} intensity="medium">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-primary/10 p-2 text-primary">
            <FolderTree className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-lg font-semibold text-foreground">Capas de mi cuenta</h2>
            <p className="text-sm text-muted-foreground">
              Árbol vivo de Producción StarSeed y de las áreas de tu cuenta, leído de la
              Maggabox y de Drive. Al compartir se referencia, no se duplica.
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={refrescar}
          disabled={cargando || cargandoArbol}
        >
          <RefreshCw className={cn("mr-2 h-4 w-4", (cargando || cargandoArbol) && "animate-spin")} />
          Actualizar
        </Button>
      </header>

      {registro && registro.capas.length > 1 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {registro.capas.map((capa) => (
            <button
              key={capa.id}
              type="button"
              onClick={() => setCapaActivaId(capa.id)}
              className={cn(
                "cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                capa.id === capaActivaId
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border/60 bg-background/40 text-muted-foreground hover:text-foreground",
              )}
            >
              {capa.nombre}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4 space-y-2">
        {cargando && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Leyendo las capas de tu cuenta…
          </div>
        )}
        {!cargando && error && <Aviso texto={error} tono="error" />}
        {!cargando && !error && capaActiva && arbol && (
          <ContenidoArbol capa={capaActiva} arbol={arbol} cargando={cargandoArbol} />
        )}
        {!cargando && !error && !capaActiva && (
          <Aviso texto="Tu cuenta todavía no tiene capas registradas." />
        )}
      </div>
    </GlassCard>
  );
}

function Aviso({ texto, tono = "neutro" }: { texto: string; tono?: "neutro" | "error" }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-xs",
        tono === "error"
          ? "border-destructive/30 bg-destructive/10 text-destructive"
          : "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      )}
    >
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{texto}</span>
    </p>
  );
}

function ContenidoArbol({
  capa,
  arbol,
  cargando,
}: {
  capa: PunteroCapa;
  arbol: ResultadoArbol;
  cargando: boolean;
}) {
  const origen =
    arbol.origen === "ambos" ? "Nodo + Drive"
      : arbol.origen === "nodo" ? "Nodo Maggabox"
        : arbol.origen === "drive" ? "Drive"
          : "Sin fuente";

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline" className="gap-1 border-primary/25 bg-primary/5 text-primary">
          <Layers className="h-3 w-3" />
          {origen}
        </Badge>
        <span>{arbol.totalArchivos} archivo{arbol.totalArchivos === 1 ? "" : "s"}</span>
        {arbol.actualizado && <span>· actualizado {fechaLegible(arbol.actualizado)}</span>}
        {cargando && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
      </div>

      {arbol.avisos.map((aviso) => (
        <Aviso key={aviso} texto={aviso} />
      ))}

      {!arbol.vacio && (
        <div className="space-y-1.5">
          {arbol.categorias.map((categoria) => (
            <Categoria key={categoria.nombre} categoria={categoria} capa={capa} />
          ))}
        </div>
      )}
    </>
  );
}

function Categoria({ categoria, capa }: { categoria: CategoriaArbol; capa: PunteroCapa }) {
  return (
    <details className="group rounded-lg border border-border/50 bg-background/30">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-sm font-medium text-foreground">
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
        <FolderTree className="h-4 w-4 shrink-0 text-primary" />
        <span className="truncate">{categoria.nombre}</span>
        <span className="ml-auto text-xs text-muted-foreground">
          {categoria.proyectos.length} proyecto{categoria.proyectos.length === 1 ? "" : "s"}
        </span>
      </summary>
      <div className="space-y-1.5 border-t border-border/40 px-2 py-2">
        {categoria.proyectos.map((proyecto) => (
          <details key={proyecto.nombre} className="group/proyecto rounded-md border border-border/40 bg-background/20">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 text-sm text-foreground">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-open/proyecto:rotate-90" />
              <span className="truncate">{proyecto.nombre}</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {proyecto.etapas.length} etapa{proyecto.etapas.length === 1 ? "" : "s"}
              </span>
            </summary>
            <div className="space-y-1.5 border-t border-border/30 px-2 py-2">
              {proyecto.etapas.map((etapa) => (
                <details key={etapa.nombre} className="group/etapa rounded-md border border-border/30 bg-background/20">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-2 py-1 text-xs font-medium text-muted-foreground">
                    <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open/etapa:rotate-90" />
                    <span className="truncate">{etapa.nombre}</span>
                    <span className="ml-auto">{etapa.archivos.length}</span>
                  </summary>
                  <ul className="space-y-1 border-t border-border/20 px-2 py-1.5">
                    {etapa.archivos.map((archivo) => (
                      <FilaArchivo key={archivo.rutaRelativa} archivo={archivo} capa={capa} />
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </details>
        ))}
      </div>
    </details>
  );
}

function FilaArchivo({ archivo, capa }: { archivo: ArchivoArbol; capa: PunteroCapa }) {
  const Icono = ICONO_INSIGNIA[archivo.insignia];
  const enlace = urlArchivo(archivo, capa);
  const tamano = tamanoLegible(archivo.sizeBytes);

  return (
    <li className="flex items-center gap-2 rounded-md px-2 py-1 text-xs hover:bg-background/50">
      <IconoArchivo nombre={archivo.nombre} />
      {enlace ? (
        <a
          href={enlace}
          target="_blank"
          rel="noopener noreferrer"
          className="min-w-0 flex-1 cursor-pointer truncate text-foreground underline-offset-2 hover:underline"
          title={archivo.rutaRelativa}
        >
          {archivo.nombre}
        </a>
      ) : (
        <span className="min-w-0 flex-1 truncate text-muted-foreground" title={archivo.rutaRelativa}>
          {archivo.nombre}
        </span>
      )}
      {tamano && <span className="shrink-0 text-[10px] text-muted-foreground">{tamano}</span>}
      <Badge
        variant="outline"
        className={cn("shrink-0 gap-1 px-1.5 py-0 text-[10px]", ESTILO_INSIGNIA[archivo.insignia])}
        title={ETIQUETA_INSIGNIA[archivo.insignia]}
      >
        <Icono className="h-2.5 w-2.5" />
        {ETIQUETA_INSIGNIA[archivo.insignia]}
      </Badge>
    </li>
  );
}
