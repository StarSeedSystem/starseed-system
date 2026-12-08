// src/components/library/capas-cuenta-panel.tsx
// Panel de capas de la cuenta en "Mi biblioteca" — árbol vivo con insignias
// Glassmorphism Trinity · nunca lista vacía fingida

"use client";

import * as React from "react";
import { useEffect, useState, useCallback } from "react";
import {
  fetchCapasCuenta,
  obtenerManifiestoCapa,
  aplanarArbol,
  agruparPorCategoria,
  type CapaCuenta,
  type ManifiestoCapa,
  type ArchivoConRuta,
  getSemillaProduccionStarSeed,
} from "@/lib/library/capas-cuenta";
import { tokenVigente } from "@/lib/storage/carpetas-remotas";
import { currentUserRef } from "@/lib/sync/entity-state";

const INSIGNIA_LABELS: Record<string, string> = {
  maggabox: "Maggabox",
  drive: "Drive",
  ambas: "En ambos",
  difiere: "Difiere",
  "fuera-linea": "Fuera de línea",
};

const INSIGNIA_COLORS: Record<string, string> = {
  maggabox: "bg-cyan-500/20 text-cyan-400 border-cyan-500/30",
  drive: "bg-green-500/20 text-green-400 border-green-500/30",
  ambas: "bg-purple-500/20 text-purple-400 border-purple-500/30",
  difiere: "bg-amber-500/20 text-amber-400 border-amber-500/30",
  "fuera-linea": "bg-gray-500/20 text-gray-400 border-gray-500/30",
};

interface CapasCuentaPanelProps {
  className?: string;
}

