"use client";

/**
 * SesionesOtrasApps — Sesiones activas de otras apps (Audiomorphic, Omnifrecuencias…) por aparato (2026-11-27).
 * ============================================================================================================
 * Identifica qué aparato(s) activos están usando cada app conectada o externa (mostrando el @idUnico,
 * color y estado de sincronización del aparato junto al apellido de su neurona) y ofrece las opciones
 * disponibles sobre todas las neuronas de la cuenta.
 */

import { useEffect, useMemo, useState } from "react";
import { AppWindow, Check, Cpu, RefreshCw, Sliders } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  colorEsteAparato,
  idUnicoEsteAparato,
  nombreEsteAparato,
  setPermission,
  type Neuron,
  type NeuronPermissions,
} from "@/lib/neurons/neurons";
import { neuronDeviceSyncId } from "@/lib/network/identidad-dispositivo";
import { usePresenciaNeuronas } from "@/lib/neurons/presencia";
import {
  EVENTO_SESIONES_APPS,
  agruparSesionesPorApp,
  aparatoDeSesion,
  detectarAppsLocalesActivas,
  sesionesConHistorial,
  type AparatoSesionResultado,
  type SesionAppLocal,
  type SesionConHistorial,
} from "@/lib/neurons/sesiones-apps";

export interface SesionesOtrasAppsProps {
  neuronas: readonly Neuron[];
  onAbrirNeurona?: (neuronaId: string) => void;
  className?: string;
}

