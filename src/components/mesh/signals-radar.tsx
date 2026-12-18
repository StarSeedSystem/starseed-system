"use client";

/**
 * SignalsRadar — radar 2D de señales reales (SEN1217R).
 * ============================================================================
 * Vista plana del Mapa 3D de señales reales con mejoras:
 * - radar plegable/desplegable (recuerda estado en localStorage)
 * - filtros por medio, frecuencia y capa
 * - una entrada por aparato con antenas desplegables
 * - información al pasar/tocar (neurona, cuenta, perfil, medio, intensidad)
 * - zoom (acercar/alejar)
 * - anillos de distancia rotulados, leyenda de medios y colores
 */

import { useEffect, useMemo, useState, useCallback } from "react";
import { useReducedMotion } from "framer-motion";
import { ChevronDown, ChevronUp, Filter, Search, Minus, Plus, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SignalSource } from "@/ai/astraura/mesh";
import { cuentaDe } from "@/lib/senales/cuentas";
import { fichaDeSenal } from "@/lib/senales/fichas";
import { lineaResumen } from "@/lib/senales/mapa-3d";
import { fichaDeYo } from "@/lib/senales/medios";
import { construirModeloMapa, type FiltrosMapa } from "@/lib/senales/modelo";
import type { ClaseEnlace, AntennaKind, MedioMapa } from "@/lib/senales/tipos-vivo";
import { LeyendaMapa } from "./mapa-senales/leyenda-mapa";
import { FichaPanel } from "./mapa-senales/secciones-ficha";
import { useAntenasPropias } from "./mapa-senales/use-antenas-propias";
import { useMapaVivo } from "./mapa-senales/use-mapa-vivo";
import { VistaPlana } from "./mapa-senales/vista-plana";
import { SignalDetailCard } from "./signal-detail";
import { FAMILIAS } from "@/lib/senales/mapa-3d";

const STORAGE_KEY = "starseed.radar.collapsed";
const ZOOM_STEPS = [0.5, 0.75, 1, 1.5, 2];
const ZOOM_DEFAULT = 1;

const FILTROS_INICIALES: FiltrosMapa = { ocultas: [], cuenta: "todas", ocultarDesconectados: false };

type FiltroFrecuencia = { desdeKhz?: number; hastaKhz?: number };
type FiltroCapa = "propia" | "publica" | "comunidad" | "privada" | "externa";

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
}

