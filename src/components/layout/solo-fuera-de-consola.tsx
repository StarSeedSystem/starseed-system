"use client";

/**
 * `<SoloFueraDeConsola>` — cromo del OS que NO se monta en las rutas de consola.
 * ---------------------------------------------------------------------------
 * Genesis (`/genesis`; la vieja `/mando` redirige) es una herramienta de trabajo que se abre mientras
 * los agentes escriben. En una máquina de 8 GB, cada fondo WebGL, cada host de
 * ventanas y cada overlay le quita sitio a un agente: hemos visto la Mac bajar a
 * 650 MB libres y provocar parones de siete minutos en tareas que iban bien.
 *
 * Esto no oculta con CSS: devuelve `null`, así que los componentes ni se montan y
 * no hay efectos, timers, WebGL ni suscripciones corriendo detrás.
 *
 * Los PROVEEDORES de contexto nunca se envuelven aquí —los hijos los necesitan—:
 * solo el cromo visual.
 */

import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { MARCO_SALVA } from "@/lib/salvapantallas/config";

/** Dentro del salvapantallas (SAL1224) una app se ve sola, sin dock, orbes ni ventanas de arranque. */
function useEnSalvapantallas(): boolean {
    const [dentro, setDentro] = useState(false);
    useEffect(() => setDentro(window.name === MARCO_SALVA && window.self !== window.top), []);
    return dentro;
}

/** Rutas que son consola de trabajo, no escaparate (sin fondos, hosts ni overlays). */
export const RUTAS_CONSOLA = ["/genesis", "/metagenesis", "/mando", "/voces"];

/**
 * Rutas MÍNIMAS (2026-09-05): además de lo anterior, sin dock, sin bordes Trinity, sin guía
 * ni ventanas de arranque. Solo la página y la orbe. El Estudio de Voces se usa para PROBAR la
 * voz neuronal en una Mac de 8 GB donde cada capa del OS compite con el modelo por la memoria.
 */
export const RUTAS_MINIMAS = ["/voces"];

/**
 * Rutas de PORTADA (INT1222): la primera pantalla de quien aún no tiene StarSeed OS, a menudo dentro del
 * navegador reducido con el que su sistema abre el Wi-Fi gratuito. Sin dock, orbes ni ventanas del OS: solo la
 * página y la guía de introducción, que se pide desde ella.
 */
export const RUTAS_PORTADA = ["/internet"];

export function esRutaPortada(ruta: string | null): boolean {
    return Boolean(ruta && RUTAS_PORTADA.includes(ruta));
}

export function esRutaConsola(ruta: string | null): boolean {
    return Boolean(ruta && RUTAS_CONSOLA.some((r) => ruta.startsWith(r)));
}

export function esRutaMinima(ruta: string | null): boolean {
    return Boolean(ruta && RUTAS_MINIMAS.some((r) => ruta.startsWith(r)));
}

export function SoloFueraDeConsola({ children }: { children: ReactNode }) {
    const ruta = usePathname();
    if (esRutaConsola(ruta) || esRutaPortada(ruta)) return null;
    return <>{children}</>;
}

/** Cromo que tampoco se monta en las rutas mínimas (dock, Trinity, guía, ventanas de arranque). */
export function SoloFueraDeMinima({ children, tambienEnPortada = false }: { children: ReactNode; tambienEnPortada?: boolean }) {
    const ruta = usePathname();
    const enSalva = useEnSalvapantallas();
    if (enSalva || esRutaMinima(ruta) || (esRutaPortada(ruta) && !tambienEnPortada)) return null;
    return <>{children}</>;
}

/** Los orbes: siguen en las rutas de consola y mínimas, pero en la portada no. */
export function SoloFueraDePortada({ children }: { children: ReactNode }) {
    const ruta = usePathname();
    const enSalva = useEnSalvapantallas();
    if (enSalva || esRutaPortada(ruta)) return null;
    return <>{children}</>;
}
