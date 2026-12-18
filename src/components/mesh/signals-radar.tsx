"use client";

/**
 * SignalsRadar — radar 2D de señales reales, plegable, con filtros y zoom (SEN1217R).
 * ============================================================================
 * Es la VISTA PLANA del Mapa 3D de señales reales (`./mapa-senales/`), con el mismo modelo,
 * la misma colocación y las mismas fichas. Mejoras:
 * - Anillos de distancia rotulados
 * - Leyenda de medios y colores
 * - Una entrada por aparato con antenas desplegables
 * - Información al pasar/tocar (neurona, cuenta, perfil activo, medio, intensidad)
 * - Filtros por medio, frecuencia y capa
 * - Acercar/alejar (zoom)
 * - Radar entero plegable/desplegable con estado persistido
 */

import { useMemo, useState, useEffect, useCallback } from "react";
import { useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { ChevronUp, ChevronDown, Filter, ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
import type { SignalSource } from "@/ai/astraura/mesh";
import { cuentaDe } from "@/lib/senales/cuentas";
import { fichaDeSenal } from "@/lib/senales/fichas";
import { lineaResumen } from "@/lib/senales/mapa-3d";
import { fichaDeYo } from "@/lib/senales/medios";
import { construirModeloMapa, type FiltrosMapa } from "@/lib/senales/modelo";
import type { ClaseEnlace } from "@/lib/senales/tipos-vivo";
import { LeyendaMapa } from "./mapa-senales/leyenda-mapa";
import { FichaPanel } from "./mapa-senales/secciones-ficha";
import { useAntenasPropias } from "./mapa-senales/use-antenas-propias";
import { useMapaVivo } from "./mapa-senales/use-mapa-vivo";
import { VistaPlana } from "./mapa-senales/vista-plana";
import { SignalDetailCard } from "./signal-detail";

const SIN_FILTROS: FiltrosMapa = {
  ocultas: [],
  cuenta: "todas",
  ocultarDesconectados: false,
  medios: [] as readonly ("lora" | "wifi" | "bluetooth" | "celular" | "malla" | "internet" | "serial" | "relay" | "account")[],
  frecuencia: { minKhz: null as number | null, maxKhz: null as number | null },
  capas: [] as readonly ("propia" | "publica" | "comunidad" | "privada" | "externa")[],
} as const;

const ESTADO_COLAPSADO_KEY = "signals-radar-colapsado";
const ZOOM_KEY = "signals-radar-zoom";
const ZOOM_VALUES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
const ZOOM_DEFAULT = 1;

const MEDIOS_OPCIONES: readonly { id: FiltrosMapa["medios"][number]; label: string }[] = [
  { id: "lora", label: "LoRa" },
  { id: "wifi", label: "Wi-Fi" },
  { id: "bluetooth", label: "Bluetooth" },
  { id: "celular", label: "Celular" },
  { id: "malla", label: "Malla" },
  { id: "internet", label: "Internet" },
  { id: "serial", label: "USB/Serie" },
  { id: "relay", label: "Relé" },
  { id: "account", label: "Cuenta" },
];

const CAPAS_OPCIONES: readonly { id: FiltrosMapa["capas"][number]; label: string }[] = [
  { id: "propia", label: "Propia" },
  { id: "publica", label: "Pública" },
  { id: "comunidad", label: "Comunidad" },
  { id: "privada", label: "Privada" },
  { id: "externa", label: "Externa" },
];

export interface SignalsRadarProps {
  /** Alto del SVG en px. */
  height?: number;
  compact?: boolean;
  showLegend?: boolean;
  className?: string;
  /** Señales-antena de ESTA neurona (opcional). Si no se pasan, se autodetectan. */
  signals?: SignalSource[];
  /** Mostrar la FICHA completa al pulsar una marca. Por defecto activa fuera del modo compacto. */
  showDetail?: boolean;
  /** Abrir la Red Mesh desde la ficha (pestaña o navegación del contenedor). */
  onOpenMesh?: () => void;
  /** Consultar el registro de neuronas de la cuenta (única fuente que sale a la red). Apagado en compacto. */
  accountRegistry?: boolean;
  /** Si el radar empieza colapsado (persistido en localStorage). */
  defaultCollapsed?: boolean;
}

export function SignalsRadar({
  height = 180,
  compact = false,
  showLegend = true,
  className,
  signals,
  showDetail,
  onOpenMesh,
  accountRegistry,
  defaultCollapsed = false,
}: SignalsRadarProps) {
  const reducido = useReducedMotion() ?? false;
  const [sel, setSel] = useState<string | null>(null);
  const [apuntada, setApuntada] = useState<string | null>(null);
  const [colapsado, setColapsado] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const guardado = localStorage.getItem(ESTADO_COLAPSADO_KEY);
      if (guardado !== null) return JSON.parse(guardado);
    }
    return defaultCollapsed;
  });
  const [zoomIdx, setZoomIdx] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const guardado = localStorage.getItem(ZOOM_KEY);
      if (guardado !== null) {
        const idx = ZOOM_VALUES.indexOf(JSON.parse(guardado) as typeof ZOOM_VALUES[number]);
        if (idx >= 0) return idx;
      }
    }
    return ZOOM_VALUES.indexOf(ZOOM_DEFAULT);
  });
  const [filtros, setFiltros] = useState<FiltrosMapa>(SIN_FILTROS);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const withDetail = showDetail ?? !compact;

  const { senales, vivo, yo, ahora } = useMapaVivo({ accountRegistry: accountRegistry ?? !compact });
  const fuentesAntenas = useAntenasPropias(signals);

  const modelo = useMemo(
    () => construirModeloMapa({ senales, vivo, filtros, altura: "plano", ahora, fuentesAntenas }),
    [senales, vivo, ahora, fuentesAntenas, filtros],
  );

  const senal = modelo.visibles.find((s) => s.id === sel) ?? null;
  const medio = modelo.medios.find((m) => m.id === sel)?.medio ?? null;
  const enYo = sel === "yo";
  const seleccionValida = !!senal || !!medio || enYo;
  const clases = useMemo(
    () => Array.from(new Set(modelo.marcadores.map((m) => m.enlaceMapa?.clase).filter((c): c is ClaseEnlace => !!c))),
    [modelo.marcadores],
  );
  const conectada = yo.radio.estado === "ready" || yo.radio.estado === "degraded";
  const cerrar = () => setSel(null);
  const oidas = senales.filter((s) => s.id.startsWith("remoto:")).length;

  const zoom = ZOOM_VALUES[zoomIdx];

  useEffect(() => {
    localStorage.setItem(ESTADO_COLAPSADO_KEY, JSON.stringify(colapsado));
  }, [colapsado]);

  useEffect(() => {
    localStorage.setItem(ZOOM_KEY, JSON.stringify(ZOOM_VALUES[zoomIdx]));
  }, [zoomIdx]);

  const alternarColapsado = useCallback(() => {
    setColapsado((c) => !c);
  }, []);

  const zoomIn = useCallback(() => {
    setZoomIdx((i) => Math.min(i + 1, ZOOM_VALUES.length - 1));
  }, []);

  const zoomOut = useCallback(() => {
    setZoomIdx((i) => Math.max(i - 1, 0));
  }, []);

  const resetZoom = useCallback(() => {
    setZoomIdx(ZOOM_VALUES.indexOf(ZOOM_DEFAULT));
  }, []);

  const actualizarFiltro = useCallback((campo: keyof FiltrosMapa, valor: FiltrosMapa[keyof FiltrosMapa]) => {
    setFiltros((f) => ({ ...f, [campo]: valor }));
  }, []);

  const limpiarFiltros = useCallback(() => {
    setFiltros(SIN_FILTROS);
  }, []);

  const hayFiltrosActivos = filtros.medios.length > 0 || filtros.frecuencia.minKhz !== null || filtros.frecuencia.maxKhz !== null || filtros.capas.length > 0;

  const alturaEfectiva = colapsado ? 0 : height * zoom;

  return (
    <div className={cn("relative", className)}>
      {/* Cabecera con controles */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <button
          type="button"
          onClick={alternarColapsado}
          className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/[0.03] border border-white/10 hover:bg-white/[0.05] text-white/90 text-[12px] font-medium cursor-pointer min-h-11"
          aria-expanded={!colapsado}
          aria-controls="radar-content"
        >
          {colapsado ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          <span>Radar de señales</span>
          {hayFiltrosActivos && (
            <span className="px-1.5 py-0.5 text-[9px] font-medium bg-amber-500/20 text-amber-300 rounded">
              {filtros.medios.length + (filtros.frecuencia.minKhz !== null ? 1 : 0) + (filtros.frecuencia.maxKhz !== null ? 1 : 0) + filtros.capas.length} filtro(s)
            </span>
          )}
        </button>

        <div className="flex items-center gap-1">
          {!colapsado && !compact && (
            <button
              type="button"
              onClick={() => setFiltrosAbiertos((a) => !a)}
              className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 hover:bg-white/[0.05] text-white/70 cursor-pointer min-h-11 min-w-11"
              aria-expanded={filtrosAbiertos}
              aria-label={filtrosAbiertos ? "Ocultar filtros" : "Mostrar filtros"}
            >
              <Filter className="h-4 w-4" />
            </button>
          )}
          {!colapsado && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={zoomOut}
                disabled={zoomIdx === 0}
                className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 hover:bg-white/[0.05] text-white/70 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer min-h-11 min-w-11"
                aria-label="Alejar"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <span className="px-2 text-[11px] text-white/60 font-mono tabular-nums">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={zoomIn}
                disabled={zoomIdx === ZOOM_VALUES.length - 1}
                className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 hover:bg-white/[0.05] text-white/70 disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer min-h-11 min-w-11"
                aria-label="Acercar"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 hover:bg-white/[0.05] text-white/70 cursor-pointer min-h-11 min-w-11"
                aria-label="Restablecer zoom"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Panel de filtros */}
      {!colapsado && filtrosAbiertos && !compact && (
        <div className="mb-2 rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3" role="region" aria-label="Filtros de radar">
          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-white/70">Medio</label>
            <div className="flex flex-wrap gap-1.5">
              {MEDIOS_OPCIONES.map((m) => (
                <label key={m.id} className="inline-flex items-center gap-1.5 cursor-pointer min-h-11">
                  <input
                    type="checkbox"
                    checked={filtros.medios.includes(m.id)}
                    onChange={(e) => actualizarFiltro("medios", e.target.checked ? [...filtros.medios, m.id] : filtros.medios.filter((x) => x !== m.id))}
                    className="h-4 w-4 shrink-0 cursor-pointer rounded border-white/20 bg-white/[0.02] text-primary focus:ring-primary"
                  />
                  <span className="text-[11px] text-white/80">{m.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-white/70">Frecuencia (kHz)</label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                placeholder="Mín"
                value={filtros.frecuencia.minKhz ?? ""}
                onChange={(e) => actualizarFiltro("frecuencia", { ...filtros.frecuencia, minKhz: e.target.value ? parseInt(e.target.value, 10) : null })}
                className="w-20 h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[11px] text-white/90 placeholder-white/30 focus:border-primary focus:ring-primary"
                aria-label="Frecuencia mínima en kHz"
              />
              <span className="text-white/40">–</span>
              <input
                type="number"
                placeholder="Máx"
                value={filtros.frecuencia.maxKhz ?? ""}
                onChange={(e) => actualizarFiltro("frecuencia", { ...filtros.frecuencia, maxKhz: e.target.value ? parseInt(e.target.value, 10) : null })}
                className="w-20 h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[11px] text-white/90 placeholder-white/30 focus:border-primary focus:ring-primary"
                aria-label="Frecuencia máxima en kHz"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-medium text-white/70">Capa de red</label>
            <div className="flex flex-wrap gap-1.5">
              {CAPAS_OPCIONES.map((c) => (
                <label key={c.id} className="inline-flex items-center gap-1.5 cursor-pointer min-h-11">
                  <input
                    type="checkbox"
                    checked={filtros.capas.includes(c.id)}
                    onChange={(e) => actualizarFiltro("capas", e.target.checked ? [...filtros.capas, c.id] : filtros.capas.filter((x) => x !== c.id))}
                    className="h-4 w-4 shrink-0 cursor-pointer rounded border-white/20 bg-white/[0.02] text-primary focus:ring-primary"
                  />
                  <span className="text-[11px] text-white/80">{c.label}</span>
                </label>
              ))}
            </div>
          </div>

          {hayFiltrosActivos && (
            <button
              type="button"
              onClick={limpiarFiltros}
              className="w-full py-1.5 rounded-lg border border-white/10 bg-white/[0.03] text-white/70 hover:bg-white/[0.05] text-[11px] cursor-pointer min-h-11"
            >
              Limpiar filtros
            </button>
          )}
        </div>
      )}

      {/* Contenido del radar */}
      <div id="radar-content" className={cn("transition-all duration-200 overflow-hidden", colapsado ? "h-0 opacity-0" : "h-auto opacity-100")}>
        {senales.length === 0 && !colapsado && (
          <div className="pointer-events-none absolute inset-x-0 bottom-1 flex items-center justify-center" style={{ height: alturaEfectiva }}>
            <span className="px-4 text-center text-[9px] text-muted-foreground/55">
              {conectada
                ? "Malla lista · ninguna señal externa detectada todavía"
                : "Sin radio LoRa · se muestran las antenas de esta neurona; conecta la malla o escanea BLE para detectar señales"}
            </span>
          </div>
        )}

        {!colapsado && (
          <VistaPlana
            modelo={modelo}
            seleccionId={seleccionValida ? sel : null}
            apuntadaId={apuntada}
            onSeleccionar={setSel}
            onApuntar={setApuntada}
            reducido={reducido}
            alto={alturaEfectiva}
            mini={compact}
            etiquetaCentro={conectada ? (yo.radio.gps ? "con GPS del radio" : "el radio no comparte GPS") : "sin radio"}
            descripcion={`Radar de señales: ${modelo.resumenVisible.total} señal(es) visible(s) de ${modelo.resumen.total} total(es)`}
          />
        )}

        {/* Ficha de lo elegido: la completa, con la fuente de cada valor */}
        {!colapsado && seleccionValida && withDetail && (
          <div className="mt-2">
            {senal ? (
              <SignalDetailCard
                signal={senal}
                ficha={fichaDeSenal(senal, { ahora, cuenta: cuentaDe(senal), vivo })}
                onClose={cerrar}
                onOpenMesh={onOpenMesh}
              />
            ) : medio ? (
              <FichaPanel ficha={medio.ficha} color="#c084fc" onCerrar={cerrar} />
            ) : (
              <FichaPanel ficha={fichaDeYo(yo, oidas)} color="#38bdf8" onCerrar={cerrar} />
            )}
          </div>
        )}

        {/* En compacto, una línea honesta con lo esencial (la ficha no cabe) */}
        {!colapsado && seleccionValida && !withDetail && (
          <div className="mt-1 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-2.5 py-1.5 text-[10px]">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-black">{senal?.label ?? medio?.etiqueta ?? "Tú"}</span>
              <span className="tabular-nums text-muted-foreground/70">
                {senal ? lineaResumen(senal) : medio ? (medio.visible ? "a la vista" : "en segundo plano") : "esta neurona"}
              </span>
            </div>
          </div>
        )}

        {!colapsado && showLegend && !compact && (
          <div className="mt-1.5">
            <LeyendaMapa
              altura="plano"
              gpsAhora={modelo.resumenVisible.gps}
              clases={clases}
              hayAparatos={modelo.vivoVisible.aparatos > 0}
              hayMedios={modelo.medios.length > 0}
              compacto
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default SignalsRadar;