/**
 * twindesk/platform.ts — Detección de plataforma y metadatos de TwinDesk.
 * Módulo PURO (sin DOM, sin red): solo lógica de clasificación.
 */

export type TwinDeskPlatform = "macos" | "windows" | "linux" | "android" | "ios" | "web" | "tv" | "server";

export interface TwinDeskPlatformInfo {
  id: TwinDeskPlatform;
  label: string;
  download: { label: string; size: string; requirement: string; note: string } | null;
  canRunNative: boolean;
  description: string;
}

export const TWINDESK_PLATFORMS: readonly TwinDeskPlatformInfo[] = [
  {
    id: "macos",
    label: "macOS",
    download: {
      label: "para macOS (.dmg)",
      size: "~82 MB",
      requirement: "macOS 14.4 o posterior",
      note: "Sin firma de Apple: el Mac avisará la primera vez que lo abras.",
    },
    canRunNative: true,
    description: "Instala la app nativa. Concede permisos de Accesibilidad en Ajustes del Sistema → Privacidad y Seguridad → Accesibilidad.",
  },
  {
    id: "windows",
    label: "Windows",
    download: {
      label: "para Windows (.exe)",
      size: "~39 MB",
      requirement: "Windows 10 (2004) o posterior, 64 bits",
      note: "Windows puede mostrar un aviso al abrir el instalador.",
    },
    canRunNative: true,
    description: "Instala la app nativa. Funciona como servicio en segundo plano para compartir ratón/teclado.",
  },
  {
    id: "linux",
    label: "Linux",
    download: {
      label: "para tu distribución",
      size: "~64 MB",
      requirement: "Ubuntu 24.04, Debian 13, Fedora 40+ (64 bits)",
      note: "En Flatpak algunas funciones piden permisos extra o no funcionan.",
    },
    canRunNative: true,
    description: "Instala el paquete nativo (AppImage, .deb, .rpm) o usa Flatpak. Concede permisos de accesibilidad si tu escritorio lo pide.",
  },
  {
    id: "android",
    label: "Android",
    download: {
      label: "para Android (.apk)",
      size: "~64 MB",
      requirement: "Android 8 o posterior",
      note: "Android pedirá permiso para instalar app fuera de Play Store.",
    },
    canRunNative: true,
    description: "Instala el APK. Concede permisos de Accesibilidad y dibujo sobre otras apps. El teléfono puede ser pantalla secundaria o cámara.",
  },
  {
    id: "ios",
    label: "iOS / iPadOS",
    download: null,
    canRunNative: false,
    description: "No hay app nativa en la App Store. Usa TwinDesk Web: abre twindesk.local en Safari. Funciona como pantalla secundaria y cámara.",
  },
  {
    id: "web",
    label: "Navegador (Web)",
    download: null,
    canRunNative: false,
    description: "TwinDesk Web funciona en cualquier navegador moderno. Sirve para controlar desde dispositivos donde no quepa la app completa (TV, servidor sin interfaz, iOS).",
  },
  {
    id: "tv",
    label: "Smart TV",
    download: null,
    canRunNative: false,
    description: "No hay app para TV. Usa TwinDesk Web desde el navegador de la TV o controla la TV desde otro dispositivo tuyo con la app nativa.",
  },
  {
    id: "server",
    label: "Servidor sin interfaz",
    download: null,
    canRunNative: false,
    description: "Instala TwinDesk en un dispositivo con interfaz (portátil, teléfono) y accede al servidor vía TwinDesk Web o la app nativa desde ahí.",
  },
] as const;

export const TWINDESK_RELEASES_URL = "https://github.com/InukaAsith/TwinDesk/releases/latest";
export const TWINDESK_WEB_URL = "http://twindesk.local";

/** Detecta la plataforma actual a partir del userAgent y capacidades del navegador. */
export function detectTwinDeskPlatform(ua: string, hasTouch: boolean, hasFinePointer: boolean): TwinDeskPlatform {
  const u = ua.toLowerCase();
  let platform: TwinDeskPlatform = "web";

  if (/smart-?tv|tizen|web0s|webos|android ?tv|cros|chrome ?os/.test(u)) platform = "tv";
  else if (u.includes("android")) platform = "android";
  else if (/iphone|ipad|^ios/.test(u)) platform = "ios";
  else if (u.includes("windows")) platform = "windows";
  else if (/mac ?os|macintosh/.test(u)) platform = "macos";
  else if (u.includes("linux")) platform = "linux";

  // Heurística para servidor sin interfaz (headless): sin touch, sin puntero fino
  if (platform !== "tv" && !hasTouch && !hasFinePointer) {
    platform = "server";
  }

  return platform;
}

/** Devuelve la info de plataforma para un ID dado. */
export function getPlatformInfo(id: TwinDeskPlatform): TwinDeskPlatformInfo | undefined {
  return TWINDESK_PLATFORMS.find((p) => p.id === id);
}

/** Devuelve las plataformas que pueden ejecutar la app nativa. */
export function getNativePlatforms(): readonly TwinDeskPlatformInfo[] {
  return TWINDESK_PLATFORMS.filter((p) => p.canRunNative);
}

/** Devuelve las plataformas que requieren TwinDesk Web. */
export function getWebOnlyPlatforms(): readonly TwinDeskPlatformInfo[] {
  return TWINDESK_PLATFORMS.filter((p) => !p.canRunNative);
}