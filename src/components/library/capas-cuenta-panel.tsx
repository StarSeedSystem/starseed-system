"use client";

// «Capas de mi cuenta» (BIB1201B): árbol categorías → proyectos → etapas →
// archivos de cada capa, leído del manifiesto vivo de la Maggabox o de Drive.
// Insignias honestas por archivo y avisos cuando falta el nodo o la sesión de
// Drive: nunca se pinta una lista vacía fingiendo que no hay nada.

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Cloud,
  ExternalLink,
  FileText,
  FolderTree,
  GitCompare,
  HardDrive,
  Loader2,
  RefreshCw,
  WifiOff,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import { safeHttpUrl } from "@/lib/library/url-utils";
import { currentUserRef } from "@/lib/sync/entity-state";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { descargar, listarArchivosDeCarpeta } from "@/lib/storage/gdrive-driver";
import {
  CAPA_SEMILLA_PRODUCCION,
  cargarCapa,
  leerManifiestoDelNodo,
  leerRegistroCapas,
  registrarCapa,
  type CapaCuenta,
  type CategoriaCapa,
  type InsigniaCapa,
  type ResultadoCargaCapa,
} from "@/lib/library/capas-cuenta";

export interface CapasCuentaPanelProps {
  capaId?: string;
  leerNodo?: (capa: CapaCuenta) => Promise<unknown | null>;
  leerDrive?: (capa: CapaCuenta) => Promise<unknown | null>;
}

interface CargaCapa {
  capa: CapaCuenta;
  resultado: ResultadoCargaCapa;
}

const INSIGNIAS: Record<
  InsigniaCapa,
  { etiqueta: string; clase: string; Icono: LucideIcon }
> = {
  maggabox: {
    etiqueta: "Maggabox",
    clase: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    Icono: HardDrive,
  },
  drive: {
    etiqueta: "Drive",
    clase: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    Icono: Cloud,
  },
  ambos: {
    etiqueta: "En ambos",
    clase: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    Icono: CheckCircle2,
  },
  difiere: {
    etiqueta: "Difiere",
    clase: "border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300",
    Icono: GitCompare,
  },
  "fuera-de-linea": {
    etiqueta: "Fuera de línea",
    clase: "border-border bg-muted/60 text-muted-foreground",
    Icono: WifiOff,
  },
};

async function leerManifiestoDeDrive(capa: CapaCuenta): Promise<unknown | null> {
  const token = await tokenVigente("google-drive");
  if (!token) return null;
  const listado = await listarArchivosDeCarpeta(token, capa.driveId);
  if (!listado.ok) return null;
  const archivo = listado.archivos.find((a) => a.name === "manifiesto.json");
  if (!archivo) return null;
  const descarga = await descargar(token, archivo.id);
  if (!descarga.ok || descarga.contenido === undefined) return null;
  try {
    return JSON.parse(descarga.contenido) as unknown;
  } catch {
    return null;
  }
}

function BadgeInsignia({ insignia }: { insignia: InsigniaCapa }) {
  const { etiqueta, clase, Icono } = INSIGNIAS[insignia];
  return (
    <Badge variant="outline" className={cn("gap-1", clase)}>
      <Icono className="h-3 w-3" aria-hidden />
      {etiqueta}
    </Badge>
  );
}

