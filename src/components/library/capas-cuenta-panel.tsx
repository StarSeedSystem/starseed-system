"use client";

// Capas de mi cuenta · panel de la Biblioteca (BIB1201B)
// -----------------------------------------------------------------------------
// Árbol categorías → proyectos → etapas → archivos de cada capa de la cuenta.
// El manifiesto se lee del nodo (Maggabox) por el transporte de neurona que ya
// existe y, si el nodo no responde, de Drive con el token del usuario. Cada
// archivo lleva su insignia honesta; una capa vacía NUNCA se finge vacía: se
// dice qué falta (nodo fuera de línea, sesión de Drive caducada, sin manifiesto).

import { useCallback, useEffect, useState } from "react";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { GlassCard } from "@/components/ui/glass-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ChevronRight, Cloud, CloudOff, Download, FolderTree, HardDrive,
  Loader2, RefreshCw, Server, TriangleAlert,
} from "lucide-react";
import type { EntityRef } from "@/lib/sync/entity-state";
import { currentUserRef } from "@/lib/sync/entity-state";
import {
  asegurarRegistroCapas, fusionarCapas, normalizarManifiesto,
  type ArchivoVista, type CapaPuntero, type FuentesCapa, type Insignia,
  type ResultadoCapas,
} from "@/lib/library/capas-cuenta";

export interface CargaCapas {
  ref: EntityRef | null;
  resultado: ResultadoCapas;
  error: string | null;
}

export type CargadorCapas = () => Promise<CargaCapas>;

export interface CapasCuentaPanelProps {
  cargar?: CargadorCapas;
  alAbrir?: (archivo: ArchivoVista, capa: CapaPuntero) => void;
  className?: string;
}

const ETIQUETA_INSIGNIA: Record<Insignia, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambos: "En ambos",
  difiere: "Difiere",
  "fuera-de-linea": "Fuera de línea",
};

const CLASE_INSIGNIA: Record<Insignia, string> = {
  maggabox: "border-emerald-400/40 text-emerald-300",
  drive: "border-sky-400/40 text-sky-300",
  ambos: "border-primary/40 text-primary",
  difiere: "border-amber-400/40 text-amber-300",
  "fuera-de-linea": "border-muted-foreground/40 text-muted-foreground",
};

async function leerManifiestoNodo(capa: CapaPuntero): Promise<{ enLinea: boolean; manifiesto: ReturnType<typeof normalizarManifiesto> }> {
  try {
    const [{ transporteNeuronaRegistrado }, { crearDriverNeurona }] = await Promise.all([
      import("@/lib/storage/backends"),
      import("@/lib/storage/neurona-driver"),
    ]);
    const transporte = transporteNeuronaRegistrado(capa.nodo);
    if (!transporte) return { enLinea: false, manifiesto: null };
    const enLinea = await transporte.vivo().catch(() => false);
    if (!enLinea) return { enLinea: false, manifiesto: null };
    const driver = crearDriverNeurona(transporte);
    const leido = await driver.obtener(`${capa.ruta}/manifiesto.json`);
    if (!leido.ok || !leido.bytes) return { enLinea: true, manifiesto: null };
    const crudo = JSON.parse(new TextDecoder().decode(leido.bytes)) as unknown;
    return { enLinea: true, manifiesto: normalizarManifiesto(crudo) };
  } catch {
    return { enLinea: false, manifiesto: null };
  }
}

async function hayDriveConectado(): Promise<boolean> {
  try {
    const { tokenVigente } = await import("@/lib/storage/carpetas-remotas");
    return !!(await tokenVigente("google-drive"));
  } catch {
    return false;
  }
}

