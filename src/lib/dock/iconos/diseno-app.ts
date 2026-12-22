/**
 * Diseño de icono para una APP del catálogo (EST1222B) — puro.
 *
 * Las apps del lanzador y de los escritorios siguen la misma plantilla que el dock, para que todo el OS
 * lleve un solo juego de iconos:
 *   · si el glifo de la app es uno de los que la plantilla diseña (Mensajes, Biblioteca…), usa ESE diseño;
 *   · si no, el de la familia que corresponde a su categoría; y si no hay, el «por defecto».
 * Una app con imagen propia (Nexus, Café…) conserva su imagen dentro de la forma de la plantilla.
 */

import type { DisenoIcono, PerfilIconos } from "./modelo";
import { disenoEfectivo } from "./modelo";

/** Un `iconKey` representativo por categoría del catálogo: su diseño es el de esa familia. */
const REPRESENTANTE: Readonly<Record<string, string>> = {
    starseed: "Compass",
    sistema: "Settings",
    media: "Radio",
    utilidad: "Wrench",
    creacion: "Sparkles",
};

export interface AppConIcono {
    id: string;
    category: string;
    iconUrl?: string;
    icon: unknown;
}

function claveDeGlifo(icono: unknown): string {
    const nombre = (icono as { displayName?: unknown } | null)?.displayName;
    return typeof nombre === "string" ? nombre : "";
}

export function disenoDeApp(app: AppConIcono, perfil: PerfilIconos | null | undefined): DisenoIcono | null {
    const plantilla = perfil?.plantilla;
    if (!plantilla || perfil?.soloDock) return null;
    const propia = claveDeGlifo(app.icon);
    const iconKey = propia && Object.prototype.hasOwnProperty.call(plantilla.disenos, propia) ? propia : REPRESENTANTE[app.category] ?? "";
    const d = disenoEfectivo({ id: app.id, iconKey }, perfil);
    if (!d || !app.iconUrl || !/^\/[^/\\]/.test(app.iconUrl)) return d;
    return { ...d, glifo: { tipo: "imagen", src: app.iconUrl }, escala: Math.min(0.9, d.escala + 0.1) };
}
