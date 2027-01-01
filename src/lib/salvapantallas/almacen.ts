"use client";
/** Almacén del salvapantallas (SAL1224): localStorage + evento. Viaja con la cuenta por settings-sync. */
import { useSyncExternalStore } from "react";
import { thisDeviceId } from "@/lib/neurons/neurons";
import { borrarArchivo } from "./archivos";
import {
    CLAVE_SALVA, EVENTO_SALVA_CONFIG, EVENTO_SALVA_VER, mezclarDiseno, resolverSalva, sanearAlmacen, sanearTiempos,
    type AlmacenSalva, type ParcheDiseno, type SalvaResuelta, type TiemposPantalla,
} from "./config";

let crudo: string | null | undefined;
let resuelta: SalvaResuelta | null = null;

const leerCrudo = (): string | null => { try { return window.localStorage.getItem(CLAVE_SALVA); } catch { return null; } };

export function leerSalva(): SalvaResuelta {
    const c = leerCrudo();
    if (!resuelta || c !== crudo) {
        crudo = c;
        resuelta = resolverSalva(sanearAlmacen(c), thisDeviceId());
    }
    return resuelta;
}

/** Archivos de este aparato nombrados en el almacén. */
const archivosDe = (a: AlmacenSalva): string[] =>
    [a.diseno, ...Object.values(a.neuronas).map((n) => n.diseno)]
        .flatMap((d) => (d ? [d.video.medio, d.programa.medio, ...d.fotos.medios] : []))
        .flatMap((m) => (m?.clase === "archivo" ? [m.valor] : []));

function guardar(cambio: (a: AlmacenSalva, id: string) => AlmacenSalva): void {
    try {
        const id = thisDeviceId();
        if (!id) return;
        const antes = sanearAlmacen(leerCrudo()), nuevo = cambio(antes, id);
        window.localStorage.setItem(CLAVE_SALVA, JSON.stringify(nuevo));
        window.dispatchEvent(new Event(EVENTO_SALVA_CONFIG));
        // Lo que ya no usa ningún diseño deja de ocupar sitio.
        const siguen = new Set(archivosDe(nuevo));
        for (const v of archivosDe(antes)) if (!siguen.has(v)) borrarArchivo(v);
    } catch { /* sin almacén: se queda como estaba */ }
}

export function cambiarTiempos(parche: Partial<TiemposPantalla>): void {
    guardar((a, id) => ({
        ...a,
        neuronas: { ...a.neuronas, [id]: { ...a.neuronas[id], tiempos: sanearTiempos({ ...resolverSalva(a, id).tiempos, ...parche }) } },
    }));
}

/** Cambia el diseño de esta neurona si tiene uno propio; si no, el de la cuenta. */
export function cambiarDiseno(parche: ParcheDiseno): void {
    guardar((a, id) => {
        const { diseno, propio } = resolverSalva(a, id);
        const nuevo = mezclarDiseno(diseno, parche);
        return propio ? { ...a, neuronas: { ...a.neuronas, [id]: { ...a.neuronas[id], diseno: nuevo } } } : { ...a, diseno: nuevo };
    });
}

export function usarDisenoPropio(si: boolean): void {
    guardar((a, id) => {
        const { diseno: _quitado, ...resto } = a.neuronas[id] ?? {};
        return { ...a, neuronas: { ...a.neuronas, [id]: si ? { ...resto, diseno: resolverSalva(a, id).diseno } : resto } };
    });
}

export function verSalvapantallas(): void {
    window.dispatchEvent(new Event(EVENTO_SALVA_VER));
}

function suscribir(avisar: () => void): () => void {
    const otra = (e: StorageEvent) => { if (e.key === CLAVE_SALVA || e.key === null) avisar(); };
    window.addEventListener(EVENTO_SALVA_CONFIG, avisar);
    window.addEventListener("storage", otra);
    return () => { window.removeEventListener(EVENTO_SALVA_CONFIG, avisar); window.removeEventListener("storage", otra); };
}

const SERVIDOR = resolverSalva(sanearAlmacen(null), "");
export function useSalva(): SalvaResuelta {
    return useSyncExternalStore(suscribir, leerSalva, () => SERVIDOR);
}