export function SignalsRadar({
  height = 180, compact = false, showLegend = true, className, signals,
  showDetail, onOpenMesh, accountRegistry,
}: SignalsRadarProps) {
  const reducido = useReducedMotion() ?? false;
  const [sel, setSel] = useState<string | null>(null);
  const [apuntada, setApuntada] = useState<string | null>(null);
  const withDetail = showDetail ?? !compact;

  // Estado del radar plegable
  const [plegado, setPlegado] = useState(() => {
    if (typeof window !== "undefined") {
      const guardado = localStorage.getItem(STORAGE_KEY);
      return guardado === "true";
    }
    return false;
  });
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(plegado));
  }, [plegado]);

  // Zoom
  const [zoomIdx, setZoomIdx] = useState(() => ZOOM_STEPS.indexOf(ZOOM_DEFAULT));
  const zoom = ZOOM_STEPS[zoomIdx];

  // Filtros
  const [filtros, setFiltros] = useState<FiltrosMapa>(FILTROS_INICIALES);
  const [filtroFrecuencia, setFiltroFrecuencia] = useState<FiltroFrecuencia>({});
  const [filtroCapas, setFiltroCapas] = useState<FiltroCapa[]>([]);
  const [mostrarFiltros, setMostrarFiltros] = useState(false);

  // Dispositivos expandidos (para "una entrada por aparato con antenas desplegables")
  const [dispositivosExpandidos, setDispositivosExpandidos] = useState<Set<string>>(new Set());

  // Tooltip/hover info
  const [hoverInfo, setHoverInfo] = useState<{ id: string; datos: Record<string, string> } | null>(null);

  const { senales, vivo, yo, ahora } = useMapaVivo({ accountRegistry: accountRegistry ?? !compact });
  const fuentesAntenas = useAntenasPropias(signals);

  // Aplicar filtros al modelo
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

  // Agrupar marcadores por aparato (neuron: o local:)
  const aparatosConMedios = useMemo(() => {
    const mapa = new Map<string, { aparato: typeof modelo.marcadores[0]; medios: MedioMapa[] }>();
    for (const m of modelo.marcadores) {
      if (m.esAparato) {
        mapa.set(m.id, { aparato: m, medios: [] });
      }
    }
    for (const med of modelo.medios) {
      const entrada = mapa.get(med.medio.padreId);
      if (entrada) entrada.medios.push(med.medio);
    }
    return Array.from(mapa.values());
  }, [modelo.marcadores, modelo.medios]);

  const alternarDispositivo = useCallback((id: string) => {
    setDispositivosExpandidos((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const alternarFiltroFamilia = useCallback((familia: AntennaKind) => {
    setFiltros((prev) => ({
      ...prev,
      ocultas: prev.ocultas.includes(familia)
        ? prev.ocultas.filter((f) => f !== familia)
        : [...prev.ocultas, familia],
    }));
  }, []);

  const alternarFiltroCuenta = useCallback((cuenta: FiltrosMapa["cuenta"]) => {
    setFiltros((prev) => ({ ...prev, cuenta }));
  }, []);

  const alternarOcultarDesconectados = useCallback(() => {
    setFiltros((prev) => ({ ...prev, ocultarDesconectados: !prev.ocultarDesconectados }));
  }, []);

  const limpiarFiltros = useCallback(() => {
    setFiltros(FILTROS_INICIALES);
    setFiltroFrecuencia({});
    setFiltroCapas([]);
  }, []);

  const hayFiltrosActivos = useMemo(() => {
    return (
      filtros.ocultas.length > 0 ||
      filtros.cuenta !== "todas" ||
      filtros.ocultarDesconectados ||
      filtroFrecuencia.desdeKhz != null ||
      filtroFrecuencia.hastaKhz != null ||
      filtroCapas.length > 0
    );
  }, [filtros, filtroFrecuencia, filtroCapas]);

  if (plegado) {
    return (
      <div className={cn("relative", className)}>
        <button
          type="button"
          onClick={() => setPlegado(false)}
          aria-label="Desplegar radar de señales"
          className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-sm font-medium text-sky-200 transition-colors hover:bg-sky-500/20"
        >
          <ChevronDown className="h-4 w-4" />
          <span>Radar de señales ({modelo.resumen.total})</span>
          <ChevronUp className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const altoConZoom = Math.round(height * zoom);

  return (
    <div className={cn("relative", className)}>
      {/* Barra de herramientas: plegar, zoom, filtros */}
      <div className="mb-2 flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setPlegado(true)}
          aria-label="Plegar radar de señales"
          className="cursor-pointer rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-medium text-white/60 transition-colors hover:border-white/25 hover:text-white/90"
        >
          <ChevronUp className="h-3.5 w-3.5" /> Plegar
        </button>

        <div className="flex items-center gap-1.5">
          {/* Zoom */}
          <div className="flex items-center gap-1 border border-white/10 bg-white/[0.03] rounded-lg px-1.5 py-0.5" role="group" aria-label="Zoom">
            <button
              type="button"
              onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
              disabled={zoomIdx === 0}
              aria-label="Alejar"
              className="cursor-pointer p-0.5 text-white/60 disabled:opacity-30 disabled:cursor-not-allowed hover:text-white"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="px-1.5 text-[10px] font-mono tabular-nums text-white/80">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              onClick={() => setZoomIdx((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
              disabled={zoomIdx === ZOOM_STEPS.length - 1}
              aria-label="Acercar"
              className="cursor-pointer p-0.5 text-white/60 disabled:opacity-30 disabled:cursor-not-allowed hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Filtros */}
          <button
            type="button"
            onClick={() => setMostrarFiltros((v) => !v)}
            aria-label={mostrarFiltros ? "Ocultar filtros" : "Mostrar filtros"}
            aria-expanded={mostrarFiltros}
            className={cn(
              "cursor-pointer inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition-colors",
              mostrarFiltros
                ? "border-sky-500/35 bg-sky-500/10 text-sky-100"
                : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white/90"
            )}
          >
            <Filter className="h-3.5 w-3.5" />
            Filtros{hayFiltrosActivos && <span className="rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[8px] font-black text-sky-200">activos</span>}
          </button>
        </div>
      </div>

      {/* Panel de filtros desplegable */}
      {mostrarFiltros && (
        <div className="mb-2 rounded-xl border border-white/8 bg-white/[0.02] p-2.5 text-[10px]" role="region" aria-label="Filtros del radar">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="font-semibold text-white/80">Filtrar señales</span>
            {hayFiltrosActivos && (
              <button
                type="button"
                onClick={limpiarFiltros}
                className="cursor-pointer rounded border border-white/10 bg-white/[0.03] px-2 py-0.5 text-white/60 hover:border-white/25 hover:text-white/90"
              >
                Limpiar
              </button>
            )}
          </div>

          <div className="space-y-2">
            {/* Por familia de antena (medio) */}
            <fieldset>
              <legend className="font-medium text-white/70 mb-1">Medio / Familia</legend>
              <div className="flex flex-wrap gap-1.5">
                {FAMILIAS.map((f) => (
                  <label key={f} className="cursor-pointer inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] transition-colors"
                    style={{
                      borderColor: filtros.ocultas.includes(f) ? "#38bdf8" : "rgba(255,255,255,0.1)",
                      backgroundColor: filtros.ocultas.includes(f) ? "rgba(56,189,248,0.15)" : "rgba(255,255,255,0.03)",
                      color: filtros.ocultas.includes(f) ? "#38bdf8" : "rgba(255,255,255,0.7)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={!filtros.ocultas.includes(f)}
                      onChange={() => alternarFiltroFamilia(f)}
                      className="sr-only"
                      aria-label={f}
                    />
                    <span>{f.toUpperCase()}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {/* Por cuenta */}
            <fieldset>
              <legend className="font-medium text-white/70 mb-1">Cuenta</legend>
              <div className="flex flex-wrap gap-1.5">
                {(["todas", "propia", "otra", "ninguna"] as const).map((c) => (
                  <label key={c} className="cursor-pointer inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] transition-colors"
                    style={{
                      borderColor: filtros.cuenta === c ? "#38bdf8" : "rgba(255,255,255,0.1)",
                      backgroundColor: filtros.cuenta === c ? "rgba(56,189,248,0.15)" : "rgba(255,255,255,0.03)",
                      color: filtros.cuenta === c ? "#38bdf8" : "rgba(255,255,255,0.7)",
                    }}
                  >
                    <input
                      type="radio"
                      name="filtro-cuenta"
                      checked={filtros.cuenta === c}
                      onChange={() => alternarFiltroCuenta(c)}
                      className="sr-only"
                      aria-label={c}
                    />
                    <span>{c === "todas" ? "Todas" : c === "propia" ? "Mi cuenta" : c === "otra" ? "Otras cuentas" : "Sin cuenta"}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            {/* Ocultar desconectados */}
            <label className="cursor-pointer inline-flex items-center gap-1.5 rounded border px-2 py-1 text-[10px] transition-colors"
              style={{
                borderColor: filtros.ocultarDesconectados ? "#38bdf8" : "rgba(255,255,255,0.1)",
                backgroundColor: filtros.ocultarDesconectados ? "rgba(56,189,248,0.15)" : "rgba(255,255,255,0.03)",
                color: filtros.ocultarDesconectados ? "#38bdf8" : "rgba(255,255,255,0.7)",
              }}
            >
              <input
                type="checkbox"
                checked={filtros.ocultarDesconectados}
                onChange={alternarOcultarDesconectados}
                className="sr-only"
                aria-label="Ocultar desconectados"
              />
              <span>Ocultar aparatos desconectados</span>
            </label>

            {/* Frecuencia */}
            <fieldset>
              <legend className="font-medium text-white/70 mb-1">Frecuencia (kHz)</legend>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  placeholder="Desde"
                  value={filtroFrecuencia.desdeKhz ?? ""}
                  onChange={(e) => setFiltroFrecuencia({ ...filtroFrecuencia, desdeKhz: e.target.value ? Number(e.target.value) : undefined })}
                  className="flex-1 rounded border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] text-white placeholder-white/30 focus:border-sky-500/50 focus:outline-none"
                  aria-label="Frecuencia desde (kHz)"
                />
                <span className="text-white/40">–</span>
                <input
                  type="number"
                  placeholder="Hasta"
                  value={filtroFrecuencia.hastaKhz ?? ""}
                  onChange={(e) => setFiltroFrecuencia({ ...filtroFrecuencia, hastaKhz: e.target.value ? Number(e.target.value) : undefined })}
                  className="flex-1 rounded border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] text-white placeholder-white/30 focus:border-sky-500/50 focus:outline-none"
                  aria-label="Frecuencia hasta (kHz)"
                />
              </div>
            </fieldset>

            {/* Capas */}
            <fieldset>
              <legend className="font-medium text-white/70 mb-1">Capa</legend>
              <div className="flex flex-wrap gap-1.5">
                {(["propia", "publica", "comunidad", "privada", "externa"] as const).map((c) => (
                  <label key={c} className="cursor-pointer inline-flex items-center gap-1 rounded border px-2 py-1 text-[10px] transition-colors"
                    style={{
                      borderColor: filtroCapas.includes(c) ? "#38bdf8" : "rgba(255,255,255,0.1)",
                      backgroundColor: filtroCapas.includes(c) ? "rgba(56,189,248,0.15)" : "rgba(255,255,255,0.03)",
                      color: filtroCapas.includes(c) ? "#38bdf8" : "rgba(255,255,255,0.7)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={filtroCapas.includes(c)}
                      onChange={() => setFiltroCapas((prev) =>
                        prev.includes(c) ? prev.filter((x) => x !== c) : [...prev, c]
                      )}
                      className="sr-only"
                      aria-label={c}
                    />
                    <span>{c === "publica" ? "Pública" : c.charAt(0).toUpperCase() + c.slice(1)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </div>
      )}

      {/* Tooltip hover info */}
      {hoverInfo && (
        <div
          className="fixed z-50 rounded-xl border border-white/12 bg-black/80 px-3 py-2 text-[10px] text-white/90 shadow-xl pointer-events-none"
          style={{
            left: hoverInfo.datos.x ? `${hoverInfo.datos.x}px` : 0,
            top: hoverInfo.datos.y ? `${hoverInfo.datos.y}px` : 0,
            transform: "translate(-50%, -100%)",
          }}
          role="tooltip"
        >
          <div className="font-semibold text-white mb-1">{hoverInfo.datos.nombre ?? hoverInfo.id}</div>
          <div className="space-y-0.5">
            {hoverInfo.datos.neurona && <div><span className="text-white/50">Neurona:</span> <span className="ml-1">{hoverInfo.datos.neurona}</span></div>}
            {hoverInfo.datos.cuenta && <div><span className="text-white/50">Cuenta:</span> <span className="ml-1">{hoverInfo.datos.cuenta}</span></div>}
            {hoverInfo.datos.perfil && <div><span className="text-white/50">Perfil:</span> <span className="ml-1">{hoverInfo.datos.perfil}</span></div>}
            {hoverInfo.datos.medio && <div><span className="text-white/50">Medio:</span> <span className="ml-1">{hoverInfo.datos.medio}</span></div>}
            {hoverInfo.datos.intensidad && <div><span className="text-white/50">Intensidad:</span> <span className="ml-1">{hoverInfo.datos.intensidad}</span></div>}
          </div>
        </div>
      )}

      <VistaPlana
        modelo={modelo}
        seleccionId={seleccionValida ? sel : null}
        apuntadaId={apuntada}
        onSeleccionar={setSel}
        onApuntar={setApuntada}
        reducido={reducido}
        alto={altoConZoom}
        mini={compact}
        etiquetaCentro={conectada ? (yo.radio.gps ? "con GPS del radio" : "el radio no comparte GPS") : "sin radio"}
        descripcion={`Radar de señales: ${modelo.resumen.total} señal(es) detectada(s)`}
        zoom={zoom}
        onHoverInfo={setHoverInfo}
        dispositivosExpandidos={dispositivosExpandidos}
        onAlternarDispositivo={alternarDispositivo}
        aparatosConMedios={aparatosConMedios}
      />

      {/* Estado honesto abajo (sin tapar las antenas locales, que siempre existen) */}
      {senales.length === 0 && (
        <div className="pointer-events-none absolute inset-x-0 bottom-1 flex items-center justify-center">
          <span className="px-4 text-center text-[9px] text-muted-foreground/55">
            {conectada
              ? "Malla lista · ninguna señal externa detectada todavía"
              : "Sin radio LoRa · se muestran las antenas de esta neurona; conecta la malla o escanea BLE para detectar señales"}
          </span>
        </div>
      )}

      {/* Ficha de lo elegido: la completa, con la fuente de cada valor */}
      {seleccionValida && withDetail && (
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
      {seleccionValida && !withDetail && (
        <div className="mt-1 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-2.5 py-1.5 text-[10px]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-black">{senal?.label ?? medio?.etiqueta ?? "Tú"}</span>
            <span className="tabular-nums text-muted-foreground/70">
              {senal ? lineaResumen(senal) : medio ? (medio.visible ? "a la vista" : "en segundo plano") : "esta neurona"}
            </span>
          </div>
        </div>
      )}

      {showLegend && !compact && (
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
  );
}

export default SignalsRadar;
