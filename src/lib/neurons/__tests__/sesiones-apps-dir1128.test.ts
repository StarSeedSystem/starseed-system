import { describe, expect, it } from "vitest";
import { aparatoDeSesion, sesionesConHistorial } from "../sesiones-apps";
import type { Neuron } from "@/lib/neurons/neurons";
import type { SesionAppLocal } from "../sesiones-apps";

describe("aparatoDeSesion — casa una sesión con el aparato físico más probable", () => {
  const ahora = 1_750_000_000_000;

  const neuronas: Neuron[] = [
    {
      id: "n-phone",
      name: "Maggadroid",
      kind: "mobile",
      capabilities: {
        platform: "Android",
        aparatos: {
          "sync-phone": {
            n: "Móvil de bolsillo",
            idUnico: "tel-02",
            color: "#46a758",
            huella: "huella-android-123",
            equipo: "Pixel 8",
            so: "Android",
            ts: ahora - 5_000,
            syncEstado: "activa",
          },
        },
      },
      permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
      online: true,
      isThisDevice: true,
    },
    {
      id: "n-tablet",
      name: "Tablet Estudio",
      kind: "tablet",
      capabilities: {
        platform: "Android",
        aparatos: {
          "sync-tablet": {
            n: "Tableta grande",
            idUnico: "tab-01",
            color: "#f59e0b",
            huella: "huella-android-456",
            equipo: "Galaxy Tab S9",
            so: "Android",
            ts: ahora - 10_000,
            syncEstado: "activa",
          },
        },
      },
      permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
      online: true,
    },
    {
      id: "n-linux",
      name: "Maggabox",
      kind: "desktop",
      capabilities: {
        platform: "Linux",
        aparatos: {
          "sync-linux": {
            n: "Caja Estudio",
            idUnico: "box-01",
            color: "#0091ff",
            huella: null,
            equipo: "Custom PC",
            so: "Linux",
            ts: ahora - 15_000,
            syncEstado: "activa",
          },
        },
      },
      permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
      online: true,
    },
  ];

  it("devuelve certeza 'segura' cuando la huella coincide exactamente", () => {
    const sesion: SesionAppLocal = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa de fondo",
      desde: ahora - 20_000,
      activa: true,
    };

    // Simular que la sesión viene con huella del mismo aparato
    const resultado = aparatoDeSesion(
      { ...sesion, huella: "huella-android-123" } as any,
      neuronas
    );

    expect(resultado.certeza).toBe("segura");
    expect(resultado.aparato?.idUnico).toBe("tel-02");
    expect(resultado.neurona?.id).toBe("n-phone");
    expect(resultado.motivo).toContain("huella");
  });

  it("devuelve certeza 'probable' cuando equipo y SO coinciden pero no hay huella", () => {
    const sesion: SesionAppLocal = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa de fondo",
      desde: ahora - 20_000,
      activa: true,
    };

    const resultado = aparatoDeSesion(
      { ...sesion, equipo: "Pixel 8", so: "Android" } as any,
      neuronas
    );

    expect(resultado.certeza).toBe("probable");
    expect(resultado.aparato?.idUnico).toBe("tel-02");
    expect(resultado.neurona?.id).toBe("n-phone");
    expect(resultado.motivo).toContain("equipo");
  });

  it("devuelve 'desconocida' cuando no hay suficiente información para distinguir", () => {
    const sesion: SesionAppLocal = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa de fondo",
      desde: ahora - 20_000,
      activa: true,
    };

    const resultado = aparatoDeSesion(sesion, neuronas);

    expect(resultado.certeza).toBe("desconocida");
    expect(resultado.aparato).toBeNull();
    expect(resultado.neurona).toBeNull();
    expect(resultado.motivo).toContain("información");
  });

  it("distingue dos Androids por huella aunque tengan mismo SO", () => {
    const sesion: SesionAppLocal = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa de fondo",
      desde: ahora - 20_000,
      activa: true,
    };

    const resultado = aparatoDeSesion(
      { ...sesion, huella: "huella-android-456" } as any,
      neuronas
    );

    expect(resultado.certeza).toBe("segura");
    expect(resultado.aparato?.idUnico).toBe("tab-01");
    expect(resultado.neurona?.id).toBe("n-tablet");
  });

  it("usa equipo para distinguir en desktop aunque no haya huella", () => {
    const sesion: SesionAppLocal = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa de fondo",
      desde: ahora - 20_000,
      activa: true,
    };

    const resultado = aparatoDeSesion(
      { ...sesion, equipo: "Custom PC", so: "Linux" } as any,
      neuronas
    );

    expect(resultado.certeza).toBe("probable");
    expect(resultado.aparato?.idUnico).toBe("box-01");
    expect(resultado.neurona?.id).toBe("n-linux");
  });
});

