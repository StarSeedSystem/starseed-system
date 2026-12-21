"use client";

/**
 * Protomolécula · Vista del átomo «Cursor StarSeed» (CUR1221C). Pinta el cursor con los
 * valores del panel, en vivo; al soltar, la molécula vuelve sola a los ajustes de la cuenta
 * (los recoge el configurador del cursor).
 */
import { useMemo } from "react";
import type { VistaProps } from "@/lib/protomolecula/registro-atomos";
import { ajustesDeValores } from "@/lib/protomolecula/atomos/cursor-starseed";
import { AJUSTES_CURSOR_FABRICA } from "@/lib/desktop/cursor-ajustes";
import { svgCursorVivo } from "@/components/desktop/cursor-starseed-vivo";

export default function AtomoCursorStarseed({ atomoId, valores }: VistaProps) {
    const clave = JSON.stringify(valores ?? {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
    const a = useMemo(() => ({ ...AJUSTES_CURSOR_FABRICA, ...ajustesDeValores(valores, atomoId) }), [clave, atomoId]);
    const svg = useMemo(() => svgCursorVivo(a.tamano * 3, a.aura, a.parpadeoOcioso), [a.tamano, a.aura, a.parpadeoOcioso]);
    return (
        <div className="flex h-full min-h-[280px] w-full flex-col items-center justify-center gap-4 p-4" data-testid="atomo-cursor-starseed">
            <div className="grid place-items-center rounded-2xl border border-white/10 bg-black/30 p-8" dangerouslySetInnerHTML={{ __html: svg }} />
            <p className="text-xs text-muted-foreground">
                {a.tamano} px · aura {a.aura} · {a.mirada ? "mira hacia donde vas" : "mirada fija"} · {a.estados ? "cambia con lo que hay debajo" : "solo flecha y texto"}
            </p>
            <p className="max-w-xs text-center text-[11px] text-muted-foreground">Los cambios vuelven solos al cursor de todas tus neuronas.</p>
        </div>
    );
}
