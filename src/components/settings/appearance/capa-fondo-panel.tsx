"use client";

/** Nivelador de la capa del fondo (CAP1223): opacidad, latido y textura. Se ve al momento y se guarda con el fondo. */
import { Layers, RotateCcw } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { useAppearance } from "@/context/appearance-context";
import {
    ajusteDeCapa, CAPA_DEFECTO, estiloTextura, normalizarCapa, TEXTURAS_CAPA, type CapaFondo,
} from "@/lib/appearance/capa-fondo";
import { cn } from "@/lib/utils";

function Nivel({ id, nombre, valor, lectura, min = 0, max = 1, paso = 0.05, alCambiar }: {
    id: string; nombre: string; valor: number; lectura: string; min?: number; max?: number; paso?: number; alCambiar: (v: number) => void;
}) {
    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
                <span id={id} className="font-semibold">{nombre}</span>
                <span className="font-mono text-muted-foreground tabular-nums">{lectura}</span>
            </div>
            <Slider aria-labelledby={id} className="cursor-pointer" min={min} max={max} step={paso} value={[valor]}
                onValueChange={([v]) => alCambiar(v)} />
        </div>
    );
}

export function CapaFondoPanel() {
    const { config, updateConfig } = useAppearance();
    const capa = normalizarCapa(config.background.capa);
    const ajuste = ajusteDeCapa(config.background.type);
    const cambiar = (parche: Partial<CapaFondo>) => updateConfig({ background: { capa: { ...capa, ...parche } } });
    const deFabrica = (Object.keys(CAPA_DEFECTO) as (keyof CapaFondo)[]).every((k) => capa[k] === CAPA_DEFECTO[k]);
    const porciento = (v: number) => `${Math.round(v * 100)} %`;

    return (
        <section aria-labelledby="capa-fondo-titulo" className="rounded-2xl border border-border/50 bg-card/30 p-4 space-y-4">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h3 id="capa-fondo-titulo" className="text-sm font-semibold flex items-center gap-2 mb-1">
                        <Layers className="w-4 h-4 text-primary" /> Capa sobre el fondo
                    </h3>
                    <p className="text-[11px] text-muted-foreground max-w-prose">
                        {ajuste === "opacidad"
                            ? "Tu fondo lleva delante una capa oscura. Bájala para verlo más vivo."
                            : "Tu fondo se ve sin capa. Súbela para oscurecerlo y que el texto destaque más."}
                    </p>
                </div>
                <button type="button" disabled={deFabrica} onClick={() => cambiar(CAPA_DEFECTO)}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border/60 px-2.5 py-1.5 text-xs cursor-pointer transition-colors duration-200 hover:bg-card/70 disabled:opacity-40 disabled:cursor-default">
                    <RotateCcw className="w-3.5 h-3.5" /> Restablecer
                </button>
            </div>

            <Nivel id="capa-opacidad" nombre="Opacidad de la capa" valor={capa[ajuste]} lectura={porciento(capa[ajuste])}
                alCambiar={(v) => cambiar({ [ajuste]: v })} />

            <label className="flex items-center justify-between gap-3 text-xs cursor-pointer">
                <span><span className="font-semibold">Latido suave</span> · la capa se aclara y oscurece despacio</span>
                <Switch checked={capa.latido} onCheckedChange={(latido) => cambiar({ latido })} />
            </label>

            <div className="space-y-2">
                <span id="capa-textura" className="text-xs font-semibold">Textura</span>
                <div role="group" aria-labelledby="capa-textura" className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2">
                    {TEXTURAS_CAPA.map(({ id, nombre }) => {
                        const muestra = estiloTextura({ ...CAPA_DEFECTO, textura: id, texturaFuerza: 1 });
                        const elegida = capa.textura === id;
                        return (
                            <button key={id} type="button" aria-pressed={elegida} onClick={() => cambiar({ textura: id })}
                                className={cn("rounded-xl border p-1.5 text-xs cursor-pointer transition-colors duration-200",
                                    elegida ? "border-primary/60 bg-primary/10" : "border-border/60 bg-card/40 hover:bg-card/70")}>
                                <span aria-hidden className="relative block h-10 overflow-hidden rounded-lg bg-muted/60 mb-1">
                                    {muestra && <span className="absolute inset-0" style={muestra} />}
                                </span>
                                {nombre}
                            </button>
                        );
                    })}
                </div>
            </div>

            {capa.textura !== "ninguna" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Nivel id="capa-fuerza" nombre="Fuerza de la textura" valor={capa.texturaFuerza} lectura={porciento(capa.texturaFuerza)}
                        alCambiar={(texturaFuerza) => cambiar({ texturaFuerza })} />
                    <Nivel id="capa-tamano" nombre="Tamaño de la textura" valor={capa.texturaTamano} min={0.5} max={3} paso={0.1}
                        lectura={`${capa.texturaTamano.toFixed(1)}×`} alCambiar={(texturaTamano) => cambiar({ texturaTamano })} />
                </div>
            )}
        </section>
    );
}
