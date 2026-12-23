"use client";

/** Tarjeta de un tema completo (PRE1222): miniatura con su fondo, sus widgets en su sitio y su dock, y para quién es. */
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { WidgetPlantilla } from "@/components/dashboard/dashboard-defaults";
import { getManifest } from "@/components/dashboard/widget-manifest";
import type { ConfigPreset, PresetInicio } from "@/lib/estilos/presets-inicio";

/** «oscuro» = dentro de la guía, que siempre es oscura; «tema» = colores del tema de la página. */
export type TonoTarjeta = "oscuro" | "tema";

export interface TarjetaTemaProps {
  id: string;
  nombre: string;
  para: string;
  descripcion: string;
  muestra: PresetInicio["muestra"];
  inicio: readonly WidgetPlantilla[];
  radio: number;
  dock: ConfigPreset["trinity"]["dockIconShape"];
  elegido: boolean;
  tono: TonoTarjeta;
  onElegir: () => void;
  acciones?: ReactNode;
}

function etiquetas(inicio: readonly WidgetPlantilla[]): string {
  const nombres = inicio.slice(0, 4).map((w) => getManifest(w.type)?.label).filter(Boolean).join(" · ");
  const resto = inicio.length - 4;
  return resto > 0 ? `${nombres} y ${resto} más` : nombres;
}

function Miniatura({ muestra, inicio, radio, dock }: Pick<TarjetaTemaProps, "muestra" | "inicio" | "radio" | "dock">) {
  const alto = Math.max(1, ...inicio.map((w) => w.y + w.h));
  return (
    <span aria-hidden className="relative block aspect-[16/10] w-full overflow-hidden" style={{ background: muestra.fondo }}>
      <span className="absolute inset-x-[6%] bottom-[20%] top-[7%] block">
        {inicio.map((w, i) => (
          <span
            key={`${w.type}-${i}`}
            className="absolute block p-[1.5px]"
            style={{ left: `${(w.x / 12) * 100}%`, top: `${(w.y / alto) * 100}%`, width: `${(w.w / 12) * 100}%`, height: `${(w.h / alto) * 100}%` }}
          >
            <span className="flex h-full w-full flex-col gap-[3px] overflow-hidden p-[4px]" style={{ background: muestra.pieza, borderRadius: Math.min(10, radio * 8) }}>
              <span className="block h-[3px] w-1/2 shrink-0 rounded-full" style={{ background: muestra.acentos[i % 3] }} />
              <span className="block h-[2px] w-4/5 shrink-0 rounded-full opacity-40" style={{ background: muestra.texto }} />
              {w.rol === "heroe" && <span className="mt-auto block h-[38%] w-full rounded-[3px] opacity-60" style={{ background: `linear-gradient(90deg, ${muestra.acentos.join(", ")})` }} />}
            </span>
          </span>
        ))}
      </span>
      <span className="absolute bottom-[5%] left-1/2 flex -translate-x-1/2 gap-1 px-1.5 py-1" style={{ background: muestra.pieza, borderRadius: dock === "square" ? 5 : 999 }}>
        {[0, 1, 2, 0, 1].map((a, i) => (
          <span key={i} className={cn("block h-2 w-2", dock === "square" ? "rounded-[2px]" : "rounded-full")} style={{ background: muestra.acentos[a] }} />
        ))}
      </span>
    </span>
  );
}

export function TarjetaTema({ id, nombre, para, descripcion, muestra, inicio, radio, dock, elegido, tono, onElegir, acciones }: TarjetaTemaProps) {
  const oscuro = tono === "oscuro";
  const suave = oscuro ? "text-white/65" : "text-muted-foreground";
  const lista = etiquetas(inicio);
  return (
    <li className="relative flex" data-tema={id}>
      <button
        type="button"
        onClick={onElegir}
        aria-pressed={elegido}
        className={cn(
          "flex min-h-11 w-full cursor-pointer flex-col overflow-hidden rounded-xl border-2 text-left transition-colors duration-200",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fuchsia-400 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          elegido ? "border-fuchsia-400 bg-fuchsia-500/[0.14]"
            : oscuro ? "border-white/10 bg-white/[0.04] hover:border-fuchsia-300/50" : "border-border bg-card/60 hover:border-fuchsia-400/50",
        )}
      >
        <Miniatura muestra={muestra} inicio={inicio} radio={radio} dock={dock} />
        <span className={cn("flex flex-1 flex-col gap-1 p-3", acciones && "pr-12")}>
          <span className={cn("text-[14px] font-semibold leading-tight", oscuro ? "text-white" : "text-foreground")}>{nombre}</span>
          <span className={cn("text-[12.5px] font-medium", oscuro ? "text-fuchsia-200" : "text-fuchsia-700 dark:text-fuchsia-300")}>{para}</span>
          {descripcion && <span className={cn("text-[12.5px] leading-snug", suave)}>{descripcion}</span>}
          {lista && <span className={cn("mt-auto pt-1 text-[11.5px] leading-snug", suave)}>Inicio: {lista}</span>}
        </span>
        {elegido && (
          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-fuchsia-600 px-2 py-1 text-[11px] font-semibold text-white shadow-md">
            <Check className="h-3 w-3" aria-hidden /> En uso
          </span>
        )}
      </button>
      {acciones && <div className="absolute bottom-2 right-2">{acciones}</div>}
    </li>
  );
}
