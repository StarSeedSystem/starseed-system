"use client";
/**
 * ZonaRadar (EST1222B): radar + lista de aparatos de un widget, con la opción de ocultar el radar y dejar la lista.
 * Se adapta al hueco: solo radar si no cabe la lista, lado a lado si es ancho, uno sobre otro si es alto.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bluetooth, List, Radar } from "lucide-react";
import { COLOR_FUENTE, TEXTO_FUENTE } from "@/components/mesh/mapa-senales/radar-aparatos-2d";
import type { FuentePosicion } from "@/lib/malla/senales/posiciones-radar";
import { leerPreferenciasMapa } from "@/lib/senales/preferencias-mapa";
import { presupuesto, useNivelRender } from "@/lib/widgets/forma/nivel-dispositivo";
import { PIELES_RADAR, type PielRadar } from "@/lib/widgets/estilos/modelo";
import { useDisenoInterior } from "../contexto-estilo";
import { ListaAparatos } from "./lista-aparatos";
import { RadarAparatos } from "./radar-aparatos";
import { useAparatosRadar, type AparatosRadar } from "./use-aparatos-radar";

/** Clave de `widget.settings`: true = sin radar, solo la lista. */
export const CLAVE_RADAR_OCULTO = "radarOculto";

/** Lo elegido en este widget manda; si no hay nada, vale lo elegido en la página Señales. */
export function useRadarOculto(ajustes: Record<string, unknown> | null | undefined, onAjustes?: (p: Record<string, unknown>) => void): [boolean, (v: boolean) => void] {
  const guardado = ajustes?.[CLAVE_RADAR_OCULTO];
  const [local, setLocal] = useState<boolean | null>(null);
  const [comun, setComun] = useState(false);
  useEffect(() => setComun((leerPreferenciasMapa() as { ocultarRadar?: boolean }).ocultarRadar === true), []);
  const oculto = local ?? (typeof guardado === "boolean" ? guardado : comun);
  return [oculto, (v) => { setLocal(v); onAjustes?.({ [CLAVE_RADAR_OCULTO]: v }); }];
}

const esPiel = (v: string | null): v is PielRadar => PIELES_RADAR.includes(v as PielRadar);

export type RepartoRadar = "radar" | "lista" | "lado" | "columna";

export function repartoRadar(ancho: number, alto: number, oculto: boolean, conLista: boolean): RepartoRadar {
  if (oculto) return "lista";
  if (!conLista) return "radar";
  if (ancho >= 380 && ancho > alto * 1.15) return "lado";
  if (alto >= 330 && ancho >= 170) return "columna";
  return "radar";
}

export interface ZonaRadarProps {
  tipo: string;
  ancho: number;
  alto: number;
  acento: string;
  tactil?: boolean;
  oculto: boolean;
  onOculto: (v: boolean) => void;
  /** false = la lista solo sale al ocultar el radar (el widget ya enseña otra cosa al lado). */
  conLista?: boolean;
  /** Lo propio del widget bajo la lista. */
  pie?: ReactNode;
  /** Resumen del widget para lectores de pantalla. */
  descripcion?: string;
}

export function ZonaRadar(props: ZonaRadarProps) {
  return <ZonaRadarVista {...props} datos={useAparatosRadar()} />;
}