/** Lee el manifiesto.json de la capa en Drive con el token del usuario (cliente). */
async function leerManifiestoDrive(capa: CapaPuntero): Promise<{ conectado: boolean; manifiesto: ReturnType<typeof normalizarManifiesto> }> {
  if (!capa.driveCarpetaId) return { conectado: false, manifiesto: null };
  try {
    const { tokenVigente } = await import("@/lib/storage/carpetas-remotas");
    const token = await tokenVigente("google-drive");
    if (!token) return { conectado: false, manifiesto: null };
    const q = `name='manifiesto.json' and '${capa.driveCarpetaId}' in parents and trashed=false`;
    const lista = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    if (!lista.ok) return { conectado: lista.status !== 401, manifiesto: null };
    const encontrados = (await lista.json()) as { files?: { id: string }[] };
    const id = encontrados.files?.[0]?.id;
    if (!id) return { conectado: true, manifiesto: null };
    const archivo = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!archivo.ok) return { conectado: true, manifiesto: null };
    return { conectado: true, manifiesto: normalizarManifiesto(await archivo.json()) };
  } catch {
    return { conectado: false, manifiesto: null };
  }
}

const VACIO: ResultadoCapas = { capas: [], avisos: [] };

/** Carga real: registro por cuenta + manifiestos del nodo y de Drive. */
export async function cargarCapasCuenta(): Promise<CargaCapas> {
  const ref = await currentUserRef();
  if (!ref) return { ref: null, resultado: VACIO, error: null };
  const lectura = await asegurarRegistroCapas(ref);
  const hayDrive = await hayDriveConectado();
  const fuentes: Record<string, FuentesCapa> = {};
  for (const capa of lectura.registro.capas) {
    const [nodo, drive] = await Promise.all([leerManifiestoNodo(capa), leerManifiestoDrive(capa)]);
    fuentes[capa.id] = {
      nodoEnLinea: nodo.enLinea,
      driveConectado: drive.conectado || hayDrive,
      manifiestoNodo: nodo.manifiesto,
      manifiestoDrive: drive.manifiesto,
    };
  }
  return { ref, resultado: fusionarCapas(lectura.registro.capas, fuentes), error: lectura.error };
}

function InsigniaBadge({ insignia }: { insignia: Insignia }) {
  return (
    <Badge variant="outline" className={cn("gap-1 text-[10px] font-medium", CLASE_INSIGNIA[insignia])}>
      {insignia === "fuera-de-linea" ? <CloudOff className="h-3 w-3" /> : <Cloud className="h-3 w-3" />}
      {ETIQUETA_INSIGNIA[insignia]}
    </Badge>
  );
}

function Avisos({ avisos }: { avisos: string[] }) {
  if (avisos.length === 0) return null;
  return (
    <ul className="space-y-1">
      {avisos.map((aviso) => (
        <li key={aviso} className="flex items-start gap-2 text-xs text-muted-foreground">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span>{aviso}</span>
        </li>
      ))}
    </ul>
  );
}

function urlDrive(archivo: ArchivoVista): string | null {
  return archivo.idDrive ? `https://drive.google.com/file/d/${archivo.idDrive}/view` : null;
}

function FilaArchivo({ archivo, capa, alAbrir }: { archivo: ArchivoVista; capa: CapaPuntero; alAbrir?: CapasCuentaPanelProps["alAbrir"] }) {
  const enlace = urlDrive(archivo);
  const abrir = () => {
    if (alAbrir) alAbrir(archivo, capa);
    else if (enlace) window.open(enlace, "_blank", "noopener,noreferrer");
  };
  const clickable = !!alAbrir || !!enlace;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-3 py-2 hover:bg-background/40">
      <div className="flex min-w-0 items-center gap-2">
        <FolderTree className="h-4 w-4 shrink-0 text-muted-foreground" />
        <span className="truncate text-sm text-foreground">{archivo.nombre}</span>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <InsigniaBadge insignia={archivo.insignia} />
        {clickable && (
          <button
            type="button"
            onClick={abrir}
            className="cursor-pointer rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground"
            title={enlace ? "Abrir en Drive" : "Abrir"}
          >
            {enlace ? <Download className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        )}
      </div>
    </div>
  );
}

