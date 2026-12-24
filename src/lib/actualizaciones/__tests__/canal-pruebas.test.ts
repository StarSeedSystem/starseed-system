/**
 * (ACT1108A) Canal de pruebas en la web: qué versión cuenta para cada app instalada y qué decide
 * `comprobarActualizacion` (escritorio y Android). Contrato: architecture/centro-versiones-1105.md §9.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  canalDe,
  canalPruebasDesdeApi,
  elegirPublicada,
  esVersionDePrueba,
  siguePruebas,
  etiquetaCanal,
  sanearApkPruebas,
  pruebaSinInstalador,
  sanearCanalPruebas,
  type CanalPruebas,
} from "../canal-pruebas";
import { compararVersiones, esVersionMasNueva } from "@/lib/version/os-release";

const APK = "https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/StarSeed-os-0.5.1-prueba.24.apk";
const SHA = "ab".repeat(32);
const manifiestoApk = { version: "0.5.1-prueba.24", versionCode: 5_000_002, apk: APK, sha256: SHA.toUpperCase(), bytes: 1234, notas: "Notas APK", pub_date: "x", canal: "pruebas" };
const pruebas: CanalPruebas = {
  version: "0.5.1-prueba.24",
  fecha: "2026-11-08",
  notas: "Notas escritorio",
  android: { version: "0.5.1-prueba.24", versionCode: 5_000_002, apk: APK, sha256: SHA, bytes: 1234, notas: "Notas APK" },
};
const oficial = { version: "v0.5.0", fecha: "2026-11-01", notas: "Oficial", apk: null };

describe("versiones del canal de pruebas", () => {
  it("se reconocen por «-prueba.» y la etiqueta lo dice", () => {
    expect(esVersionDePrueba("0.5.1-prueba.23")).toBe(true);
    expect(esVersionDePrueba("v0.5.1-prueba.23")).toBe(true);
    expect(esVersionDePrueba("0.5.1")).toBe(false);
    expect(esVersionDePrueba("0.6.0-beta.1")).toBe(false);
    expect(esVersionDePrueba(null)).toBe(false);
    expect(canalDe("0.5.1-prueba.23")).toBe("pruebas");
    expect(canalDe("0.5.0")).toBe("oficial");
    expect(etiquetaCanal("0.5.1-prueba.23")).toBe("Canal de pruebas · 0.5.1-prueba.23");
    expect(etiquetaCanal("0.5.0")).toBeNull();
  });

  it("comparar (semver, como el updater): 0.5.0 < 0.5.1-prueba.9 < 0.5.1-prueba.23 < 0.5.1", () => {
    const orden = ["0.5.0", "0.5.1-prueba.9", "0.5.1-prueba.23", "0.5.1-prueba.100", "0.5.1", "v0.5.2-prueba.1"];
    for (let i = 1; i < orden.length; i++) {
      expect(compararVersiones(orden[i], orden[i - 1]), `${orden[i]} > ${orden[i - 1]}`).toBe(1);
      expect(compararVersiones(orden[i - 1], orden[i])).toBe(-1);
    }
    expect(compararVersiones("0.5.1-prueba.23", "v0.5.1-prueba.23")).toBe(0);
    expect(compararVersiones("1.0.0-alpha", "1.0.0-alpha.1")).toBe(-1);
    expect(compararVersiones("1.0.0-alpha.beta", "1.0.0-alpha.1")).toBe(1);
    expect(compararVersiones("1.0.0+build.5", "1.0.0")).toBe(0);
    // Lo de antes sigue igual.
    expect(compararVersiones("v1.1", "1.0.9")).toBe(1);
    expect(compararVersiones("", "0.0.1")).toBe(-1);
    expect(esVersionMasNueva("0.5.1-prueba.23", "0.5.1")).toBe(false);
  });

  it("manifiesto del APK: solo de los Releases del repositorio y con SHA-256", () => {
    expect(sanearApkPruebas(manifiestoApk)).toEqual(pruebas.android);
    expect(sanearApkPruebas({ ...manifiestoApk, apk: "https://evil.example/x.apk" })).toBeNull();
    expect(sanearApkPruebas({ ...manifiestoApk, sha256: "nope" })).toBeNull();
    expect(sanearApkPruebas({ ...manifiestoApk, versionCode: 0 })).toBeNull();
    expect(sanearApkPruebas({ ...manifiestoApk, version: "build-x" })).toBeNull();
    expect(sanearApkPruebas([manifiestoApk])).toBeNull();
  });

  it("canal completo desde los manifiestos y desde /api/os/versiones", () => {
    const c = sanearCanalPruebas({ version: "0.5.1-prueba.24", pub_date: "2026-11-08T10:00:00Z", notes: "Notas escritorio", platforms: {} }, manifiestoApk);
    expect(c).toEqual(pruebas);
    expect(canalPruebasDesdeApi(c)).toEqual(pruebas);
    // Solo Android (el escritorio de esa prueba falló): vale igual.
    expect(sanearCanalPruebas(null, manifiestoApk)).toMatchObject({ version: null, android: { version: "0.5.1-prueba.24" }, notas: "Notas APK" });
    expect(sanearCanalPruebas([1, 2], null)).toBeNull();
    expect(canalPruebasDesdeApi(null)).toBeNull();
  });
});

describe("elegirPublicada", () => {
  it("una app oficial nunca ve el canal de pruebas", () => {
    const e = elegirPublicada({ medio: "escritorio", instalada: "0.5.0", oficial, pruebas });
    expect(e).toMatchObject({ version: "0.5.0", canal: "oficial" });
  });

  it("una app de pruebas ve su canal si es más nuevo (escritorio y Android)", () => {
    expect(elegirPublicada({ medio: "escritorio", instalada: "0.5.1-prueba.23", oficial, pruebas })).toEqual({
      version: "0.5.1-prueba.24",
      canal: "pruebas",
      fecha: "2026-11-08",
      notas: "Notas escritorio",
      apk: null,
    });
    expect(elegirPublicada({ medio: "android", instalada: "0.5.1-prueba.23", oficial, pruebas })).toEqual({
      version: "0.5.1-prueba.24",
      canal: "pruebas",
      fecha: "2026-11-08",
      notas: "Notas APK",
      apk: APK,
    });
  });

  it("…y la oficial gana cuando sale (0.5.1 > 0.5.1-prueba.N)", () => {
    const of = { version: "v0.5.1", fecha: "2026-12-01", notas: "Oficial 0.5.1", apk: "https://x/StarSeed-os-0.5.1.apk" };
    expect(elegirPublicada({ medio: "android", instalada: "0.5.1-prueba.23", oficial: of, pruebas })).toMatchObject({ version: "0.5.1", canal: "oficial", apk: of.apk });
  });

  it("sin lista oficial (sin red) la app de pruebas sigue viendo su canal", () => {
    expect(elegirPublicada({ medio: "escritorio", instalada: "0.5.1-prueba.23", oficial: null, pruebas }).version).toBe("0.5.1-prueba.24");
    expect(elegirPublicada({ medio: "escritorio", instalada: "0.5.1-prueba.23", oficial: null, pruebas: null }).version).toBeNull();
    // En Android, sin APK de pruebas, cuenta lo oficial.
    expect(elegirPublicada({ medio: "android", instalada: "0.5.1-prueba.23", oficial, pruebas: { ...pruebas, android: null } }).canal).toBe("oficial");
  });
});

// ─── comprobarActualizacion con el canal de pruebas (lo que usan la ventana y «Esta neurona») ───

const instalada = vi.hoisted(() => ({ medio: "escritorio" as "escritorio" | "android", version: "0.5.1-prueba.23", plataforma: null as string | null }));
const busqueda = vi.hoisted(() => ({ disponible: null as string | null, error: null as string | null }));

vi.mock("../version-por-medio", () => ({
  leerInstalada: async () => ({ medio: instalada.medio, version: instalada.version, fuente: "info_neurona", info: instalada.plataforma ? { plataforma: instalada.plataforma } : null }),
}));
vi.mock("@/lib/nativa/info-neurona", () => ({
  buscarActualizacionNativa: async () => busqueda.error ? { estado: "error", motivo: busqueda.error } : ({ estado: "ok", busqueda: { actual: instalada.version, disponible: busqueda.disponible, notas: "Del updater", fecha: "2026-11-08T10:00:00Z" } }),
}));
vi.mock("../ultima-comprobacion", () => ({ guardarUltimaComprobacion: () => undefined }));

const RELEASE_OFICIAL = {
  version: "v0.5.0",
  fecha: "2026-11-01",
  notas: "Oficial",
  url: "https://github.com/x",
  archivos: { os: { macos: [], windows: [], linux: [], android: [{ nombre: "StarSeed-os-0.5.0.apk", bytes: 10, href: "https://x/StarSeed-os-0.5.0.apk" }], ios: [] } },
};

describe("comprobarActualizacion · canal de pruebas", () => {
  const original = globalThis.fetch;
  beforeEach(() => {
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ versiones: [RELEASE_OFICIAL], canalPruebas: pruebas }) })) as unknown as typeof fetch;
  });
  afterEach(() => {
    globalThis.fetch = original;
    busqueda.disponible = null;
    busqueda.error = null;
    instalada.plataforma = null;
  });

  // (ACT1224A · 24-12) La .93 salió sin Mac: la Mac la ofrecía, bajaba la .92 y enseñaba el error del actualizador.
  describe("(ACT1224A) cada sistema solo ve una versión con su propio instalador", () => {
    const url = (n: string) => `https://github.com/StarSeedSystem/starseed-system/releases/download/canal-pruebas/${n}`;
    const manifiesto = {
      version: "0.5.1-prueba.24",
      pub_date: "2026-11-08T10:00:00Z",
      notes: "",
      platforms: {
        "darwin-aarch64": { signature: "s", url: url("StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz") },
        "darwin-aarch64-app": { signature: "s", url: url("StarSeed.OS_0.5.1-prueba.23_universal.app.tar.gz") },
        "windows-x86_64-nsis": { signature: "s", url: url("StarSeed.OS_0.5.1-prueba.24_x64-setup.exe") },
      },
    };
    const canal = sanearCanalPruebas(manifiesto, null)!;
    const responder = (versiones: unknown[]) => {
      globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ({ versiones, canalPruebas: canal }) })) as unknown as typeof fetch;
    };

    it("la versión de cada sistema sale del nombre del archivo y pasa por la API", () => {
      expect(canal.sistemas).toEqual({ macos: "0.5.1-prueba.23", windows: "0.5.1-prueba.24" });
      expect(canalPruebasDesdeApi(JSON.parse(JSON.stringify(canal)))).toEqual(canal);
      expect(pruebaSinInstalador(canal, "macos")).toBe("0.5.1-prueba.24");
      expect(pruebaSinInstalador(canal, "linux")).toBe("0.5.1-prueba.24");
      expect(pruebaSinInstalador(canal, "windows")).toBeNull();
      // Sin saber el sistema o con una respuesta anterior a ACT1224A, no se frena nada.
      expect(pruebaSinInstalador(canal, undefined)).toBeNull();
      expect(pruebaSinInstalador({ ...canal, sistemas: undefined }, "macos")).toBeNull();
    });

    it("la Mac sin instalador: «aún se está preparando», aunque el actualizador la anuncie y lo pida la persona", async () => {
      const { comprobarActualizacion } = await import("../comprobar");
      Object.assign(instalada, { medio: "escritorio", version: "0.5.1-prueba.23", plataforma: "macos" });
      busqueda.disponible = "0.5.1-prueba.24";
      responder([RELEASE_OFICIAL]);
      const r = await comprobarActualizacion({ forzar: true });
      expect(r?.decision).toMatchObject({ tipo: "preparando", version: "0.5.1-prueba.24" });
      expect(r?.publicada).toBe("0.5.1-prueba.24");
    });

    it("Windows, que sí lo tiene: ventana", async () => {
      const { comprobarActualizacion } = await import("../comprobar");
      Object.assign(instalada, { medio: "escritorio", version: "0.5.1-prueba.23", plataforma: "windows" });
      busqueda.disponible = "0.5.1-prueba.24";
      responder([RELEASE_OFICIAL]);
      expect((await comprobarActualizacion({ forzar: true }))?.decision).toMatchObject({ tipo: "ventana", version: "0.5.1-prueba.24" });
    });

    it("la Mac sin instalador de la prueba, con una oficial más nueva que la suya: se ofrece la oficial", async () => {
      const { comprobarActualizacion } = await import("../comprobar");
      Object.assign(instalada, { medio: "escritorio", version: "0.5.0-prueba.9", plataforma: "macos" });
      busqueda.disponible = "0.5.0";
      responder([RELEASE_OFICIAL]);
      const r = await comprobarActualizacion({ forzar: true });
      expect(r?.decision).toMatchObject({ tipo: "ventana", version: "0.5.0" });
      expect(r?.canal).toBe("oficial");
      // Si el actualizador insiste en la prueba sin instalador propio, no se abre la ventana con ella.
      busqueda.disponible = "0.5.1-prueba.24";
      expect((await comprobarActualizacion({ forzar: true }))?.decision.tipo).toBe("preparando");
    });

    it("la Mac ya tiene la última que hay para ella y la anunciada no es más nueva: al día", async () => {
      const { comprobarActualizacion } = await import("../comprobar");
      Object.assign(instalada, { medio: "escritorio", version: "0.5.1-prueba.24", plataforma: "macos" });
      responder([RELEASE_OFICIAL]);
      expect((await comprobarActualizacion({ forzar: true }))?.decision).toMatchObject({ tipo: "nada", motivo: "Al día: tienes la 0.5.1-prueba.24." });
    });

    it("sin saber qué sistema tiene cada paquete, el «no hay paquete» del actualizador tampoco es un error", async () => {
      const { comprobarActualizacion } = await import("../comprobar");
      Object.assign(instalada, { medio: "escritorio", version: "0.5.1-prueba.23" });
      busqueda.error = 'No se pudo comprobar actualizaciones: None of the fallback platforms `["darwin-aarch64-app", "darwin-aarch64"]` were found in the response `platforms` object';
      expect((await comprobarActualizacion({ forzar: true }))?.decision).toMatchObject({ tipo: "preparando", version: "0.5.1-prueba.24" });
    });
  });

  it("escritorio de pruebas: el updater ofrece la prueba siguiente → ventana del canal de pruebas", async () => {
    const { comprobarActualizacion } = await import("../comprobar");
    instalada.medio = "escritorio";
    instalada.version = "0.5.1-prueba.23";
    busqueda.disponible = "0.5.1-prueba.24";
    const r = await comprobarActualizacion({ forzar: true });
    expect(r?.decision).toEqual({ tipo: "ventana", version: "0.5.1-prueba.24", origen: "updater", apk: null });
    expect(r?.canal).toBe("pruebas");
  });

  it("Android de pruebas: ventana con el APK de latest-prueba-android.json", async () => {
    const { comprobarActualizacion } = await import("../comprobar");
    instalada.medio = "android";
    instalada.version = "0.5.1-prueba.23";
    const r = await comprobarActualizacion({ forzar: true });
    expect(r?.decision).toEqual({ tipo: "ventana", version: "0.5.1-prueba.24", origen: "lista", apk: APK });
    expect(r?.canal).toBe("pruebas");
    expect(r?.notas).toBe("Notas APK");
  });

  it("Android oficial (0.5.0): el canal de pruebas no existe para ella", async () => {
    const { comprobarActualizacion } = await import("../comprobar");
    instalada.medio = "android";
    instalada.version = "0.5.0";
    const r = await comprobarActualizacion({ forzar: true });
    expect(r?.decision.tipo).toBe("nada");
  });

  it("Android de pruebas al día con su canal: nada", async () => {
    const { comprobarActualizacion } = await import("../comprobar");
    instalada.medio = "android";
    instalada.version = "0.5.1-prueba.24";
    const r = await comprobarActualizacion({ forzar: true });
    expect(r?.decision.tipo).toBe("nada");
  });
});


// (CAN1115A) Una app oficial entra al canal de pruebas solo si su dueño lo activó, en ese aparato (Android).
describe("CAN1115A · optar por el canal de pruebas", () => {
  it("una app oficial que nunca activó el interruptor no ve una versión de prueba, por ningún camino", () => {
    for (const medio of ["android", "escritorio"]) {
      for (const opta of [undefined, false]) {
        const e = elegirPublicada({ medio, instalada: "0.5.0", oficial, pruebas, optaPruebas: opta });
        expect(e).toMatchObject({ version: "0.5.0", canal: "oficial" });
        expect(e.apk).not.toBe(APK);
      }
    }
    expect(siguePruebas("android", "0.5.0")).toBe(false);
    expect(siguePruebas("android", "0.5.0", false)).toBe(false);
  });

  it("con el interruptor, Android oficial ve la de pruebas si es más nueva (y su APK)", () => {
    expect(elegirPublicada({ medio: "android", instalada: "0.5.0", oficial, pruebas, optaPruebas: true })).toMatchObject({
      version: "0.5.1-prueba.24",
      canal: "pruebas",
      apk: APK,
    });
  });

  it("…y la oficial más nueva gana a la de pruebas", () => {
    const of = { version: "0.5.1", fecha: "2026-12-01", notas: "x", apk: "https://x/o.apk" };
    expect(elegirPublicada({ medio: "android", instalada: "0.5.0", oficial: of, pruebas, optaPruebas: true })).toMatchObject({ version: "0.5.1", canal: "oficial" });
  });

  it("en escritorio el interruptor no cambia nada (el updater lo decide Rust)", () => {
    expect(elegirPublicada({ medio: "escritorio", instalada: "0.5.0", oficial, pruebas, optaPruebas: true })).toMatchObject({ version: "0.5.0", canal: "oficial" });
  });

  it("apagarlo vuelve a lo oficial", () => {
    const base = { medio: "android", instalada: "0.5.0", oficial, pruebas };
    expect(elegirPublicada({ ...base, optaPruebas: true }).canal).toBe("pruebas");
    expect(elegirPublicada({ ...base, optaPruebas: false }).canal).toBe("oficial");
  });
});
