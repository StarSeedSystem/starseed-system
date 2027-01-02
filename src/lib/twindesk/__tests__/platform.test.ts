/**
 * Tests de detección de plataforma TwinDesk (puro, sin DOM).
 */
import { describe, expect, it } from "vitest";
import {
  detectTwinDeskPlatform,
  getPlatformInfo,
  getNativePlatforms,
  getWebOnlyPlatforms,
  TWINDESK_PLATFORMS,
  TWINDESK_RELEASES_URL,
  TWINDESK_WEB_URL,
  type TwinDeskPlatform,
} from "@/lib/twindesk/platform";

describe("TwinDesk platform detection", () => {
  it("detecta macOS desde userAgent", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", true, true)).toBe("macos");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Mac OS X 14.4)", false, true)).toBe("macos");
  });

  it("detecta Windows desde userAgent", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", true, true)).toBe("windows");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Windows NT 11.0)", false, true)).toBe("windows");
  });

  it("detecta Linux desde userAgent", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (X11; Linux x86_64)", true, true)).toBe("linux");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Linux; Ubuntu 24.04)", false, true)).toBe("linux");
  });

  it("detecta Android desde userAgent", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36", true, false)).toBe("android");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Linux; Android 10; SM-G973F) AppleWebKit/537.36", true, false)).toBe("android");
  });

  it("detecta iOS/iPadOS desde userAgent", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", true, false)).toBe("ios");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)", true, false)).toBe("ios");
  });

  it("detecta Smart TV (Tizen, webOS, Android TV, ChromeOS)", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (SMART-TV; Tizen 5.0)", true, false)).toBe("tv");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (WebOS; Linux)", false, true)).toBe("tv");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Linux; Android TV 10)", true, false)).toBe("tv");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (CrOS; ChromeOS)", false, true)).toBe("tv");
  });

  it("detecta servidor headless (sin touch, sin puntero fino)", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (X11; Linux x86_64)", false, false)).toBe("server");
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Windows NT 10.0)", false, false)).toBe("server");
  });

  it("no clasifica como server si es TV", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (SMART-TV; Tizen 5.0)", false, false)).toBe("tv");
  });

  it("por defecto cae en web para userAgents desconocidos con touch/puntero", () => {
    expect(detectTwinDeskPlatform("Mozilla/5.0 (Unknown)", true, true)).toBe("web");
  });
});

describe("TwinDesk platform metadata", () => {
  it("tiene 8 plataformas definidas", () => {
    expect(TWINDESK_PLATFORMS).toHaveLength(8);
  });

  it("4 plataformas corren nativo (macOS, Windows, Linux, Android)", () => {
    const native = getNativePlatforms();
    expect(native).toHaveLength(4);
    expect(native.map((p) => p.id)).toEqual(["macos", "windows", "linux", "android"]);
    native.forEach((p) => expect(p.canRunNative).toBe(true));
    native.forEach((p) => expect(p.download).not.toBeNull());
  });

  it("4 plataformas requieren TwinDesk Web (iOS, web, TV, server)", () => {
    const webOnly = getWebOnlyPlatforms();
    expect(webOnly).toHaveLength(4);
    expect(webOnly.map((p) => p.id)).toEqual(["ios", "web", "tv", "server"]);
    webOnly.forEach((p) => expect(p.canRunNative).toBe(false));
    webOnly.forEach((p) => expect(p.download).toBeNull());
  });

  it("getPlatformInfo devuelve la info correcta para cada ID", () => {
    const macos = getPlatformInfo("macos");
    expect(macos).toBeDefined();
    expect(macos?.label).toBe("macOS");
    expect(macos?.download?.label).toBe("para macOS (.dmg)");
    expect(macos?.canRunNative).toBe(true);

    const ios = getPlatformInfo("ios");
    expect(ios).toBeDefined();
    expect(ios?.label).toBe("iOS / iPadOS");
    expect(ios?.download).toBeNull();
    expect(ios?.canRunNative).toBe(false);
  });

  it("getPlatformInfo devuelve undefined para ID inexistente", () => {
    expect(getPlatformInfo("inexistente" as TwinDeskPlatform)).toBeUndefined();
  });

  it("URLs oficiales son correctas", () => {
    expect(TWINDESK_RELEASES_URL).toBe("https://github.com/InukaAsith/TwinDesk/releases/latest");
    expect(TWINDESK_WEB_URL).toBe("http://twindesk.local");
  });
});

describe("TwinDesk platform info completeness", () => {
  it("cada plataforma nativa tiene descarga con label, size, requirement, note", () => {
    for (const p of getNativePlatforms()) {
      expect(p.download).not.toBeNull();
      expect(p.download!.label).toBeTruthy();
      expect(p.download!.size).toBeTruthy();
      expect(p.download!.requirement).toBeTruthy();
      expect(p.download!.note).toBeTruthy();
    }
  });

  it("cada plataforma tiene description no vacía", () => {
    for (const p of TWINDESK_PLATFORMS) {
      expect(p.description).toBeTruthy();
      expect(p.label).toBeTruthy();
    }
  });
});