describe("sesionesConHistorial — incluye sesiones no activas vistas en 30 días", () => {
  const ahora = 1_750_000_000_000;
  const DIA_MS = 24 * 3_600_000;

  it("mantiene sesiones activas tal cual", () => {
    const filas: SesionAppLocal[] = [
      { appId: "audiomorphic", nombre: "Audiomorphic", origen: "Capa", desde: ahora - 10_000, activa: true },
      { appId: "omnifrecuencias", nombre: "Omnifrecuencias", origen: "Estación", desde: ahora - 5_000, activa: true },
    ];

    const resultado = sesionesConHistorial(filas, ahora);

    expect(resultado).toHaveLength(2);
    expect(resultado[0].activa).toBe(true);
    expect(resultado[1].activa).toBe(true);
    expect(resultado[0].ultimaVez).toBeUndefined();
  });

  it("incluye sesiones inactivas vistas hace menos de 30 días con 'ultimaVez'", () => {
    const filas: SesionAppLocal[] = [
      { appId: "audiomorphic", nombre: "Audiomorphic", origen: "Capa", desde: ahora - 5 * DIA_MS, activa: false },
      { appId: "otra-app", nombre: "Otra App", origen: "Test", desde: ahora - 15 * DIA_MS, activa: false },
    ];

    const resultado = sesionesConHistorial(filas, ahora);

    expect(resultado).toHaveLength(2);
    expect(resultado[0].activa).toBe(false);
    expect(resultado[0].ultimaVez).toBeDefined();
    expect(typeof resultado[0].ultimaVez).toBe("string");
    expect(resultado[0].ultimaVez).toContain("hace");
  });

  it("excluye sesiones inactivas vistas hace más de 30 días", () => {
    const filas: SesionAppLocal[] = [
      { appId: "audiomorphic", nombre: "Audiomorphic", origen: "Capa", desde: ahora - 5 * DIA_MS, activa: false },
      { appId: "app-vieja", nombre: "App Vieja", origen: "Test", desde: ahora - 35 * DIA_MS, activa: false },
    ];

    const resultado = sesionesConHistorial(filas, ahora);

    expect(resultado).toHaveLength(1);
    expect(resultado[0].appId).toBe("audiomorphic");
  });

  it("ordena: activas primero, luego por fecha descendente", () => {
    const filas: SesionAppLocal[] = [
      { appId: "a", nombre: "A", origen: "", desde: ahora - 20 * DIA_MS, activa: false },
      { appId: "b", nombre: "B", origen: "", desde: ahora - 10 * DIA_MS, activa: true },
      { appId: "c", nombre: "C", origen: "", desde: ahora - 5 * DIA_MS, activa: false },
      { appId: "d", nombre: "D", origen: "", desde: ahora - 2 * DIA_MS, activa: true },
    ];

    const resultado = sesionesConHistorial(filas, ahora);

    expect(resultado.map((r) => r.appId)).toEqual(["d", "b", "c", "a"]);
  });

  it("no duplica sesiones con mismo appId (mantiene la más reciente)", () => {
    const filas: SesionAppLocal[] = [
      { appId: "audiomorphic", nombre: "Audiomorphic", origen: "Capa", desde: ahora - 10 * DIA_MS, activa: false },
      { appId: "audiomorphic", nombre: "Audiomorphic", origen: "Capa", desde: ahora - 2 * DIA_MS, activa: true },
    ];

    const resultado = sesionesConHistorial(filas, ahora);

    expect(resultado).toHaveLength(1);
    expect(resultado[0].activa).toBe(true);
    expect(resultado[0].desde).toBe(ahora - 2 * DIA_MS);
  });
});