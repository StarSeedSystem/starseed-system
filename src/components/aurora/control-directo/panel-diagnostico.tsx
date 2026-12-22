"use client";

/**
 * Panel "Revisar control directo" con herramientas de prueba.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * - `app/Sources/freefall-client/Probe.swift` (diagnóstico de capas)
 * - `Connect.swift` (connect, act, ax, locate/read/hit, elements)
 * - `app/Sources/FreefallApp/SettingsView.swift` (Permissions, About)
 *
 * Se abre desde Ajustes › Control directo y desde el botón "Revisar" de los mensajes de FDI1221D.
 */

import { useState, useCallback } from "react";
import { Check, Copy, RefreshCw, Table, Terminal, MousePointer, Clipboard, AlertTriangle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CapaDiagnostico, ResultadoDiagnostico } from "@/lib/control-directo/diagnostico";
import type { ArregloDiagnostico } from "@/lib/control-directo/diagnostico-arreglos";
import type { EstadoPreparacion } from "@/lib/control-directo/__tests__/preparacion-1221.types";
import {
  obtenerTablaElementos,
  probarOrdenEnEnsayo,
  leerBajoPunto,
  type ElementoTablaVisible,
  type VeredictoPrueba,
  type InfoBajoPunto,
} from "@/lib/control-directo/diagnostico-herramientas";

export interface PanelDiagnosticoProps {
  capas: CapaDiagnostico[];
  revision: Record<string, ResultadoDiagnostico>;
  arreglos: ArregloDiagnostico[];
  permisos: EstadoPreparacion;
  informe: string;
  onRevisar?: () => void | Promise<void>;
  onVerTabla?: () => Promise<ElementoTablaVisible[]>;
  onProbarOrden?: (orden: string) => Promise<VeredictoPrueba>;
  onLeerPunto?: (x: number, y: number) => Promise<InfoBajoPunto>;
}

