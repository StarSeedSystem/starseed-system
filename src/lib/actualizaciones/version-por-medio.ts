import { esVersionMasNueva, esVersionSemver } from "@/lib/version/os-release";
import { leerVersionNativa, tauriGlobal, type FuenteVersion, type InfoNeuronaNativa, type TauriConApp } from "@/lib/nativa/info-neurona";

export type Medio = "web" | "pwa" | "escritorio" | "android" | "ios";

export interface EntornoDeteccion {
  tauriPresente?: boolean;
  plataforma?: "android" | "ios" | "desktop";
  modoStandalone?: boolean;
}

export function medioActual(env: EntornoDeteccion): Medio {
  if (env.tauriPresente) {
    switch (env.plataforma) {
      case "android":
        return "android";
      case "ios":
        return "ios";
      case "desktop":
        return "escritorio";
      default:
        return "escritorio";
    }
  }
  if (env.modoStandalone) {
    return "pwa";
  }
  return "web";
}

interface HayActualizacionParams {
  medio: Medio;
  instalada: string | null | undefined;
  publicada: string | null | undefined;
}

export function hayActualizacion({ medio, instalada, publicada }: HayActualizacionParams): boolean {
  if (!instalada || !publicada) return false;
  if (medio === "web" || medio === "pwa") {
    return instalada !== publicada;
  }
  if (!esVersionSemver(instalada) || !esVersionSemver(publicada)) return false;
  return esVersionMasNueva(publicada, instalada);
}

export function plataformaNativa(info: InfoNeuronaNativa | null, ua: string): "android" | "ios" | "desktop" {
  const p = info?.plataforma?.toLowerCase() ?? "";
  if (p === "android") return "android";
  if (p === "ios") return "ios";
  if (p) return "desktop";
  return /android/i.test(ua) ? "android" : /iphone|ipad/i.test(ua) ? "ios" : "desktop";
}

export interface Instalada {
  medio: Medio;
  version: string | null;
  fuente: FuenteVersion | "version.json" | null;
  info: InfoNeuronaNativa | null;
}

export async function leerInstalada(tauri: TauriConApp | null = tauriGlobal()): Promise<Instalada> {
  const win = typeof window !== "undefined" ? window : undefined;
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const ua = typeof nav?.userAgent === "string" ? nav.userAgent : "";
  if (tauri) {
    const leida = await leerVersionNativa(tauri).catch(() => null);
    const info = leida?.info ?? null;
    const medio = medioActual({ tauriPresente: true, plataforma: plataformaNativa(info, ua) });
    return { medio, version: leida?.version ?? null, fuente: leida?.fuente ?? null, info };
  }
  const modoStandalone =
    !!(win && typeof (win as unknown as { matchMedia?: (q: string) => { matches: boolean } }).matchMedia === "function" &&
      (win as unknown as { matchMedia: (q: string) => { matches: boolean } }).matchMedia("(display-mode: standalone)").matches);
  const medio = medioActual({ tauriPresente: false, modoStandalone });
  try {
    const res = await fetch("/version.json", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const version = typeof data?.build === "string" ? data.build : null;
      return { medio, version, fuente: version ? "version.json" : null, info: null };
    }
  } catch {
  }
  return { medio, version: null, fuente: null, info: null };
}