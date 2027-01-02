"use client";

/**
 * Elegir el estilo del OS (PRE1222): el diseño actual, que es el predeterminado, y cinco presets para personas distintas.
 * Es el último paso de la guía de cuentas nuevas y también está en Cuenta › Personalización. Se aplica al tocar la tarjeta
 * y «Diseño actual» devuelve todo como estaba.
 */
import { useState } from "react";
import { LayoutDashboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DEFAULT_DASHBOARD_TEMPLATES } from "@/components/dashboard/dashboard-defaults";
import { usePresetsInicio } from "@/hooks/use-presets-inicio";
import { PRESET_ACTUAL, PRESETS_INICIO, type PresetInicio } from "@/lib/estilos/presets-inicio";
import { TarjetaTema, type TonoTarjeta } from "./tarjeta-tema";

const MUESTRA_ACTUAL: PresetInicio["muestra"] = {
  fondo: "radial-gradient(circle at 22% 25%, #f15a22 0%, transparent 42%), radial-gradient(circle at 78% 70%, #7c3aed 0%, transparent 48%), #0a0e27",
  pieza: "rgba(14,16,40,.72)", texto: "#f1f1fa", acentos: ["#f15a22", "#22d3ee", "#a78bfa"],
};
const INICIO_ACTUAL = (DEFAULT_DASHBOARD_TEMPLATES.find((t) => t.isDefault) ?? DEFAULT_DASHBOARD_TEMPLATES[0])?.widgets ?? [];

/** Aviso cuando la persona tenía su Inicio arreglado y se conservó, con el botón para ponerle los widgets del tema. */
export function AvisoInicio({ tono, onPoner }: { tono: TonoTarjeta; onPoner: () => void }) {
  return (
    <div role="status" className={cn("flex flex-wrap items-center gap-3 rounded-xl border p-3 text-[13px]", tono === "oscuro" ? "border-white/15 bg-white/[0.05] text-white/85" : "border-border bg-muted/50 text-foreground")}>
      <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 basis-56">Tu Inicio ya lo habías cambiado, así que sigue como estaba. Si pones los widgets de este estilo, «Diseño actual» te devuelve los tuyos.</span>
      <Button type="button" size="sm" variant="secondary" className="min-h-11 cursor-pointer" onClick={onPoner}>Poner sus widgets</Button>
    </div>
  );
}

export function ElegirEstilo({ tono = "tema", className }: { tono?: TonoTarjeta; className?: string }) {
  const { elegido, aplicar, ponerInicio } = usePresetsInicio();
  const [pendiente, setPendiente] = useState<string | null>(null);

  const elegir = (id: string): void => {
    if (id === elegido) return;
    const { inicioAplicado } = aplicar(id);
    setPendiente(!inicioAplicado && id !== PRESET_ACTUAL ? id : null);
  };

  return (
    <section aria-label="Elige tu estilo" className={cn("space-y-3", className)}>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <TarjetaTema
          id={PRESET_ACTUAL} nombre="Diseño actual" para="El de StarSeed, el predeterminado"
          descripcion={elegido === PRESET_ACTUAL ? "Conserva el fondo, los iconos y los widgets que tienes ahora." : "Vuelve a como estaba todo antes de probar otro estilo."}
          muestra={MUESTRA_ACTUAL} inicio={INICIO_ACTUAL} radio={1} dock="round" elegido={elegido === PRESET_ACTUAL} tono={tono} onElegir={() => elegir(PRESET_ACTUAL)}
        />
        {PRESETS_INICIO.map((p) => (
          <TarjetaTema
            key={p.id} id={p.id} nombre={p.nombre} para={p.para} descripcion={p.descripcion} muestra={p.muestra} inicio={p.inicio}
            radio={p.config.styling.radius} dock={p.config.trinity.dockIconShape} elegido={elegido === p.id} tono={tono} onElegir={() => elegir(p.id)}
          />
        ))}
      </ul>
      {pendiente && pendiente === elegido && <AvisoInicio tono={tono} onPoner={() => { ponerInicio(pendiente); setPendiente(null); }} />}
    </section>
  );
}