function ArbolCapa({ categorias }: { categorias: CategoriaCapa[] }) {
  if (categorias.length === 0) return null;
  return (
    <div className="space-y-2">
      {categorias.map((categoria) => {
        const proyectos = categoria.proyectos.length;
        return (
          <details key={categoria.id} className="group rounded-xl border border-border/60 bg-background/30" open>
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
              <FolderTree className="h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{categoria.nombre}</span>
              <Badge variant="secondary" className="shrink-0">
                {proyectos} {proyectos === 1 ? "proyecto" : "proyectos"}
              </Badge>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
            </summary>
            <div className="space-y-2 border-t border-border/50 p-2 pl-4">
              {categoria.proyectos.map((proyecto) => (
                <details key={proyecto.id} className="group rounded-lg border border-border/40 bg-background/30">
                  <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-2 [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1 truncate text-sm">{proyecto.nombre}</span>
                    <span className="text-xs text-muted-foreground">{proyecto.etapas.length} etapas</span>
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
                  </summary>
                  <div className="space-y-2 border-t border-border/40 p-2 pl-4">
                    {proyecto.etapas.map((etapa) => (
                      <details key={etapa.id} className="group rounded-lg bg-background/40">
                        <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 [&::-webkit-details-marker]:hidden">
                          <span className="min-w-0 flex-1 truncate text-xs font-medium uppercase tracking-wide text-muted-foreground">
                            {etapa.nombre}
                          </span>
                          <span className="text-xs text-muted-foreground">{etapa.archivos.length}</span>
                          <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" aria-hidden />
                        </summary>
                        <ul className="space-y-1.5 p-2">
                          {etapa.archivos.map((archivo) => {
                            const href = safeHttpUrl(archivo.enlace ?? archivo.enlaceDrive);
                            return (
                              <li
                                key={archivo.id}
                                className="flex flex-wrap items-center gap-2 rounded-lg border border-border/40 bg-background/50 px-2.5 py-2"
                              >
                                <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                                <span className="min-w-0 flex-1 truncate text-xs" title={archivo.ruta}>
                                  {archivo.nombre}
                                </span>
                                <BadgeInsignia insignia={archivo.insignia} />
                                {href ? (
                                  <a
                                    href={href}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-primary underline-offset-2 hover:underline"
                                  >
                                    Abrir
                                    <ExternalLink className="h-3 w-3" aria-hidden />
                                  </a>
                                ) : null}
                              </li>
                            );
                          })}
                        </ul>
                      </details>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </details>
        );
      })}
    </div>
  );
}

function TarjetaCapa({ carga }: { carga: CargaCapa }) {
  const { capa, resultado } = carga;
  return (
    <GlassCard intensity="medium" className="p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold">{capa.nombre}</h3>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">{capa.canal}</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="outline" className="gap-1">
            <HardDrive className="h-3 w-3" aria-hidden />
            {capa.nodo}
          </Badge>
          <Badge variant="outline" className="gap-1">
            <Cloud className="h-3 w-3" aria-hidden />
            Drive
          </Badge>
          <Badge variant="secondary">
            {resultado.totalArchivos} {resultado.totalArchivos === 1 ? "archivo" : "archivos"}
          </Badge>
        </div>
      </div>

      {resultado.avisos.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {resultado.avisos.map((aviso) => (
            <li
              key={aviso}
              className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>{aviso}</span>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-4">
        {resultado.categorias.length > 0 ? (
          <ArbolCapa categorias={resultado.categorias} />
        ) : resultado.avisos.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border/60 px-3 py-4 text-center text-xs text-muted-foreground">
            No hay archivos que mostrar en esta capa todavía.
          </p>
        ) : null}
      </div>
    </GlassCard>
  );
}

export function CapasCuentaPanel({ capaId, leerNodo, leerDrive }: CapasCuentaPanelProps) {
  const [cargas, setCargas] = useState<CargaCapa[]>([]);
  const [cargando, setCargando] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  const [sinSesion, setSinSesion] = useState(false);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    setAviso(null);
    setSinSesion(false);
    void (async () => {
      const ref = await currentUserRef();
      if (!vivo) return;
      if (!ref) {
        setSinSesion(true);
        setCargando(false);
        return;
      }
      const registro = await leerRegistroCapas(ref.id);
      if (!vivo) return;
      let capas = registro.capas;
      if (!capas.some((c) => c.id === CAPA_SEMILLA_PRODUCCION.id)) {
        capas = (await registrarCapa(ref.id, CAPA_SEMILLA_PRODUCCION)).capas;
        if (!vivo) return;
      }
      const visibles = capaId ? capas.filter((c) => c.id === capaId) : capas;
      const resultados = await Promise.all(
        visibles.map(async (capa) => ({
          capa,
          resultado: await cargarCapa({
            leerNodo: () => (leerNodo ? leerNodo(capa) : leerManifiestoDelNodo(capa)),
            leerDrive: () => (leerDrive ? leerDrive(capa) : leerManifiestoDeDrive(capa)),
          }),
        })),
      );
      if (!vivo) return;
      setCargas(resultados);
      setCargando(false);
    })().catch(() => {
      if (vivo) {
        setAviso("No se pudieron cargar las capas de la cuenta. Vuelve a intentarlo.");
        setCargando(false);
      }
    });
    return () => {
      vivo = false;
    };
  }, [capaId, leerNodo, leerDrive, recarga]);

  return (
    <section className="space-y-4">
      <GlassCard intensity="high" className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <FolderTree className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">Capas de mi cuenta</h2>
            <p className="truncate text-xs text-muted-foreground">
              Producción StarSeed y las áreas, desde la Maggabox y Drive.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setRecarga((n) => n + 1)}
          disabled={cargando}
          className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border/60 bg-background/40 px-3 py-1.5 text-xs font-medium transition-colors hover:bg-background/70 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", cargando && "animate-spin")} aria-hidden />
          Actualizar
        </button>
      </GlassCard>

      {sinSesion ? (
        <AvisoSesion
          compacto
          texto="Inicia sesión para ver las capas de tu cuenta."
          detalle="Con tu cuenta se leen los manifiestos de la Maggabox y de Drive."
        />
      ) : aviso ? (
        <GlassCard intensity="low" className="flex items-start gap-2 border-amber-500/30 p-3 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>{aviso}</span>
        </GlassCard>
      ) : null}

      {cargando ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Leyendo las capas de la cuenta…
        </div>
      ) : (
        <div className="space-y-3">
          {cargas.map((carga) => (
            <TarjetaCapa key={carga.capa.id} carga={carga} />
          ))}
        </div>
      )}
    </section>
  );
}