/** La misma zona con los aparatos ya dados (banco y pruebas). */
export function ZonaRadarVista({ datos, tipo, ancho, alto, acento, tactil = false, oculto, onOculto, conLista = true, pie, descripcion }: ZonaRadarProps & { datos: AparatosRadar }) {
  const elegida = useDisenoInterior(tipo);
  const piel: PielRadar = esPiel(elegida) ? elegida : "senales";
  const vivo = presupuesto(useNivelRender()).halo === "vivo";
  const [seleccionId, setSeleccion] = useState<string | null>(null);
  const [apagadas, setApagadas] = useState<ReadonlySet<FuentePosicion>>(new Set());

  const otros = datos.grupos.filter((g) => !g.esYo);
  const fuentes = new Map<FuentePosicion, number>();
  for (const p of datos.posicionDe.values()) fuentes.set(p.fuente, (fuentes.get(p.fuente) ?? 0) + 1);
  const vistos = useMemo(
    () => datos.grupos.filter((g) => { const p = datos.posicionDe.get(g.id); return !p || !apagadas.has(p.fuente); }),
    [datos.grupos, datos.posicionDe, apagadas],
  );
  const seleccion = vistos.find((g) => g.id === seleccionId) ?? null;

  const reparto = repartoRadar(ancho, alto, oculto, conLista);
  const barra = alto >= 130;
  const leyenda = reparto !== "lista" && alto >= 240 && fuentes.size > 0;
  const libre = alto - (barra ? (tactil ? 46 : 32) : 0) - (leyenda ? 26 : 0) - (reparto === "radar" && barra ? 20 : 0);
  const anchoRadar = reparto === "lado" ? Math.min(libre * 1.25, ancho * 0.52) : ancho;
  const altoRadar = reparto === "columna" ? Math.min(libre * 0.55, ancho) : libre;
  // Con la lista al lado, la leyenda puede ir en puntos y cifras: el nombre de cada fuente sale en la lista y al pasar.
  const leyendaCorta = fuentes.size * 96 > anchoRadar;
  const etiqueta = `${otros.length} ${otros.length === 1 ? "aparato" : "aparatos"} alrededor de ${datos.nombreYo || "esta neurona"}`;
  const boton = `inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/[0.08] px-2.5 text-[11.5px] font-medium text-white/90 transition-colors duration-200 hover:bg-white/[0.16] disabled:cursor-default disabled:opacity-50 ${tactil ? "h-10" : "h-7"}`;

  const lista = (
    <div data-desplaza className="ss-scroll min-h-0 min-w-0 flex-1 overflow-y-auto pr-0.5">
      <ListaAparatos grupos={vistos} posicionDe={datos.posicionDe} seleccionId={seleccionId} onSeleccionar={setSeleccion} tactil={tactil} />
      {(datos.ocultos > 0 || datos.verViejos) && (
        <button type="button" onClick={() => datos.setVerViejos(!datos.verViejos)} className="mt-1 cursor-pointer px-2 py-1 text-[11.5px] text-white/70 underline decoration-white/30 underline-offset-2 transition-colors duration-200 hover:text-white">
          {datos.verViejos ? "Ocultar los de hace más de un día" : `Ver ${datos.ocultos} de hace más de un día`}
        </button>
      )}
      {pie}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-1" role="group" aria-label={descripcion ?? etiqueta} data-testid="zona-radar" data-reparto={reparto}>
      {barra && (
        <div className="flex shrink-0 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-[11.5px] text-white/75" title={etiqueta}><b className="font-semibold tabular-nums text-white">{otros.length}</b> {otros.length === 1 ? "aparato" : "aparatos"}</span>
          {ancho >= 240 && (
            <button type="button" className={boton} onClick={datos.bluetooth.alternar} title={datos.bluetooth.detalle} aria-label={datos.bluetooth.buscando ? "Parar la búsqueda por Bluetooth" : "Buscar por Bluetooth"}>
              <Bluetooth aria-hidden className="size-3.5" />{ancho >= 330 && (datos.bluetooth.buscando ? "Parar" : "Buscar")}
            </button>
          )}
          <button type="button" className={boton} aria-pressed={oculto} onClick={() => onOculto(!oculto)} title={oculto ? "Mostrar el radar" : "Ocultar el radar y dejar solo la lista"} aria-label={oculto ? "Mostrar el radar" : "Ocultar el radar y dejar solo la lista"}>
            {oculto ? <Radar aria-hidden className="size-3.5" /> : <List aria-hidden className="size-3.5" />}{ancho >= 200 && (oculto ? "Ver radar" : "Solo lista")}
          </button>
        </div>
      )}
      <div className={reparto === "lado" ? "flex min-h-0 flex-1 items-center gap-3" : "flex min-h-0 flex-1 flex-col items-center gap-1.5"}>
        {reparto !== "lista" && (
          <div className="relative flex shrink-0 flex-col items-center gap-1">
            <RadarAparatos grupos={vistos} contexto={datos.contexto} piel={piel} acento={acento} ancho={anchoRadar} alto={altoRadar} vivo={vivo} tactil={tactil}
              seleccionId={seleccionId} onSeleccionar={setSeleccion} etiqueta={etiqueta} />
            {leyenda && (
              <div className="flex h-5 max-w-full items-center justify-center gap-1 overflow-hidden" style={{ width: anchoRadar }} role="group" aria-label="De dónde sale cada posición. Pulsa para ocultar o mostrar">
                {[...fuentes].map(([f, cuantos]) => (
                  <button key={f} type="button" aria-pressed={!apagadas.has(f)} aria-label={`${TEXTO_FUENTE[f]}: ${cuantos}`} title={`Posición por ${TEXTO_FUENTE[f]}`}
                    onClick={() => setApagadas((v) => { const s = new Set(v); if (!s.delete(f)) s.add(f); return s; })}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10.5px] tabular-nums text-white/80 transition-colors duration-200 hover:bg-white/10 ${apagadas.has(f) ? "line-through opacity-50" : ""}`}>
                    <span aria-hidden className="size-2 rounded-full" style={{ background: COLOR_FUENTE[f] }} />{leyendaCorta ? "" : `${TEXTO_FUENTE[f].replace(/ \(.*\)/, "")} `}{cuantos}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {reparto !== "radar" ? <div className={`flex min-h-0 min-w-0 flex-1 flex-col ${reparto === "lado" ? "h-full" : "w-full"}`}>{lista}</div> : seleccion && (
          <p className="w-full shrink-0 truncate text-center text-[11.5px] text-white/85" role="status">
            <b className="font-semibold text-white">{seleccion.nombre}</b> · {datos.posicionDe.get(seleccion.id)?.detalle ?? "este aparato"}
          </p>
        )}
      </div>
    </div>
  );
}

/** Solo el dibujo, para los tamaños mínimos o dentro de un enlace. */
export function RadarMini({ tipo, lado, acento, etiqueta }: { tipo: string; lado: number; acento: string; etiqueta?: string }) {
  const datos = useAparatosRadar();
  const elegida = useDisenoInterior(tipo);
  const vivo = presupuesto(useNivelRender()).halo === "vivo";
  return <RadarAparatos grupos={datos.grupos} contexto={datos.contexto} piel={esPiel(elegida) ? elegida : "senales"} acento={acento} ancho={lado} alto={lado} vivo={vivo}
    seleccionId={null} onSeleccionar={() => undefined} quieto etiqueta={etiqueta ?? `${datos.grupos.filter((g) => !g.esYo).length} aparatos detectados`} />;
}
