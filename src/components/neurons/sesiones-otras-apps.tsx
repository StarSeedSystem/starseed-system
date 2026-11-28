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
  type AparatoDeSesionResultado,
  type SesionAppLocal,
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
  const [selectorNeurona, setSelectorNeurona] = useState<Record<string, string>>({});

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

  const todasLasSesiones = useMemo(() => {
    const entradas: Array<{
      appId: string;
      nombre: string;
      origen?: string;
      activa: boolean;
      desde: number;
      ultimaVez?: string;
      aparato?: AparatoDeSesionResultado["aparato"];
      neurona?: AparatoDeSesionResultado["neurona"];
      certeza: AparatoDeSesionResultado["certeza"];
      motivo: string;
      fuente: "presencia" | "local" | "historial";
    }> = [];

    for (const g of grupos) {
      for (const ap of g.aparatosActivos) {
        entradas.push({
          appId: g.appId,
          nombre: g.nombre,
          origen: g.origen,
          activa: true,
          desde: ap.desde,
          aparato: {
            id: ap.aparatoId,
            nombre: ap.aparatoNombre,
            idUnico: ap.aparatoIdUnico,
            huella: null,
            equipo: null,
            so: null,
            ts: ap.desde,
          },
          neurona: neuronas.find((n) => n.id === ap.neuronaId) ?? null,
          certeza: "segura" as const,
          motivo: `presencia en tiempo real desde ${ap.aparatoNombre} (${ap.neuronaNombre})`,
          fuente: "presencia",
        });
      }
    }

    const conHistorial = sesionesConHistorial(locales);
    for (const s of conHistorial) {
      const yaExiste = entradas.some((e) => e.appId === s.appId && e.fuente === "presencia" && e.activa);
      if (yaExiste) continue;
      const match = aparatoDeSesion(s, neuronas);
      entradas.push({
        appId: s.appId,
        nombre: s.nombre,
        origen: s.origen,
        activa: s.activa,
        desde: s.desde,
        ultimaVez: s.ultimaVez,
        aparato: match.aparato,
        neurona: match.neurona,
        certeza: match.certeza,
        motivo: match.motivo,
        fuente: s.activa ? "local" : "historial",
      });
    }

    entradas.sort((a, b) => {
      if (a.activa && !b.activa) return -1;
      if (!a.activa && b.activa) return 1;
      return b.desde - a.desde;
    });

    return entradas;
  }, [grupos, locales, neuronas]);

  const alternarPermisoNeurona = (n: Neuron, key: keyof NeuronPermissions) => {
    const nuevo = !(n.permissions?.[key] ?? true);
    try {
      setPermission(n.id, key, nuevo);
      toast.success(`Permiso «${key}» en ${n.name}: ${nuevo ? "activo" : "apagado"}`);
    } catch {
      toast.error("No se pudo cambiar el permiso de esa neurona");
    }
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

      {todasLasSesiones.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/15 px-3 py-4 text-xs text-white/55">
          No hay sesiones activas de apps externas detectadas ahora en tus aparatos. Cuando abras Audiomorphic u otra app conectada en cualquier dispositivo, aparecerá aquí con su aparato activo y opciones de neurona.
        </p>
      ) : (
        <div className="space-y-2.5">
          {todasLasSesiones.map((s, idx) => {
            const abierta = appAbierta === s.appId;
            const neuronaSeleccionada = selectorNeurona[s.appId];
            const tieneMecanismoGuardado = typeof window !== "undefined";

            return (
              <div key={`${s.appId}-${idx}`} className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                      {s.nombre}
                      <Badge variant="outline" className="border-fuchsia-400/35 bg-fuchsia-500/15 text-[10px] text-fuchsia-200">
                        {grupos.find((g) => g.appId === s.appId)?.aparatosActivos.length ?? 0} aparato{grupos.find((g) => g.appId === s.appId)?.aparatosActivos.length === 1 ? "" : "s"} activo{grupos.find((g) => g.appId === s.appId)?.aparatosActivos.length === 1 ? "" : "s"}
                      </Badge>
                    </p>
                    {s.origen && <p className="text-[11px] text-white/50">{s.origen}</p>}
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="cursor-pointer h-8 gap-1.5 text-xs"
                    onClick={() => setAppAbierta(abierta ? null : s.appId)}
                  >
                    <Sliders className="h-3.5 w-3.5" aria-hidden />
                    {abierta ? "Ocultar detalles" : "Ver detalles y neuronas"}
                  </Button>
                </div>

                {/* Info del aparato reconocido o no reconocido */}
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2 text-xs">
                  {s.aparato ? (
                    <>
                      <span className="size-2.5 shrink-0 rounded-full ring-1 ring-white/40" style={{ backgroundColor: s.aparato.idUnico ? `hsl(${parseInt(s.aparato.idUnico.slice(-6), 16) % 360}, 60%, 50%)` : "#38bdf8" }} aria-hidden />
                      <span className="font-semibold text-white/90">{s.aparato.nombre || "Aparato"}</span>
                      {s.aparato.idUnico && (
                        <span className="rounded border border-white/15 bg-black/40 px-1.5 py-px font-mono text-[10px] text-white/80">
                          @{s.aparato.idUnico}
                        </span>
                      )}
                      <span className="text-white/55">· Neurona: {s.neurona?.name}</span>
                      <span className={cn(
                        "ml-auto rounded-full px-1.5 py-0.5 text-[9px] font-semibold",
                        s.certeza === "segura" ? "bg-emerald-500/15 text-emerald-300" :
                        s.certeza === "probable" ? "bg-amber-500/15 text-amber-200" :
                        "bg-slate-500/15 text-slate-300"
                      )}>
                        {s.certeza === "segura" ? "Reconocido (huella)" :
                         s.certeza === "probable" ? "Reconocido (equipo+SO)" :
                         "Aparato sin reconocer"}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="size-2.5 shrink-0 rounded-full ring-1 ring-white/40 bg-slate-500/50" aria-hidden />
                      <span className="font-semibold text-white/90">Aparato sin reconocer</span>
                      <span className="text-white/50 text-[10px] ml-auto">{s.motivo}</span>
                    </>
                  )}
                </div>

                {/* Activa ahora / última vez */}
                <div className="flex items-center gap-2 text-[11px] text-white/60">
                  {s.activa ? (
                    <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-300 px-1.5 py-0.5">
                      <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden />
                      Activa ahora
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 rounded-full bg-amber-500/15 text-amber-200 px-1.5 py-0.5">
                      {s.ultimaVez ? (
                        <>
                          <span className="size-1.5 rounded-full bg-amber-400" aria-hidden />
                          Última vez {s.ultimaVez}
                        </>
                      ) : (
                        <>
                          <span className="size-1.5 rounded-full bg-amber-400" aria-hidden />
                          Inactiva
                        </>
                      )}
                    </span>
                  )}
                </div>

                {/* Selector "Usar con la neurona..." */}
                <div className="space-y-2 border-t border-white/10 pt-2.5">
                  <p className="flex items-center gap-1.5 text-xs font-medium text-white/75">
                    <Cpu className="h-3.5 w-3.5 text-cyan-300" aria-hidden />
                    Usar con la neurona…
                  </p>
                  <select
                    value={neuronaSeleccionada || ""}
                    onChange={(e) => setSelectorNeurona({ ...selectorNeurona, [s.appId]: e.target.value })}
                    disabled={!tieneMecanismoGuardado}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1.5 text-xs text-white/90 focus:outline-none focus:ring-1 focus:ring-cyan-400 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <option value="">— Elige una neurona —</option>
                    {neuronas.map((n) => (
                      <option key={n.id} value={n.id}>
                        {n.name} ({n.kind}){n.online ? " · en línea" : " · en espera"}
                      </option>
                    ))}
                  </select>
                  {!tieneMecanismoGuardado && (
                    <p className="text-[10px] text-white/40">
                      Selector deshabilitado: no hay mecanismo de persistencia disponible (requiere localStorage).
                    </p>
                  )}
                  {neuronaSeleccionada && (
                    <p className="text-[10px] text-emerald-300">
                      Preferencia guardada: {neuronas.find((n) => n.id === neuronaSeleccionada)?.name}
                    </p>
                  )}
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