function ArbolCapa({ capa, alAbrir }: { capa: ResultadoCapas["capas"][number]; alAbrir?: CapasCuentaPanelProps["alAbrir"] }) {
  const total = Object.values(capa.insignias).reduce((suma, n) => suma + n, 0);
  return (
    <GlassCard intensity="medium" className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-foreground">{capa.puntero.nombre}</h3>
          <p className="truncate text-xs text-muted-foreground">{capa.puntero.canal || "Sin canal asignado"}</p>
        </div>
        <Badge variant="outline" className="gap-1 text-[10px]">
          <HardDrive className="h-3 w-3" />
          {total} archivo{total === 1 ? "" : "s"}
        </Badge>
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        {(Object.keys(capa.insignias) as Insignia[])
          .filter((insignia) => capa.insignias[insignia] > 0)
          .map((insignia) => (
            <Badge key={insignia} variant="outline" className={cn("text-[10px]", CLASE_INSIGNIA[insignia])}>
              {ETIQUETA_INSIGNIA[insignia]} · {capa.insignias[insignia]}
            </Badge>
          ))}
      </div>

      {capa.vacia ? (
        <Avisos avisos={capa.avisos.length ? capa.avisos : ["Esta capa no tiene archivos que mostrar."]} />
      ) : (
        <div className="space-y-2">
          <Avisos avisos={capa.avisos} />
          {capa.categorias.map((categoria) => (
            <details key={categoria.nombre} className="group rounded-lg border border-white/5 bg-background/20">
              <summary className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm font-medium text-foreground">
                <ChevronRight className="h-4 w-4 transition-transform group-open:rotate-90" />
                {categoria.nombre}
              </summary>
              <div className="space-y-2 px-2 pb-2">
                {categoria.proyectos.map((proyecto) => (
                  <details key={proyecto.nombre} className="rounded-lg bg-background/20">
                    <summary className="flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-foreground/90">
                      <ChevronRight className="h-3.5 w-3.5" />
                      {proyecto.nombre}
                    </summary>
                    <div className="space-y-1 pl-3">
                      {proyecto.etapas.map((etapa) => (
                        <div key={etapa.nombre}>
                          <p className="px-3 py-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">{etapa.nombre}</p>
                          {etapa.archivos.map((archivo) => (
                            <FilaArchivo key={`${etapa.nombre}/${archivo.nombre}`} archivo={archivo} capa={capa.puntero} alAbrir={alAbrir} />
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </GlassCard>
  );
}

export function CapasCuentaPanel({ cargar = cargarCapasCuenta, alAbrir, className }: CapasCuentaPanelProps) {
  const [carga, setCarga] = useState<CargaCapas | null>(null);
  const [cargando, setCargando] = useState(true);

  const refrescar = useCallback(async () => {
    setCargando(true);
    try {
      setCarga(await cargar());
    } catch (error) {
      setCarga({ ref: null, resultado: VACIO, error: (error as Error)?.message ?? "No se pudieron leer las capas." });
    } finally {
      setCargando(false);
    }
  }, [cargar]);

  useEffect(() => {
    void refrescar();
  }, [refrescar]);

  return (
    <section className={cn("space-y-3", className)}>
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
            <Server className="h-5 w-5 text-primary" />
            Capas de mi cuenta
          </h2>
          <p className="text-sm text-muted-foreground">Árbol vivo de tus áreas de StarSeed en la Maggabox y en Drive.</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refrescar()} disabled={cargando} className="cursor-pointer gap-1">
          {cargando ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          Refrescar
        </Button>
      </header>

      {carga?.error && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{carga.error}</span>
        </div>
      )}

      {cargando && !carga ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Leyendo las capas de tu cuenta…
        </div>
      ) : carga && !carga.ref && !carga.error ? (
        <AvisoSesion compacto texto="Inicia sesión para ver las capas de tu cuenta." />
      ) : (
        <>
          <Avisos avisos={carga?.resultado.avisos ?? []} />
          {(carga?.resultado.capas ?? []).map((capa) => (
            <ArbolCapa key={capa.puntero.id} capa={capa} alAbrir={alAbrir} />
          ))}
        </>
      )}
    </section>
  );
}

