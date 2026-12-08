<<<<<<< HEAD
"use client";

// «Capas de mi cuenta» (BIB1201B) — árbol vivo de las capas de la Biblioteca.
// Categorías → proyectos → etapas → archivos, leídos del `manifiesto.json` que
// publica BIB1201C. Primero por el nodo (Maggabox); sin nodo, de Drive con el
// token del usuario. Insignias honestas y estados que dicen qué falta.
// El registro por cuenta vive en `entity_state(user:<uid>, 'library-capas')` y
// SOLO lleva punteros: el contenido privado nunca se copia a Supabase.

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { GlassCard } from "@/components/ui/glass-card";
import { cn } from "@/lib/utils";
import { Cloud, FolderTree, HardDrive, Loader2, RefreshCw, Server } from "lucide-react";
import { currentUserRef, getEntityStateChecked, setEntityStateChecked, type EntityRef } from "@/lib/sync/entity-state";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { descargar, listarArchivosDeCarpeta } from "@/lib/storage/gdrive-driver";
import {
  CLAVE_ESTADO_CAPAS,
  ETIQUETA_INSIGNIA,
  SEMILLA_CAPAS,
  construirArbol,
  fusionarCapas,
  mensajeEstado,
  normalizarCapas,
  parsearManifiesto,
  type CapaCuenta,
  type InsigniaArchivo,
  type ManifiestoCapa,
} from "@/lib/library/capas-cuenta";

export interface ResultadoManifiesto {
  ok: boolean;
  manifiesto?: ManifiestoCapa | null;
  nodoEnLinea: boolean;
  driveConectado: boolean;
  motivo?: string;
}

export interface CapasCuentaPanelProps {
  /** Biblioteca de la entidad seleccionada (null = aún resolviendo). */
  entidad?: EntityRef | null;
  /** Persistencia inyectable (por defecto, `entity_state` de la cuenta). */
  cargarCapas?: (entidad: EntityRef | null) => Promise<CapaCuenta[]>;
  /** Transporte inyectable (por defecto, nodo Maggabox y Drive). */
  cargarManifiesto?: (capa: CapaCuenta) => Promise<ResultadoManifiesto>;
}

const COLOR_INSIGNIA: Record<InsigniaArchivo, string> = {
  maggabox: "border-amber-400/30 bg-amber-400/10 text-amber-200",
  drive: "border-sky-400/30 bg-sky-400/10 text-sky-200",
  ambos: "border-emerald-400/30 bg-emerald-400/10 text-emerald-200",
  difiere: "border-rose-400/30 bg-rose-400/10 text-rose-200",
  "fuera-de-linea": "border-white/15 bg-white/5 text-muted-foreground",
};

const ICONO_INSIGNIA: Record<InsigniaArchivo, typeof Server> = {
  maggabox: Server,
  drive: Cloud,
  ambos: HardDrive,
  difiere: FolderTree,
  "fuera-de-linea": Cloud,
};

async function cargarCapasReales(entidad: EntityRef | null): Promise<CapaCuenta[]> {
  const ref = entidad?.kind === "user" ? entidad : await currentUserRef();
  if (!ref) return SEMILLA_CAPAS;
  const { row, error } = await getEntityStateChecked<unknown>(ref, CLAVE_ESTADO_CAPAS);
  const capas = fusionarCapas(normalizarCapas(row?.value));
  if (!error && !row) {
    await setEntityStateChecked(ref, CLAVE_ESTADO_CAPAS, capas);
  }
  return capas;
}

async function cargarManifiestoReal(capa: CapaCuenta): Promise<ResultadoManifiesto> {
  const base = (process.env.NEXT_PUBLIC_NEURONA_URL || "http://localhost:8765").replace(/\/+$/, "");
  let nodoEnLinea = false;
  try {
    const r = await fetch(`${base}/manifiesto.json`, { cache: "no-store" });
    if (r.ok) {
      const man = parsearManifiesto(await r.json());
      if (man) return { ok: true, manifiesto: man, nodoEnLinea: true, driveConectado: false };
    }
  } catch {
    /* el nodo no responde: se intenta Drive */
  }

  try {
    const token = await tokenVigente("google-drive");
    if (!token) {
      return { ok: false, manifiesto: null, nodoEnLinea, driveConectado: false, motivo: "sin-drive" };
    }
    if (!capa.driveIdRaiz) {
      return { ok: false, manifiesto: null, nodoEnLinea, driveConectado: true, motivo: "sin-carpeta" };
    }
    const lista = await listarArchivosDeCarpeta(token, capa.driveIdRaiz);
    if (!lista.ok) {
      return { ok: false, manifiesto: null, nodoEnLinea, driveConectado: false, motivo: "drive-error" };
    }
    const archivo = lista.archivos.find((a) => a.name === "manifiesto.json");
    if (!archivo) {
      return { ok: false, manifiesto: null, nodoEnLinea, driveConectado: true, motivo: "sin-manifiesto" };
    }
    const descarga = await descargar(token, archivo.id);
    const man = descarga.ok && descarga.contenido ? parsearManifiesto(descarga.contenido) : null;
    if (!man) {
      return { ok: false, manifiesto: null, nodoEnLinea, driveConectado: true, motivo: "manifiesto-invalido" };
    }
    return { ok: true, manifiesto: man, nodoEnLinea, driveConectado: true };
  } catch {
    return { ok: false, manifiesto: null, nodoEnLinea, driveConectado: false, motivo: "error" };
  }
}

