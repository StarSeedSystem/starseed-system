import { describe, it, expect } from "vitest";
import { medioActual, hayActualizacion, plataformaNativa } from "../version-por-medio";

describe("medioActual", () => {
  it("detecta web cuando no hay Tauri ni standalone", () => {
    expect(medioActual({})).toBe("web");
    expect(medioActual({ tauriPresente: false, modoStandalone: false })).toBe("web");
  });

  it("detecta pwa en modo standalone sin Tauri", () => {
    expect(medioActual({ tauriPresente: false, modoStandalone: true })).toBe("pwa");
  });

  it("detecta escritorio con Tauri desktop", () => {
    expect(medioActual({ tauriPresente: true, plataforma: "desktop" })).toBe("escritorio");
  });

  it("detecta android con Tauri android", () => {
    expect(medioActual({ tauriPresente: true, plataforma: "android" })).toBe("android");
  });

  it("detecta ios con Tauri ios", () => {
    expect(medioActual({ tauriPresente: true, plataforma: "ios" })).toBe("ios");
  });

  it("prioriza Tauri sobre standalone", () => {
    expect(medioActual({ tauriPresente: true, plataforma: "desktop", modoStandalone: true })).toBe("escritorio");
  });

  it("por defecto es escritorio si Tauri presente sin plataforma", () => {
    expect(medioActual({ tauriPresente: true })).toBe("escritorio");
  });

  it("desconocido en plataforma cae a escritorio", () => {
    expect(medioActual({ tauriPresente: true, plataforma: "desconocido" as unknown as "desktop" })).toBe("escritorio");
  });
});

describe("plataformaNativa", () => {
  it("detecta android desde info_neurona", () => {
    const info = { app_version: "0.5.0", app_nombre: "StarSeed OS", identificador: "app.starseed.os", sistema: "os", plataforma: "android", so_version: null, arquitectura: "arm64", equipo: null, modelo: null, tauri_version: "2.11.1", escritorio: false, actualizador: true };
    expect(plataformaNativa(info, "")).toBe("android");
  });

  it("detecta ios desde info_neurona", () => {
    const info = { app_version: "0.5.0", app_nombre: "StarSeed OS", identificador: "app.starseed.os", sistema: "os", plataforma: "ios", so_version: null, arquitectura: "arm64", equipo: null, modelo: null, tauri_version: "2.11.1", escritorio: false, actualizador: true };
    expect(plataformaNativa(info, "")).toBe("ios");
  });

  it("detecta desktop desde info_neurona", () => {
    const info = { app_version: "0.5.0", app_nombre: "StarSeed OS", identificador: "app.starseed.os", sistema: "os", plataforma: "macos", so_version: null, arquitectura: "arm64", equipo: null, modelo: null, tauri_version: "2.11.1", escritorio: true, actualizador: true };
    expect(plataformaNativa(info, "")).toBe("desktop");
  });

  it("detecta android desde User-Agent sin info", () => {
    expect(plataformaNativa(null, "Mozilla/5.0 (Linux; Android 10; SM-G973F)")).toBe("android");
  });

  it("detecta ios desde User-Agent sin info", () => {
    expect(plataformaNativa(null, "Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X)")).toBe("ios");
    expect(plataformaNativa(null, "Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)")).toBe("ios");
  });

  it("por defecto detecta desktop sin info ni UA android/ios", () => {
    expect(plataformaNativa(null, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("desktop");
  });

  it("info_neurona tiene prioridad sobre User-Agent", () => {
    const info = { app_version: "0.5.0", app_nombre: "StarSeed OS", identificador: "app.starseed.os", sistema: "os", plataforma: "macos", so_version: null, arquitectura: "arm64", equipo: null, modelo: null, tauri_version: "2.11.1", escritorio: false, actualizador: true };
    expect(plataformaNativa(info, "Mozilla/5.0 (Linux; Android 10)")).toBe("desktop");
  });
});

describe("hayActualizacion", () => {
  it("devuelve false sin datos", () => {
    expect(hayActualizacion({ medio: "escritorio", instalada: null, publicada: "0.3.1" })).toBe(false);
    expect(hayActualizacion({ medio: "web", instalada: "abc", publicada: null })).toBe(false);
    expect(hayActualizacion({ medio: "web", instalada: undefined, publicada: "sha1" })).toBe(false);
    expect(hayActualizacion({ medio: "escritorio", instalada: "0.3.0", publicada: undefined })).toBe(false);
  });

  it("para web/pwa compara por igualdad de sha/build", () => {
    expect(hayActualizacion({ medio: "web", instalada: "sha1", publicada: "sha1" })).toBe(false);
    expect(hayActualizacion({ medio: "web", instalada: "sha1", publicada: "sha2" })).toBe(true);
    expect(hayActualizacion({ medio: "pwa", instalada: "2026.10.09", publicada: "2026.10.10" })).toBe(true);
    expect(hayActualizacion({ medio: "pwa", instalada: "build-123", publicada: "build-123" })).toBe(false);
  });

  it("para nativos usa esVersionMasNueva", () => {
    expect(hayActualizacion({ medio: "escritorio", instalada: "0.3.0", publicada: "0.3.0" })).toBe(false);
    expect(hayActualizacion({ medio: "android", instalada: "0.3.0", publicada: "0.3.1" })).toBe(true);
    expect(hayActualizacion({ medio: "ios", instalada: "0.3.1", publicada: "0.3.0" })).toBe(false);
  });

  it("para nativos tolera prefijo 'v' y longitudes distintas", () => {
    expect(hayActualizacion({ medio: "escritorio", instalada: "v0.3.0", publicada: "0.3.0" })).toBe(false);
    expect(hayActualizacion({ medio: "escritorio", instalada: "0.3.0", publicada: "v0.3.1" })).toBe(true);
    expect(hayActualizacion({ medio: "android", instalada: "1.0", publicada: "1.0.0" })).toBe(false);
    expect(hayActualizacion({ medio: "android", instalada: "1.0.0", publicada: "1.1" })).toBe(true);
  });

  it("para nativos con basura no lanza y NO compara (VER1107B: antes «abc» contaba como 0 y todo era más nuevo)", () => {
    expect(() => hayActualizacion({ medio: "escritorio", instalada: "abc", publicada: "1.0.0" })).not.toThrow();
    expect(hayActualizacion({ medio: "escritorio", instalada: "abc", publicada: "1.0.0" })).toBe(false);
    expect(hayActualizacion({ medio: "escritorio", instalada: "mvq6sg7z-kt91hk", publicada: "0.5.0" })).toBe(false);
    expect(hayActualizacion({ medio: "escritorio", instalada: "1.0.0", publicada: "xyz" })).toBe(false);
  });
});