function iconosPorEstado(pasa: boolean): { icono: React.ReactNode; color: string } {
  return pasa
    ? { icono: <Check className="h-4 w-4 text-emerald-400" />, color: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300" }
    : { icono: <AlertTriangle className="h-4 w-4 text-rose-400" />, color: "border-rose-400/30 bg-rose-500/10 text-rose-300" };
}

const PERMISO_ICONOS: Record<EstadoPreparacion["permisos"]["accesibilidad"], { icono: React.ReactNode; color: string; texto: string }> = {
  si: { icono: <Check className="h-4 w-4 text-emerald-400" />, color: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300", texto: "Concedido" },
  no: { icono: <AlertTriangle className="h-4 w-4 text-rose-400" />, color: "border-rose-400/30 bg-rose-500/10 text-rose-300", texto: "Denegado" },
  desconocido: { icono: <AlertTriangle className="h-4 w-4 text-amber-400" />, color: "border-amber-400/30 bg-amber-500/10 text-amber-300", texto: "Desconocido" },
  "no-aplica": { icono: <span className="h-4 w-4 text-white/30">—</span>, color: "border-white/10 bg-white/5 text-white/40", texto: "No aplica" },
};

const VEREDICTO_COLORES: Record<VeredictoPrueba["veredicto"], string> = {
  permitir: "border-emerald-400/40 bg-emerald-500/15 text-emerald-100",
  confirmar: "border-amber-400/40 bg-amber-500/15 text-amber-100",
  denegar: "border-rose-400/40 bg-rose-500/15 text-rose-100",
  rechazada: "border-rose-400/40 bg-rose-500/10 text-rose-100",
  omitida: "border-white/15 bg-white/5 text-white/60",
  repetida: "border-white/15 bg-white/5 text-white/60",
  replanificar: "border-sky-400/40 bg-sky-500/10 text-sky-100",
};

const VEREDICTO_TEXTOS: Record<VeredictoPrueba["veredicto"], string> = {
  permitir: "Haría",
  confirmar: "Preguntaría",
  denegar: "No",
  rechazada: "No entendida",
  omitida: "Omitida",
  repetida: "Repetida",
  replanificar: "Replanea",
};

export function PanelDiagnostico({
  capas,
  revision,
  arreglos,
  permisos,
  informe,
  onRevisar,
  onVerTabla,
  onProbarOrden,
  onLeerPunto,
}: PanelDiagnosticoProps) {
  const [tablaElementos, setTablaElementos] = useState<ElementoTablaVisible[] | null>(null);
  const [cargandoTabla, setCargandoTabla] = useState(false);
  const [ordenPrueba, setOrdenPrueba] = useState("");
  const [veredictoPrueba, setVeredictoPrueba] = useState<VeredictoPrueba | null>(null);
  const [probandoOrden, setProbandoOrden] = useState(false);
  const [puntoX, setPuntoX] = useState("");
  const [puntoY, setPuntoY] = useState("");
  const [infoPunto, setInfoPunto] = useState<InfoBajoPunto | null>(null);
  const [leyendoPunto, setLeyendoPunto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [revisando, setRevisando] = useState(false);

  const manejarCopiarInforme = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(informe);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch (error) {
      console.error("Error al copiar:", error);
    }
  }, [informe]);

  const manejarRevisar = useCallback(async () => {
    if (!onRevisar) return;
    setRevisando(true);
    try {
      await onRevisar();
    } finally {
      setRevisando(false);
    }
  }, [onRevisar]);

  const manejarVerTabla = useCallback(async () => {
    setCargandoTabla(true);
    try {
      const tabla = onVerTabla ? await onVerTabla() : await obtenerTablaElementos();
      setTablaElementos(tabla);
    } finally {
      setCargandoTabla(false);
    }
  }, [onVerTabla]);

  const manejarProbarOrden = useCallback(async () => {
    if (!ordenPrueba.trim()) return;
    setProbandoOrden(true);
    try {
      const veredicto = onProbarOrden ? await onProbarOrden(ordenPrueba) : await probarOrdenEnEnsayo(ordenPrueba);
      setVeredictoPrueba(veredicto);
    } finally {
      setProbandoOrden(false);
    }
  }, [ordenPrueba, onProbarOrden]);

  const manejarLeerPunto = useCallback(async () => {
    const x = parseInt(puntoX, 10);
    const y = parseInt(puntoY, 10);
    if (isNaN(x) || isNaN(y)) return;
    setLeyendoPunto(true);
    try {
      const info = onLeerPunto ? await onLeerPunto(x, y) : leerBajoPunto(x, y);
      setInfoPunto(info);
    } finally {
      setLeyendoPunto(false);
    }
  }, [puntoX, puntoY, onLeerPunto]);

  return (
    <section
      data-control-directo=""
      role="dialog"
      aria-modal="false"
      aria-label="Revisar control directo"
      className="fixed bottom-24 right-4 z-[85] flex max-h-[min(40rem,calc(100vh-8rem))] w-[25rem] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[22px] border border-white/12 bg-zinc-950/75 text-white shadow-2xl shadow-black/50 backdrop-blur-2xl"
    >
      {/* Filo Trinity */}
      <div aria-hidden className="h-[2px] w-full shrink-0 bg-gradient-to-r from-[#007FFF] via-[#39FF14] to-[#FFBF00] opacity-80" />

      <header className="flex items-center gap-2 px-3.5 pt-3">
        <h2 className="text-[13px] font-semibold leading-tight flex-1">Revisar control directo</h2>
        <button
          type="button"
          onClick={manejarCopiarInforme}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-[12px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 hover:bg-white/10 text-white/70"
          aria-label={copiado ? "Informe copiado" : "Copiar informe"}
          title={copiado ? "Informe copiado" : "Copiar informe diagnóstico"}
        >
          <Clipboard className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={manejarRevisar}
          disabled={revisando}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-[12px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 hover:bg-white/10 text-white/70 disabled:opacity-45 disabled:cursor-not-allowed"
          aria-label="Volver a revisar capas"
          title="Volver a revisar"
        >
          <RefreshCw className={cn("h-4 w-4", revisando && "animate-spin")} />
        </button>
      </header>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-3.5 pt-2.5">
        {/* Capas y latencias */}
        <div>
          <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-white/50 flex items-center gap-1.5">
            <span className="h-4 w-4" />
            Capas y latencias
          </h3>
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {capas.map((capa) => {
              const resultado = revision[capa.nombre];
              const { icono, color } = resultado ? iconosPorEstado(resultado.pasa) : { icono: <span className="h-4 w-4 text-white/30">—</span>, color: "border-white/10 bg-white/5 text-white/40" };
              const latencia = resultado?.latenciaMs !== undefined ? `${resultado.latenciaMs} ms` : "—";
              const objetivo = `${capa.objetivoMs} ms`;
              return (
                <div key={capa.nombre} className={cn("rounded-lg border px-2 py-1.5 flex items-center gap-2", color)}>
                  <span aria-hidden>{icono}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[12px] font-medium truncate">{capa.nombre}</p>
                    <p className="text-[10.5px] text-white/50">Latencia: {latencia} · Objetivo: {objetivo}</p>
                  </div>
                  {resultado && !resultado.pasa && resultado.motivo && (
                    <span className="text-[10px] text-white/60 px-1.5 py-0.5 rounded bg-white/5">{resultado.motivo}</span>
                  )}
                </div>
              );
            })}
          </div>
          {arreglos.length > 0 && (
            <div className="mt-2 space-y-1">
              <p className="text-[10.5px] font-semibold text-amber-300">Arreglos necesarios:</p>
              {arreglos.map((a, i) => (
                <div key={i} className="rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-50">
                  <p className="font-medium">{a.accion}</p>
                  <p className="text-[10px] text-amber-400">Paquete: {a.idPaquete} {a.bloqueaControlDirecto && "· Bloquea el control directo"}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Permisos */}
        <div>
          <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-white/50 flex items-center gap-1.5">
            <span className="h-4 w-4" />
            Permisos
          </h3>
          <div className="space-y-1.5">
            {(["accesibilidad", "grabacion", "microfono"] as const).map((tipo) => {
              const valor = permisos.permisos[tipo];
              const { icono, color, texto } = PERMISO_ICONOS[valor];
              const etiqueta = tipo === "accesibilidad" ? "Accesibilidad" : tipo === "grabacion" ? "Grabación de pantalla" : "Micrófono";
              return (
                <div key={tipo} className={cn("rounded-lg border px-2 py-1.5 flex items-center gap-2", color)}>
                  <span aria-hidden>{icono}</span>
                  <span className="text-[12px] font-medium min-w-[100px]">{etiqueta}</span>
                  <span className="text-[11px] font-mono">{texto}</span>
                </div>
              );
            })}
            {permisos.puertaPropia && (
              <div className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2 py-1.5 flex items-center gap-2 text-emerald-300">
                <Check className="h-4 w-4" />
                <span className="text-[12px] font-medium">Puerta nativa propia</span>
                <span className="text-[11px] font-mono">Disponible</span>
              </div>
            )}
          </div>
        </div>

        {/* Herramientas de prueba */}
        <div>
          <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-wide text-white/50 flex items-center gap-1.5">
            <Terminal className="h-4 w-4" />
            Herramientas de prueba
          </h3>
          <div className="space-y-3">
            {/* Ver tabla de elementos */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <Table className="h-4 w-4 text-white/60" />
                <span className="text-[12px] font-medium">Ver tabla de elementos</span>
              </div>
              <p className="text-[10.5px] text-white/50">Lista los elementos interactivos de la página actual (#N) sin valores de campos seguros.</p>
              <button
                type="button"
                onClick={manejarVerTabla}
                disabled={cargandoTabla}
                className="w-full inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10 px-2.5 py-1.5 text-[11px] disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {cargandoTabla ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Ver tabla</>}
              </button>
              {tablaElementos && (
                <div className="max-h-48 overflow-y-auto space-y-1 rounded-lg border border-white/10 bg-white/[0.02] p-2">
                  {tablaElementos.slice(0, 20).map((el) => (
                    <div key={el.n} className="text-[10.5px] font-mono text-white/70 flex items-center gap-1.5">
                      <span className="text-white/40 w-6 text-right">#{el.n}</span>
                      <span className="text-sky-300">{el.role}</span>
                      <span className="text-white/80 truncate">{el.title ?? el.label ?? el.placeholder ?? el.id ?? "—"}</span>
                      <span className="text-white/30 text-[9px]">@({el.x}, {el.y})</span>
                      {el.value && <span className="text-rose-400 text-[9px]">(valor oculto)</span>}
                    </div>
                  ))}
                  {tablaElementos.length > 20 && (
                    <p className="text-[10px] text-white/50 text-center py-1">… y {tablaElementos.length - 20} más</p>
                  )}
                </div>
              )}
            </div>

            {/* Probar una orden en ensayo */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-white/60" />
                <span className="text-[12px] font-medium">Probar una orden en ensayo</span>
              </div>
              <p className="text-[10.5px] text-white/50">Ejecuta la orden en modo ensayo (no toca nada) y muestra el veredicto de la compuerta.</p>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={ordenPrueba}
                  onChange={(e) => setOrdenPrueba(e.target.value)}
                  placeholder="click 10 10"
                  disabled={probandoOrden}
                  className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-[12px] text-white placeholder:text-white/40 focus:border-cyan-300/50 focus:outline-none disabled:opacity-45"
                  aria-label="Orden a probar"
                />
                <button
                  type="button"
                  onClick={manejarProbarOrden}
                  disabled={probandoOrden || !ordenPrueba.trim()}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#007FFF]/80 text-white hover:bg-[#007FFF] disabled:opacity-45 disabled:cursor-not-allowed px-3"
                  aria-label="Probar en ensayo"
                >
                  {probandoOrden ? <Loader2 className="h-4 w-4 animate-spin" /> : <Terminal className="h-4 w-4" />}
                </button>
              </div>
              {veredictoPrueba && (
                <div className={cn("rounded-lg border px-2 py-1.5", VEREDICTO_COLORES[veredictoPrueba.veredicto])}>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{VEREDICTO_TEXTOS[veredictoPrueba.veredicto]}</span>
                    <code className="flex-1 text-[11px] font-mono break-all">{veredictoPrueba.linea}</code>
                  </div>
                  {veredictoPrueba.objetivo && (
                    <p className="mt-1 text-[10.5px] text-white/70">
                      Objetivo: ({veredictoPrueba.objetivo.x}, {veredictoPrueba.objetivo.y}) {veredictoPrueba.objetivo.width}×{veredictoPrueba.objetivo.height}
                    </p>
                  )}
                  {veredictoPrueba.motivo && (
                    <p className="mt-1 text-[10px] text-white/60">{veredictoPrueba.motivo}</p>
                  )}
                  <p className="mt-1 text-[10px] text-white/50">{veredictoPrueba.ejecutada ? "Ejecutada" : "Solo ensayo (no ejecutada)"}</p>
                </div>
              )}
            </div>

            {/* Leer lo que hay bajo un punto */}
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <MousePointer className="h-4 w-4 text-white/60" />
                <span className="text-[12px] font-medium">Leer lo que hay bajo un punto</span>
              </div>
              <p className="text-[10.5px] text-white/50">Inspecciona el DOM en las coordenadas dadas (viewport pixels).</p>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  value={puntoX}
                  onChange={(e) => setPuntoX(e.target.value)}
                  placeholder="X"
                  min="0"
                  max={typeof window !== "undefined" ? window.innerWidth : 9999}
                  disabled={leyendoPunto}
                  className="min-h-[44px] w-20 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-[12px] text-white placeholder:text-white/40 focus:border-cyan-300/50 focus:outline-none disabled:opacity-45"
                  aria-label="Coordenada X"
                />
                <input
                  type="number"
                  value={puntoY}
                  onChange={(e) => setPuntoY(e.target.value)}
                  placeholder="Y"
                  min="0"
                  max={typeof window !== "undefined" ? window.innerHeight : 9999}
                  disabled={leyendoPunto}
                  className="min-h-[44px] w-20 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-[12px] text-white placeholder:text-white/40 focus:border-cyan-300/50 focus:outline-none disabled:opacity-45"
                  aria-label="Coordenada Y"
                />
                <button
                  type="button"
                  onClick={manejarLeerPunto}
                  disabled={leyendoPunto || !puntoX || !puntoY}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg bg-[#007FFF]/80 text-white hover:bg-[#007FFF] disabled:opacity-45 disabled:cursor-not-allowed px-3"
                  aria-label="Leer bajo punto"
                >
                  {leyendoPunto ? <Loader2 className="h-4 w-4 animate-spin" /> : <MousePointer className="h-4 w-4" />}
                </button>
              </div>
              {infoPunto && (
                <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2 space-y-1">
                  <div className="flex items-center gap-2 text-[11px] font-mono">
                    <span className="text-sky-300">{infoPunto.role}</span>
                    <span className="text-white/70">{infoPunto.texto}</span>
                    {infoPunto.esSecreto && <span className="text-rose-400">(secreto)</span>}
                  </div>
                  <p className="text-[10px] text-white/50">Rect: ({Math.round(infoPunto.x)}, {Math.round(infoPunto.y)}) {Math.round(infoPunto.width)}×{Math.round(infoPunto.height)}</p>
                  {(infoPunto.title || infoPunto.label || infoPunto.placeholder || infoPunto.help) && (
                    <p className="text-[10px] text-white/60">
                      {infoPunto.title && `title: ${infoPunto.title}`}
                      {infoPunto.label && ` · label: ${infoPunto.label}`}
                      {infoPunto.placeholder && ` · placeholder: ${infoPunto.placeholder}`}
                      {infoPunto.help && ` · help: ${infoPunto.help}`}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
