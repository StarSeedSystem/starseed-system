import { Cloud, ExternalLink } from "lucide-react";
import type { PlanCloudroom, Consumo } from "@/lib/genesis/conectores/cupo-cloudroom";
import { cupoRestante, ritmoDiario } from "@/lib/genesis/conectores/cupo-cloudroom";
import type { GrupoSugerencias, Sugerencia } from "@/lib/genesis/conectores/sugerir";

export type InstalacionCloudroom = "instalada" | "no-instalada" | "sin-dato";

export interface EntradaEstadoCloudroom {
  instalacion?: InstalacionCloudroom;
  plan?: PlanCloudroom;
  consumos?: readonly Consumo[];
  inicioCiclo?: string | number;
  ahora?: string | number;
  diasQueQuedan?: number;
  sugerencias?: readonly GrupoSugerencias[];
}

export interface EstadoCloudroom {
  instalacion: InstalacionCloudroom;
  cupo: number | null;
  ritmo: number;
  sugerencia: Sugerencia | null;
  ofrecible: boolean;
  texto: string;
}

const INSTALACION_TEXTO: Record<InstalacionCloudroom, string> = {
  instalada: "instalada en esta neurona",
  "no-instalada": "no instalada en esta neurona",
  "sin-dato": "instalación sin comprobar en esta neurona",
};

export function sugerenciaCloudroom(grupos: readonly GrupoSugerencias[]): Sugerencia | null {
  for (const g of grupos) if ("opciones" in g) { const o = g.opciones.find((x) => x.id === "cloudroom"); if (o) return o; }
  return null;
}

export function estadoCloudroom(entrada: EntradaEstadoCloudroom): EstadoCloudroom {
  const instalacion = entrada.instalacion ?? "sin-dato";
  const cupo = entrada.plan !== undefined && entrada.inicioCiclo !== undefined && entrada.ahora !== undefined
    ? cupoRestante(entrada.plan, [...(entrada.consumos ?? [])], entrada.inicioCiclo, entrada.ahora) : null;
  const ritmo = cupo !== null && entrada.diasQueQuedan !== undefined ? ritmoDiario(cupo, entrada.diasQueQuedan) : 0;
  const sugerencia = sugerenciaCloudroom(entrada.sugerencias ?? []);
const cupoTexto = cupo === null ? "Cupo sin lectura"
          : `${cupo} agente(s) en la nube en este ciclo · ritmo ${ritmo}/día`;
  const motivo = sugerencia ? `Sugerida para este ámbito: ${sugerencia.motivo}`
    : "No se ofrece como servidor aquí: el sugeridor del ámbito no la devuelve.";
  return {
    instalacion, cupo, ritmo, sugerencia,
    ofrecible: sugerencia !== null && instalacion !== "no-instalada",
    texto: `Cloudroom ${INSTALACION_TEXTO[instalacion]}; ${cupoTexto}. ${motivo}`,
  };
}

const CARD_CLOUDROOM = "rounded-xl border border-cyan-400/20 bg-cyan-500/[0.04] p-3 backdrop-blur";

export function TarjetaCloudroom({ estado, className = "" }: { estado: EstadoCloudroom; className?: string }) {
  return (
    <section aria-label="Cloudroom como servidor de agentes" className={`${CARD_CLOUDROOM} ${className}`}>
      <header className="flex flex-wrap items-center gap-2">
        <Cloud className="h-4 w-4 shrink-0 text-cyan-300" aria-hidden={true} />
        <h3 className="text-sm font-semibold text-white/85">Cloudroom</h3>
        <span data-testid="cloudroom-instalacion" className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white/60">
          {INSTALACION_TEXTO[estado.instalacion]}
        </span>
        <span data-testid="cloudroom-cupo" className="text-[10px] text-white/55">
          {estado.cupo === null ? "Cupo sin lectura" : `${estado.cupo} agente(s) en la nube · ritmo ${estado.ritmo}/día`}
        </span>
      </header>
      <p data-testid="cloudroom-estado" className="mt-1 text-[11px] text-white/55">{estado.texto}</p>
      {estado.ofrecible && estado.sugerencia ? (
        <p role="status" className="mt-2 rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-2 text-[11px] text-emerald-100">
          Sugerida para los agentes de este ámbito (100 agentes en la nube cada 30 días).
          {estado.sugerencia.enlaceAlta ? (
            <a href={estado.sugerencia.enlaceAlta} target="_blank" rel="noreferrer"
              className="ml-1 inline-flex cursor-pointer items-center gap-0.5 underline">
              Abrir Cloudroom <ExternalLink className="h-3 w-3" aria-hidden={true} />
            </a>
          ) : null}
        </p>
      ) : (
        <p role="status" className="mt-2 rounded-lg border border-white/10 bg-black/20 p-2 text-[11px] text-white/50">
          No se sugiere aquí; el catálogo la deja como una opción más, nunca la única.
        </p>
      )}
    </section>
  );
}