export function SesionesOtrasApps({ neuronas, onAbrirNeurona, className }: SesionesOtrasAppsProps) {
  const presencia = usePresenciaNeuronas();
  const [locales, setLocales] = useState<SesionAppLocal[]>([]);
  const [appAbierta, setAppAbierta] = useState<string | null>(null);
  const [sesionNeurona, setSesionNeurona] = useState<Map<string, string>>(new Map());

  const recargarLocales = () => {
    setLocales(detectarAppsLocalesActivas());
  };

  useEffect(() => {
    recargarLocales();
    const h = () => recargarLocales();
    window.addEventListener(EVENTO_SESIONES_APPS, h);
    window.addEventListener("storage", h);
    const t = window.setInterval(recargarLocales, 15_000);
    return () => {
      window.removeEventListener(EVENTO_SESIONES_APPS, h);
      window.removeEventListener("storage", h);
      window.clearInterval(t);
    };
  }, []);

  const neuronaActual = neuronas.find((n) => n.isThisDevice) ?? null;

  const grupos = useMemo(
    () =>
      agruparSesionesPorApp({
        presenciaMedios: presencia.medios,
        neuronas,
        sesionesLocales: locales,
        neuronaActualId: neuronaActual?.id ?? null,
        aparatoActual: {
          id: neuronDeviceSyncId() || "este-aparato",
          idUnico: typeof idUnicoEsteAparato === "function" ? idUnicoEsteAparato() : "este-aparato",
          nombre: typeof nombreEsteAparato === "function" ? nombreEsteAparato() || (neuronaActual?.name ?? "Este aparato") : "Este aparato",
          color: typeof colorEsteAparato === "function" ? colorEsteAparato() : "#38bdf8",
          plataforma: neuronaActual?.capabilities?.platform,
        },
      }),
    [presencia.medios, neuronas, locales, neuronaActual],
  );

  const historico = useMemo(() => {
    const todas: SesionAppLocal[] = [];
    for (const g of grupos) {
      for (const ap of g.aparatosActivos) {
        todas.push({
          appId: ap.appId,
          nombre: ap.appNombre,
          origen: ap.origen,
          desde: ap.desde,
          activa: true,
        });
      }
    }
    for (const s of locales) {
      if (!todas.some((t) => t.appId === s.appId && t.desde === s.desde)) {
        todas.push(s);
      }
    }
    return sesionesConHistorial(todas, Date.now());
  }, [grupos, locales]);

  const sesionesConAparato = useMemo(() => {
    const mapa = new Map<string, AparatoSesionResultado>();
    for (const s of historico) {
      const res = aparatoDeSesion(s, neuronas);
      mapa.set(s.appId, res);
    }
    return mapa;
  }, [historico, neuronas]);

  const alternarPermisoNeurona = (n: Neuron, key: keyof NeuronPermissions) => {
    const nuevo = !(n.permissions?.[key] ?? true);
    try {
      setPermission(n.id, key, nuevo);
      toast.success(`Permiso «${key}» en ${n.name}: ${nuevo ? "activo" : "apagado"}`);
    } catch {
      toast.error("No se pudo cambiar el permiso de esa neurona");
    }
  };

  const manejarSeleccionNeurona = (appId: string, neuronaId: string) => {
    const nueva = new Map(sesionNeurona);
    nueva.set(appId, neuronaId);
    setSesionNeurona(nueva);
    toast.success(`Sesión asociada a neurona`);
  };

  return (
    <section
      className={cn("w-full min-w-0 max-w-full rounded-2xl border border-white/10 bg-black/25 p-3 sm:p-4 space-y-3", className)}
      aria-label="Sesiones de otras apps"
      data-testid="sesiones-otras-apps"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h4 className="flex items-center gap-2 text-sm font-semibold text-white">
            <AppWindow className="h-4 w-4 text-fuchsia-300" aria-hidden />
            Sesiones de otras apps (Audiomorphic y ecosistema)
          </h4>
          <p className="text-xs text-white/55">
            Reconoce qué aparato(s) activos usan cada app conectada junto con las opciones de todas las neuronas disponibles.
          </p>
        </div>
        <Button size="sm" variant="ghost" className="cursor-pointer h-8 gap-1.5 text-xs" onClick={recargarLocales}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Detectar sesiones
        </Button>
      </div>

      {historico.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-xs text-white/55">
          No hay sesiones de apps externas detectadas. Cuando abras Audiomorphic u otra app conectada en cualquier dispositivo, aparecerá aquí con su aparato y opciones de neurona.
        </p>
      ) : (
        <div className="space-y-2.5">
          {historico.map((s) => {
            const aparatoRes = sesionesConAparato.get(s.appId);
            const aparato = aparatoRes?.aparato;
            const neuronaAsociada = aparatoRes?.neurona;
            const certeza = aparatoRes?.certeza ?? "desconocida";
            const motivo = aparatoRes?.motivo ?? "Sin datos para identificar el aparato";
            const neuronaSeleccionada = sesionNeurona.get(s.appId);

            return (
              <div key={s.appId} className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                      {s.nombre}
                      {s.origen && <span className="text-[11px] text-white/50">· {s.origen}</span>}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-white/70">
                      {s.activa ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-300 px-2 py-0.5">
                          <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
                          Activa ahora
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-300 px-2 py-0.5">
                          {s.ultimaVez ? `Última vez {s.ultimaVez}` : "Inactiva"}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Aparato detectado o no reconocido */}
                <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5 space-y-2">
                  {aparato ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-full ring-1 ring-white/40"
                        style={{ backgroundColor: aparato.color }}
                        aria-hidden
                      />
                      <span className="font-semibold text-white/90">{aparato.nombre}</span>
                      <span className="rounded border border-white/15 bg-black/40 px-1.5 py-px font-mono text-[10px] text-white/80">
                        @{aparato.idUnico}
                      </span>
                      <span className="text-white/55">· Neurona: {neuronaAsociada?.name ?? "desconocida"}</span>
                      {aparato.plataforma && <span className="text-white/45">({aparato.plataforma})</span>}
                      <span
                        className={cn(
                          "ml-auto rounded-full px-1.5 py-0.5 text-[9px] font-semibold",
                          certeza === "segura" ? "bg-emerald-500/15 text-emerald-300" :
                          certeza === "probable" ? "bg-sky-500/15 text-sky-300" : "bg-amber-500/15 text-amber-200"
                        )}
                      >
                        {certeza === "segura" ? "Identificación segura" : certeza === "probable" ? "Identificación probable" : "Sin identificar"}
                      </span>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 text-white/60">
                      <span className="size-2.5 shrink-0 rounded-full ring-1 ring-white/20 bg-white/10" aria-hidden />
                      <span className="font-medium">Aparato sin reconocer</span>
                      <span className="text-white/45 text-xs">({motivo})</span>
                    </div>
                  )}

                  {/* Selector de neurona para esta sesión */}
                  <div className="border-t border-white/10 pt-2.5 space-y-2">
                    <label className="flex items-center gap-1.5 text-xs font-medium text-white/75 cursor-pointer">
                      <Cpu className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                      Usar con la neurona…
                    </label>
                    <select
                      value={neuronaSeleccionada ?? ""}
                      onChange={(e) => e.target.value && manejarSeleccionNeurona(s.appId, e.target.value)}
                      disabled={neuronas.length === 0}
                      className="w-full cursor-pointer rounded bg-black/40 border border-white/10 px-2 py-1.5 text-xs text-white/90 focus:outline-none focus:ring-1 focus:ring-sky-400"
                    >
                      <option value="">— Seleccionar neurona —</option>
                      {neuronas.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.name} {n.online ? "(en línea)" : "(en espera)"}
                        </option>
                      ))}
                    </select>
                    {neuronaSeleccionada && (
                      <p className="text-[10px] text-sky-300">
                        Asociada a: {neuronas.find((n) => n.id === neuronaSeleccionada)?.name ?? neuronaSeleccionada}
                      </p>
                    )}
                    {neuronas.length === 0 && (
                      <p className="text-[10px] text-amber-300">No hay neuronas disponibles en la cuenta</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default SesionesOtrasApps;
