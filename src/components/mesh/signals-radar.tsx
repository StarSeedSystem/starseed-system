"use client";

/**
 * SignalsRadar — mini radar de señales reales 2D mejorado (Adenda 150 · 2026-12-19).
 * ============================================================================
 * Ya NO es un instrumento aparte: es la vista plana del Mapa 3D de señales reales
 * (`./mapa-senales/`), con el mismo modelo, la misma colocación y las mismas fichas, para los
 * sitios donde no cabe el mapa completo (widgets del escritorio, paneles estrechos). Conserva su
 * API de siempre.
 *
 * Características 2D: anillos de distancia rotulados, leyenda de medios y colores,
 * entrada por aparato con antenas desplegables, información al pasar/tocar (neurona,
 * cuenta, perfil activo, medio, intensidad), filtros por medio, frecuencia y capa,
 * radar entero plegable/desplegable con memoria de estado.
 */

import { useMemo, useState, useEffect } from "react";
import { useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";
import { SignalSource } from "@/ai/astraura/mesh/signals";
import { cuentaDe } from "@/lib/senales/cuentas";
import { fichaDeSenal } from "@/lib/senales/fichas";
import { lineaResumen } from "@/lib/senales/mapa-3d";
import { fichaDeYo } from "@/lib/senales/medios";
import { construirModeloMapa } from "@/lib/senales/modelo";
import type { ClaseEnlace } from "@/lib/senales/tipos-vivo";
import { LeyendaMapa } from "./mapa-senales/leyenda-mapa";
import { FichaPanel } from "./mapa-senales/secciones-ficha";
import { useAntenasPropias } from "./mapa-senales/use-antenas-propias";
import { useMapaVivo } from "./mapa-senales/use-mapa-vivo";
import { VistaPlana } from "./mapa-senales/vista-plana";
import { SignalDetailCard } from "./signal-detail";

const SIN_FILTROS = { ocultas: [], cuenta: "todas", ocultarDesconectados: false } as const;

export interface SignalsRadarProps {
  height?: number;
  compact?: boolean;
  showLegend?: boolean;
  className?: string;
  signals?: SignalSource[];
  showDetail?: boolean;
  onOpenMesh?: () => void;
  accountRegistry?: boolean;
}

export function SignalsRadar({
  height = 400, compact = false, showLegend = true, className, signals,
  showDetail, onOpenMesh, accountRegistry,
}: SignalsRadarProps) {
  const reducido = useReducedMotion() ?? false;
  const [sel, setSel] = useState<string | null>(null);
  const [apuntada, setApuntada] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(true);
  const [zoom, setZoom] = useState(1);
  const withDetail = showDetail ?? !compact;

  // Cargar estado plegable desde localStorage al montar
  useEffect(() => {
    const stored = localStorage.getItem("radar-expandido");
    if (stored !== null) setIsExpanded(JSON.parse(stored));
  }, []);

  const { senales, vivo, yo, ahora } = useMapaVivo({ accountRegistry: accountRegistry ?? !compact });
  const fuentesAntenas = useAntenasPropias(signals);
  const modelo = useMemo(
    () => construirModeloMapa({ senales, vivo, filtros: SIN_FILTROS, altura: "plano", ahora, fuentesAntenas }),
    [senales, vivo, ahora, fuentesAntenas],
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

  return (
    <div className={cn("relative", className)}>
      {/* controles de zoom y plegable */}
      <div className="absolute -top-2 left-1/2 -translate-x-1/2 flex gap-2 items-start">
        <button
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
          className="text-xs p-1 rounded hover:bg-border"
          aria-label="Alejar"
        >
          -
        </button>
        <span className="text-xs text-muted-foreground/80">{zoom.toFixed(1)}x</span>
        <button
          onClick={() => setZoom((z) => Math.min(3, z + 0.25))}
          className="text-xs p-1 rounded hover:bg-border"
          aria-label="Acercar"
        >
          +
        </button>
        <button
          onClick={() => setIsExpanded((e) => {
            const nuevo = !e;
            localStorage.setItem("radar-expandido", JSON.stringify(nuevo));
            return nuevo;
          })}
          className="text-xs p-1 rounded hover:bg-border"
          aria-label={isExpanded ? "Plegar radar" : "Desplegar radar"}
        >
          {isExpanded ? "Plegar" : "Desplegar"}
        </button>
      </div>

      <div style={{ transform: `scale(${zoom})`, transformOrigin: "center top" }}>
        <VistaPlana
          modelo={modelo}
          seleccionId={seleccionValida ? sel : null}
          apuntadaId={apuntada}
          onSeleccionar={setSel}
          onApuntar={setApuntada}
          reducido={reducido}
          alto={height}
          mini={compact}
          etiquetaCentro={conectada ? (yo.radio.gps ? "con GPS del radio" : "el radio no comparte GPS") : "sin radio"}
          descripcion={`Radar de señales: ${modelo.resumen.total} señal(es) detectada(s)`}
        />
      </div>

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