"use client";
/** Entradas a los estilos (EST1222B): selección rápida del engranaje de un widget y botón de Apariencia. */
import * as React from "react";
import dynamic from "next/dynamic";
import { Palette } from "lucide-react";
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";
import { useAppearance } from "@/context/appearance-context";
import { buscarEstilo, useEstilosPropios } from "@/lib/widgets/estilos/almacen";
import { CLAVE_DISENO_WIDGET, DISENOS_POR_TIPO, disenoInterior, estilosParaTipo } from "@/lib/widgets/estilos/catalogo";
import { TarjetaEstilo } from "./muestra-estilo";
import { useAplicarEstilo, type CambiarAjustes } from "./use-aplicar-estilo";

const EstudioEstilos = dynamic(() => import("./estudio-estilos").then((m) => m.EstudioEstilos), { ssr: false });

const ABRIR = "flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-[12.5px] font-semibold text-white outline-none transition-colors duration-200 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/80";

export function EstilosDeWidget({ widget, onAjustes, onAbrirEstudio }: { widget: DashboardWidget; onAjustes: CambiarAjustes; onAbrirEstudio: () => void }) {
  const tipo = widget.widget_type as string;
  const propios = useEstilosPropios();
  const { actual, aplicar } = useAplicarEstilo({ tipo, ajustes: widget.settings, onAjustes });
  const estilo = buscarEstilo(actual, propios);
  const lista = estilosParaTipo(tipo, propios);
  const vistos = [...(estilo ? [estilo] : []), ...lista.filter((e) => e.id !== estilo?.id)].slice(0, 6);
  const disenos = DISENOS_POR_TIPO[tipo];
  const activo = disenoInterior(tipo, widget.settings, estilo);
  return (
    <div className="space-y-2.5 border-b border-white/5 px-3 pb-3 pt-3">
      <div className="grid grid-cols-2 gap-1.5">
        {vistos.map((e) => <TarjetaEstilo key={e.id} compacta estilo={e} tipo={tipo} activo={estilo?.id === e.id} onElegir={() => aplicar(estilo?.id === e.id ? null : e.id, "este")} />)}
      </div>
      {disenos && (
        <label className="flex items-center justify-between gap-2 text-[12px] text-white/70">Diseño interior
          <select value={activo ?? "siempre"} onChange={(e) => onAjustes({ [CLAVE_DISENO_WIDGET]: e.target.value })} className="min-w-0 cursor-pointer rounded-lg bg-white/10 px-2 py-1 text-[12px] text-white outline-none focus-visible:ring-2 focus-visible:ring-white/80 [&>option]:bg-slate-900">
            <option value="siempre">El de siempre</option>
            {disenos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
          </select>
        </label>
      )}
      <button type="button" className={ABRIR} onClick={onAbrirEstudio}><Palette aria-hidden className="size-4" />Todos los estilos, editar y crear</button>
    </div>
  );
}

/** El estudio, montado solo mientras está abierto. */
export function EstudioDeWidget({ abierto, ...resto }: { abierto: boolean; onOpenChange: (v: boolean) => void; widget: DashboardWidget; onAjustes?: CambiarAjustes; onAjustesTodos?: (patch: Record<string, unknown>, soloTipo?: string) => void }) {
  return abierto ? <EstudioEstilos open {...resto} /> : null;
}

const RELOJ_DE_PRUEBA = { id: "estilos-prueba", widget_type: "CLOCK_DATE", settings: {}, layout: { i: "estilos-prueba", x: 0, y: 0, w: 2, h: 2 } } as unknown as DashboardWidget;

/** Apariencia del tablero: el estilo de todos los widgets. */
export function EstiloDelTablero() {
  const [abierto, setAbierto] = React.useState(false);
  const { config } = useAppearance();
  const propios = useEstilosPropios();
  const estilo = buscarEstilo(config.estilos?.widgets?.porDefecto, propios);
  return (
    <>
      <button type="button" className={ABRIR} onClick={() => setAbierto(true)}><Palette aria-hidden className="size-4" />{estilo ? `Estilo: ${estilo.nombre}. Cambiar` : "Elegir un estilo para los widgets"}</button>
      <EstudioDeWidget abierto={abierto} onOpenChange={setAbierto} widget={RELOJ_DE_PRUEBA} />
    </>
  );
}
