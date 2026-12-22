import * as React from "react";
import { disenoValido, type EleccionDiseno } from "@/lib/widgets/astraura/disenos";
import { atajosValidos, formaValida, paletaValida, type EleccionForma } from "@/lib/widgets/astraura/apariencia";
import type { Registro } from "@/lib/protomolecula/orbe4d/coreografia";

type Ajustes = { settings?: Record<string, unknown> };
type Guardar = (patch: Record<string, unknown>) => void;

/**
 * Una preferencia del widget: vive en sus ajustes (viajan con la cuenta) y, donde el widget no
 * tiene ajustes propios (escritorio, vistas sueltas), en este navegador.
 */
function usePreferencia<T>(
    clave: string, claveLocal: string, validar: (x: unknown) => T, widget?: Ajustes, onUpdateSettings?: Guardar,
): [T, (v: T) => void] {
    const delWidget = widget?.settings && clave in widget.settings ? widget.settings[clave] : undefined;
    const [valor, setValor] = React.useState<T>(() => {
        if (delWidget !== undefined) return validar(delWidget);
        if (typeof window !== "undefined") {
            try { return validar(localStorage.getItem(claveLocal)); } catch { /* sin acceso a storage */ }
        }
        return validar(undefined);
    });

    // Cambio llegado de fuera (otro aparato, el panel del widget).
    const huella = JSON.stringify(delWidget);
    React.useEffect(() => {
        if (delWidget !== undefined) setValor(validar(delWidget));
        // eslint-disable-next-line react-hooks/exhaustive-deps -- se compara por contenido
    }, [huella]);

    const cambiar = React.useCallback((nuevo: T) => {
        const v = validar(nuevo);
        setValor(v);
        if (onUpdateSettings) { onUpdateSettings({ [clave]: v }); return; }
        try { localStorage.setItem(claveLocal, typeof v === "string" ? v : JSON.stringify(v)); } catch { /* sin acceso a storage */ }
    }, [clave, claveLocal, validar, onUpdateSettings]);

    return [valor, cambiar];
}

export function useDisenoAstraura(widget?: Ajustes, onUpdateSettings?: Guardar): [EleccionDiseno, (e: EleccionDiseno) => void] {
    return usePreferencia("astrauraDiseno", "starseed.widget.astraura.diseno.v1", disenoValido, widget, onUpdateSettings);
}

export interface AparienciaAstraura {
    forma: EleccionForma;
    paleta: Registro;
    atajos: string[];
    elegirForma: (f: EleccionForma) => void;
    elegirPaleta: (p: Registro) => void;
    cambiarAtajos: (a: string[]) => void;
}

export function useAparienciaAstraura(widget?: Ajustes, onUpdateSettings?: Guardar): AparienciaAstraura {
    const [forma, elegirForma] = usePreferencia("astrauraForma", "starseed.widget.astraura.forma.v1", formaValida, widget, onUpdateSettings);
    const [paleta, elegirPaleta] = usePreferencia("astrauraPaleta", "starseed.widget.astraura.paleta.v1", paletaValida, widget, onUpdateSettings);
    const [atajos, cambiarAtajos] = usePreferencia("astrauraAtajos", "starseed.widget.astraura.atajos.v1", atajosValidos, widget, onUpdateSettings);
    return { forma, paleta, atajos, elegirForma, elegirPaleta, cambiarAtajos };
}