export function CapasCuentaPanel({
  entidad = null,
  cargarCapas = cargarCapasReales,
  cargarManifiesto = cargarManifiestoReal,
}: CapasCuentaPanelProps) {
  const [capas, setCapas] = useState<CapaCuenta[] | null>(null);
  const [resultados, setResultados] = useState<Record<string, ResultadoManifiesto>>({});
  const [cargando, setCargando] = useState(true);
  const [recarga, setRecarga] = useState(0);

  useEffect(() => {
    let vivo = true;
    setCargando(true);
    (async () => {
      try {
        const lista = fusionarCapas(await cargarCapas(entidad));
        if (!vivo) return;
        setCapas(lista);
        const pares = await Promise.all(
          lista.map(async (capa) => [capa.id, await cargarManifiesto(capa)] as const),
        );
        if (!vivo) return;
        setResultados(Object.fromEntries(pares));
      } catch {
        if (vivo) {
          setCapas(SEMILLA_CAPAS);
          setResultados({});
        }
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [entidad, cargarCapas, cargarManifiesto, recarga]);

  return (
    <GlassCard className="flex flex-col gap-4 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <FolderTree className="h-5 w-5 text-trinity-azure" aria-hidden />
        <h2 className="text-lg font-bold">Capas de mi cuenta</h2>
        <span className="text-xs text-muted-foreground">
          Producción StarSeed y las áreas de StarSeed, sincronizadas desde la Maggabox y Drive.
        </span>
        <button
          type="button"
          onClick={() => setRecarga((n) => n + 1)}
          disabled={cargando}
          className="ml-auto inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-white/10 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
        >
          <RefreshCw className={cn("h-3.5 w-3.5", cargando && "animate-spin")} aria-hidden /> Refrescar
        </button>
      </div>

      {cargando ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Cargando capas de tu cuenta…
        </p>
      ) : !capas || capas.length === 0 ? (
        <p className="text-sm text-muted-foreground">Tu cuenta todavía no tiene capas registradas.</p>
      ) : (
        <div className="flex flex-col gap-5">
          {capas.map((capa) => {
            const resultado = resultados[capa.id];
            const arbol = construirArbol(resultado?.manifiesto ?? null);
            const aviso = mensajeEstado({
              nodoEnLinea: resultado?.nodoEnLinea ?? false,
              driveConectado: resultado?.driveConectado ?? false,
              capas: capas.length,
              totalArchivos: arbol.totalArchivos,
            });
            return (
              <section key={capa.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 sm:p-4">
                <header className="flex flex-wrap items-center gap-2">
                  <Server className="h-4 w-4 text-amber-300" aria-hidden />
                  <h3 className="font-semibold">{capa.nombre}</h3>
                  {capa.canal && (
                    <Badge variant="outline" className="border-white/15 text-[11px] text-muted-foreground">
                      {capa.canal}
                    </Badge>
                  )}
                  <span className="ml-auto text-[11px] text-muted-foreground">{capa.nodo}</span>
                </header>
                {aviso && <p className="mt-2 text-xs text-amber-200/90">{aviso}</p>}
                {arbol.categorias.length > 0 && (
                  <div className="mt-3 flex flex-col gap-4">
                    {arbol.categorias.map((categoria) => (
                      <div key={categoria.id}>
                        <h4 className="text-sm font-semibold text-foreground">{categoria.nombre}</h4>
                        <div className="mt-1 flex flex-col gap-3">
                          {categoria.proyectos.map((proyecto) => (
                            <div key={proyecto.id} className="pl-3">
                              <p className="text-xs font-medium text-muted-foreground">{proyecto.nombre}</p>
                              <div className="mt-1 flex flex-col gap-2">
                                {proyecto.etapas.map((etapa) => (
                                  <div key={etapa.id} className="pl-3">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground/80">
                                      {etapa.nombre}
                                    </p>
                                    <ul className="mt-1 flex flex-col gap-1">
                                      {etapa.archivos.map((archivo) => {
                                        const Icono = ICONO_INSIGNIA[archivo.insignia];
                                        return (
                                          <li key={archivo.ruta} className="flex flex-wrap items-center gap-2">
                                            <Icono className="h-3.5 w-3.5 text-muted-foreground" aria-hidden />
                                            {archivo.enlace ? (
                                              <a
                                                href={archivo.enlace}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="cursor-pointer truncate text-sm text-foreground hover:text-trinity-azure hover:underline"
                                              >
                                                {archivo.nombre}
                                              </a>
                                            ) : (
                                              <span className="truncate text-sm text-foreground">{archivo.nombre}</span>
                                            )}
                                            <Badge
                                              variant="outline"
                                              className={cn("border text-[10px]", COLOR_INSIGNIA[archivo.insignia])}
                                            >
                                              {ETIQUETA_INSIGNIA[archivo.insignia]}
                                            </Badge>
                                          </li>
                                        );
                                      })}
                                    </ul>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </GlassCard>
=======
// src/components/library/capas-cuenta-panel.tsx
import * as React from "react";

/** Panel de visualización de capas de cuenta. */
export function CapasCuentaPanel() {
  return (
    <div className="p-4 rounded-lg bg-background border border-border">
      <h2 className="text-lg font-medium text-foreground">Capas de mi cuenta</h2>
      <p className="text-sm text-muted-foreground">
        Árbol vivo de producción StarSeed.
      </p>
      {/* Implementación pendiente de datos */}
    </div>
>>>>>>> a116a4af7 (salvavidas · BIB1201Bc: trabajo del agente antes de las puertas (tsc / vitest))
  );
}
