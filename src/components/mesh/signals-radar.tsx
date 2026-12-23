"use client";

/**
 * SignalsRadar — el radar pequeño de señales reales, para paneles estrechos (Adenda 150 · RAD1222).
 * ============================================================================
 * El mismo radar por aparato que el grande (`mapa-senales/radar-aparatos-2d.tsx`), con las mismas posiciones
 * (`colocarAparatos` + `useContextoRadar`) y las mismas fichas. Antes repartía cada antena por el sector de su medio, así
 * que un aparato salía varias veces y nunca donde estaba. Conserva su API de siempre.
 *
 * «Ocultar radar» lo quita y deja la lista de aparatos, con su distancia; se recuerda en este navegador.
 */

import { useMemo, useState, useEffect } from "react";
import { List, Minus, Plus, Radar } from "lucide-react";
import { cn } from "@/lib/utils";
import { SignalSource } from "@/ai/astraura/mesh/signals";
import type { PosicionEstimada } from "@/lib/malla/senales/posiciones-radar";
import { formatoMetros } from "@/lib/senales/escalas";
import { cuentaDe } from "@/lib/senales/cuentas";
import { fichaDeSenal } from "@/lib/senales/fichas";
import { lineaResumen } from "@/lib/senales/mapa-3d";
import { fichaDeYo } from "@/lib/senales/medios";
import { construirModeloMapa } from "@/lib/senales/modelo";
import { agruparPorAparato, ID_GRUPO_YO } from "@/lib/network/agrupar-por-aparato";
import { colocarAparatos, separarVisibles } from "@/lib/malla/senales/agrupar-aparatos";
import type { ClaseEnlace } from "@/lib/senales/tipos-vivo";
import { LeyendaMapa } from "./mapa-senales/leyenda-mapa";
import { FichaPanel } from "./mapa-senales/secciones-ficha";
import { useAntenasPropias } from "./mapa-senales/use-antenas-propias";
import { useMapaVivo } from "./mapa-senales/use-mapa-vivo";
import { COLOR_FUENTE, RadarAparatos2D } from "./mapa-senales/radar-aparatos-2d";
import { useContextoRadar } from "./mapa-senales/use-contexto-radar";
import { SignalDetailCard } from "./signal-detail";

const CLAVE_RADAR_VISIBLE = "radar-expandido";
const BOTON = "inline-flex cursor-pointer items-center gap-1 rounded p-1 text-xs transition-colors duration-200 hover:bg-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 disabled:cursor-default disabled:opacity-40";

const SIN_FILTROS = { ocultas: [], cuenta: "todas", ocultarDesconectados: false } as const;