export function CapasCuentaPanel({ className = "" }: CapasCuentaPanelProps) {
  const [capas, setCapas] = useState<CapaCuenta[]>([]);
  const [manifiesto, setManifiesto] = useState<ManifiestoCapa | null>(null);
  const [fuente, setFuente] = useState<"neurona" | "drive" | "none">("none");
  const [maggaboxOk, setMaggaboxOk] = useState(false);
  const [driveOk, setDriveOk] = useState(false);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [capaActiva, setCapaActiva] = useState<string>("produccion-starseed");

  const cargarCapas = useCallback(async () => {
    try {
      setCargando(true);
      const ref = await currentUserRef();
      if (!ref) {
        const semilla = getSemillaProduccionStarSeed();
        setCapas([{ ...semilla, tipo: "ambas" }]);
        return;
      }
      const capasUsuario = await fetchCapasCuenta(ref.id);
      setCapas(capasUsuario);
      if (capasUsuario.length > 0) {
        setCapaActiva(capasUsuario[0].id);
      }
    } catch (e) {
      setError("No se pudieron cargar las capas de la cuenta");
      const semilla = getSemillaProduccionStarSeed();
      setCapas([{ ...semilla, tipo: "ambas" }]);
    } finally {
      setCargando(false);
    }
  }, []);

  const cargarManifiesto = useCallback(async (capaId: string) => {
    const capa = capas.find((c) => c.id === capaId);
    if (!capa) return;

    setCargando(true);
    setError(null);

    let accessToken: string | undefined;
    if (capa.driveRootId) {
      const token = await tokenVigente("google-drive");
      accessToken = token ?? undefined;
      if (!accessToken) {
        setDriveOk(false);
      }
    }

    const { manifiesto: m, fuente: f, maggaboxOk: mOk, driveOk: dOk } = await obtenerManifiestoCapa(capa, accessToken);
    setManifiesto(m);
    setFuente(f);
    setMaggaboxOk(mOk);
    setDriveOk(dOk);

    if (!m) {
      const motivos: string[] = [];
      if (capa.nodo === "maggabox" || capa.nodo === "otro") {
        motivos.push("Nodo Maggabox no accesible");
      }
      if (capa.driveRootId && !accessToken) {
        motivos.push("Sesión de Drive caducada — vuelve a conectar en Ajustes");
      }
      if (capa.driveRootId && accessToken && !dOk) {
        motivos.push("Manifiesto no encontrado en Drive");
      }
      setError(motivos.join(" · ") || "No hay manifiesto disponible para esta capa");
    } else {
      setError(null);
    }
    setCargando(false);
  }, [capas]);

  useEffect(() => {
    cargarCapas();
  }, [cargarCapas]);

  useEffect(() => {
    if (capaActiva) {
      cargarManifiesto(capaActiva);
    }
  }, [capaActiva, cargarManifiesto]);

  if (cargando && !manifiesto && capas.length === 0) {
    return (
      <div className={`p-6 rounded-2xl border border-border/50 bg-background/60 backdrop-blur-xl ${className}`}>
        <div className="flex items-center gap-3 text-foreground/60">
          <div className="w-5 h-5 border-2 border-primary/50 border-t-primary rounded-full animate-spin" />
          <span className="text-sm">Cargando capas de tu cuenta…</span>
        </div>
      </div>
    );
  }

  if (capas.length === 0) {
    return (
      <div className={`p-6 rounded-2xl border border-border/50 bg-background/60 backdrop-blur-xl ${className}`}>
        <div className="text-center text-foreground/60">
          <p className="text-sm">No hay capas registradas para esta cuenta.</p>
          <p className="text-xs mt-1">Se creará la semilla «Producción StarSeed» al sincronizar.</p>
        </div>
      </div>
    );
  }

  const archivos = manifiesto ? aplanarArbol(manifiesto, maggaboxOk, driveOk) : [];
  const grupos = manifiesto ? agruparPorCategoria(archivos) : new Map<string, Map<string, Map<string, ArchivoConRuta[]>>>();

  return (
    <div className={`rounded-2xl border border-border/50 bg-background/60 backdrop-blur-xl overflow-hidden ${className}`}>
      <div className="p-4 border-b border-border/30 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-lg font-medium text-foreground">Capas de mi cuenta</h2>
          <select
            value={capaActiva}
            onChange={(e) => setCapaActiva(e.target.value)}
            className="px-3 py-1.5 text-sm rounded-lg border border-border/50 bg-background/80 backdrop-blur-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 cursor-pointer"
          >
            {capas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({c.tipo})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 text-xs text-foreground/50">
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-cyan-400" />
            Maggabox: {maggaboxOk ? "Conectado" : "No disponible"}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-green-400" />
            Drive: {driveOk ? "Conectado" : "No disponible"}
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-purple-400" />
            Fuente: {fuente === "neurona" ? "Neurona" : fuente === "drive" ? "Drive" : "Ninguna"}
          </span>
        </div>
      </div>

      {error && !manifiesto && (
        <div className="p-4 border-t border-border/30 bg-destructive/10 border-destructive/20">
          <p className="text-sm text-destructive/90" role="alert">
            {error}
          </p>
        </div>
      )}

      {manifiesto && grupos.size === 0 && (
        <div className="p-8 text-center text-foreground/50">
          <p className="text-sm">Esta capa no tiene archivos en el manifiesto.</p>
          <p className="text-xs mt-1">Ejecuta la sincronía (BIB1201C) para generar el manifiesto.json.</p>
        </div>
      )}

      {manifiesto && grupos.size > 0 && (
        <div className="p-4 max-h-[60vh] overflow-y-auto">
          <dl className="space-y-4">
            {Array.from(grupos.entries()).map(([categoria, proyectos]: [string, Map<string, Map<string, ArchivoConRuta[]>>]) => (
              <div key={categoria} className="space-y-3">
                <dt className="text-xs font-semibold text-foreground/70 uppercase tracking-wider flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-primary/50" />
                  {categoria}
                </dt>
                <dd className="ml-4 space-y-2">
                  {Array.from(proyectos.entries()).map(([proyecto, etapas]: [string, Map<string, ArchivoConRuta[]>]) => (
                    // @ts-expect-error defaultOpen is valid on <details> but not in React types
                    <details key={proyecto} className="group" defaultOpen={true}>
                      <summary className="cursor-pointer flex items-center gap-2 text-sm text-foreground/80 hover:text-foreground select-none">
                        <span className="w-4 h-4 flex items-center justify-center text-[10px] text-foreground/40 group-open:rotate-90 transition-transform">
                          ▸
                        </span>
                        <span className="font-medium">{proyecto}</span>
                        <span className="px-2 py-0.5 text-[10px] rounded-full bg-primary/10 text-primary/80">
                          {Array.from(etapas.values()).reduce((acc, arr) => acc + arr.length, 0)} archivos
                        </span>
                      </summary>
                      <div className="ml-6 mt-2 space-y-2 border-l border-border/30 pl-3">
                        {Array.from(etapas.entries()).map(([etapa, archivosEtapa]: [string, ArchivoConRuta[]]) => (
                          // @ts-expect-error defaultOpen is valid on <details> but not in React types
                          <details key={etapa} className="group" defaultOpen={true}>
                            <summary className="cursor-pointer flex items-center gap-2 text-sm text-foreground/70 hover:text-foreground/90 select-none">
                              <span className="w-4 h-4 flex items-center justify-center text-[10px] text-foreground/40 group-open:rotate-90 transition-transform">
                                ▸
                              </span>
                              <span>{etapa}</span>
                              <span className="px-2 py-0.5 text-[10px] rounded-full bg-secondary/10 text-secondary/80">
                                {archivosEtapa.length} archivos
                              </span>
                            </summary>
                            <div className="ml-4 mt-1 space-y-1">
                              {archivosEtapa.map((archivo: ArchivoConRuta) => (
                                <div
                                  key={archivo.id}
                                  className="flex items-center gap-3 px-3 py-2 rounded-lg bg-background/50 hover:bg-background/80 transition-colors cursor-pointer border border-border/30"
                                  title={`${archivo.nombre} · ${(archivo.tamaño / 1024).toFixed(1)} KB`}
                                >
                                  <span className="w-6 h-6 flex items-center justify-center text-[11px] text-foreground/40">
                                    {archivo.tipo === "pdf" ? "📄" : archivo.tipo === "markdown" ? "📝" : archivo.tipo === "image" ? "🖼️" : "📎"}
                                  </span>
                                  <span className="flex-1 truncate text-sm text-foreground">{archivo.nombre}</span>
                                  <span className={`px-2 py-0.5 text-[10px] rounded-full border ${INSIGNIA_COLORS[archivo.insignia] || INSIGNIA_COLORS["fuera-linea"]}`}>
                                    {INSIGNIA_LABELS[archivo.insignia] || "Desconocido"}
                                  </span>
                                  {(archivo.enlaceDrive || archivo.enlaceMaggabox) && (
                                    <div className="flex items-center gap-1">
                                      {archivo.enlaceDrive && (
                                        <a
                                          href={archivo.enlaceDrive}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1.5 rounded hover:bg-green-500/20 text-green-400 transition-colors cursor-pointer"
                                          title="Abrir en Drive"
                                        >
                                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                                          </svg>
                                        </a>
                                      )}
                                      {archivo.enlaceMaggabox && (
                                        <a
                                          href={archivo.enlaceMaggabox}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1.5 rounded hover:bg-cyan-500/20 text-cyan-400 transition-colors cursor-pointer"
                                          title="Abrir en Maggabox"
                                        >
                                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                                          </svg>
                                        </a>
                                      )}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </details>
                        ))}
                      </div>
                    </details>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <div className="p-3 border-t border-border/30 bg-background/40 backdrop-blur-sm">
        <p className="text-xs text-foreground/50 text-center">
          Última actualización del manifiesto:{" "}
          {manifiesto ? new Date(manifiesto.actualizado).toLocaleString("es-ES") : "—"}
        </p>
      </div>
    </div>
  );
}