/** Lo que se sabe de su distancia, en corto y sin disfrazar una estimación. */
function medidaCorta(p: PosicionEstimada): string {
  if (p.distanciaM != null) return `${p.fuente === "gps" ? "" : "≈"}${formatoMetros(p.distanciaM)}`;
  if (p.rttMs != null) return `${Math.round(p.rttMs)} ms`;
  if (p.saltos != null) return `${p.saltos} ${p.saltos === 1 ? "salto" : "saltos"}`;
  return "sin medir";
}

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
  const [sel, setSel] = useState<string | null>(null);
  const [apuntada, setApuntada] = useState<string | null>(null);
  const [visible, setVisible] = useState(true);
  const [zoom, setZoom] = useState(1);
  const withDetail = showDetail ?? !compact;

  // Lo elegido la última vez se lee al montar (el HTML del servidor no lo conoce).
  useEffect(() => {
    try { setVisible(localStorage.getItem(CLAVE_RADAR_VISIBLE) !== "false"); } catch { /* sin almacenamiento: a la vista */ }
  }, []);
  const alternar = () => {
    try { localStorage.setItem(CLAVE_RADAR_VISIBLE, JSON.stringify(!visible)); } catch { /* no se recuerda */ }
    setVisible(!visible);
  };

  const { senales, vivo, yo, ahora } = useMapaVivo({ accountRegistry: accountRegistry ?? !compact });
  const fuentesAntenas = useAntenasPropias(signals);
  const modelo = useMemo(
    () => construirModeloMapa({ senales, vivo, filtros: SIN_FILTROS, altura: "plano", ahora, fuentesAntenas }),
    [senales, vivo, ahora, fuentesAntenas],
  );

  const contexto = useContextoRadar();
  const grupos = useMemo(
    () => separarVisibles(agruparPorAparato(modelo.visibles, { miNeuronaId: yo.neuronaId, vivo, ahora }), { ahora }).visibles,
    [modelo.visibles, yo.neuronaId, vivo, ahora],
  );
  const lista = useMemo(
    () => colocarAparatos(grupos, undefined, { enlaces: vivo.enlaces, ...contexto }).posiciones.sort((a, b) => a.radio - b.radio),
    [grupos, vivo.enlaces, contexto],
  );
  const grupo = grupos.find((g) => !g.esYo && (g.id === sel || g.antenas.some((a) => a.senal.id === sel))) ?? null;

  const senal = !grupo ? null : grupo.antenas.find((a) => a.senal.id === sel)?.senal ?? grupo.representante ?? grupo.antenas[0]?.senal ?? null;
  const enYo = sel === ID_GRUPO_YO;
  const seleccionValida = !!senal || enYo;
  const clases = useMemo(
    () => Array.from(new Set(modelo.marcadores.map((m) => m.enlaceMapa?.clase).filter((c): c is ClaseEnlace => !!c))),
    [modelo.marcadores],
  );
  const conectada = yo.radio.estado === "ready" || yo.radio.estado === "degraded";
  const cerrar = () => setSel(null);
  const oidas = senales.filter((s) => s.id.startsWith("remoto:")).length;

  return (
    <div className={cn("relative", className)}>
      <div className="mb-1 flex items-center justify-center gap-1">
        {visible && (
          <>
            <button type="button" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} className={BOTON} aria-label="Alejar"><Minus className="h-3.5 w-3.5" /></button>
            <span className="text-xs tabular-nums text-muted-foreground/80">{zoom.toFixed(1)}x</span>
            <button type="button" onClick={() => setZoom((z) => Math.min(4, z + 0.5))} disabled={zoom >= 4} className={BOTON} aria-label="Acercar"><Plus className="h-3.5 w-3.5" /></button>
          </>
        )}
        <button type="button" onClick={alternar} className={BOTON}>
          {visible ? <List className="h-3.5 w-3.5" aria-hidden /> : <Radar className="h-3.5 w-3.5" aria-hidden />}
          {visible ? "Ocultar radar" : "Mostrar radar"}
        </button>
      </div>

      {visible ? (
        <div style={{ height }}>
          <RadarAparatos2D
            grupos={grupos}
            enlaces={vivo.enlaces}
            {...contexto}
            seleccionId={enYo ? ID_GRUPO_YO : grupo?.id ?? null}
            apuntadaId={apuntada}
            onSeleccionar={(id) => setSel((v) => (v === id ? null : id))}
            onApuntar={setApuntada}
            zoom={zoom}
            mini={compact}
            descripcion={`Radar de señales: ${modelo.resumen.total} señal(es) detectada(s)`}
          />
        </div>
      ) : (
        <ul className="space-y-1" aria-label="Aparatos detectados">
          {lista.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                aria-pressed={grupo?.id === p.id}
                onClick={() => setSel((v) => (v === p.id ? null : p.id))}
                title={p.detalle}
                className="flex w-full min-w-0 cursor-pointer items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-left text-xs transition-colors duration-200 hover:bg-border/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 aria-pressed:border-sky-400/50"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: COLOR_FUENTE[p.fuente] }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{grupos.find((g) => g.id === p.id)?.nombre ?? p.etiqueta}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{medidaCorta(p)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Estado honesto abajo (sin tapar las antenas locales, que siempre existen) */}
      {senales.length === 0 && (
        <div className="pointer-events-none flex items-center justify-center">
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
          {grupo && grupo.antenas.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1" role="group" aria-label={`Antenas de ${grupo.nombre}`}>
              {grupo.antenas.map((a) => (
                <button
                  key={a.senal.id}
                  type="button"
                  aria-pressed={a.senal.id === senal?.id}
                  onClick={() => setSel(a.senal.id)}
                  className="cursor-pointer rounded-lg border border-border px-2 py-1 text-[10px] transition-colors duration-200 hover:bg-border/40 aria-pressed:border-sky-400/50 aria-pressed:bg-sky-500/15"
                >
                  {a.etiqueta}
                </button>
              ))}
            </div>
          )}
          {senal ? (
            <SignalDetailCard
              signal={senal}
              ficha={fichaDeSenal(senal, { ahora, cuenta: cuentaDe(senal), vivo })}
              onClose={cerrar}
              onOpenMesh={onOpenMesh}
            />
          ) : (
            <FichaPanel ficha={fichaDeYo(yo, oidas)} color="#38bdf8" onCerrar={cerrar} />
          )}
        </div>
      )}
      {/* En compacto, una línea honesta con lo esencial (la ficha no cabe) */}
      {seleccionValida && !withDetail && (
        <div className="mt-1 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] px-2.5 py-1.5 text-[10px]">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-black">{grupo?.nombre ?? "Tú"}</span>
            <span className="tabular-nums text-muted-foreground/70">
              {senal ? lineaResumen(senal) : "esta neurona"}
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
