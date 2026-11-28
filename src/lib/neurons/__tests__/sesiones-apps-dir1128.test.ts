import { describe, expect, it } from "vitest";
import {
  aparatoDeSesion,
  sesionesConHistorial,
} from "../sesiones-apps";
import type { Neuron } from "@/lib/neurons/neurons";
import type { AparatoDeNeurona } from "@/lib/neurons/aparatos-de-neurona";

describe("CER1128D · aparatoDeSesion: casa sesión de app con aparato físico", () => {
  const ahora = 1_750_000_000_000;

  const neuronasConAparatos: Neuron[] = [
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
            huella: "fp-android-123",
            equipo: "Pixel 8",
            so: "Android 14",
            ts: ahora - 5_000,
            desde: ahora - 86_400_000,
          },
        },
      },
      permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
      online: true,
      isThisDevice: true,
    },
    {
      id: "n-tablet",
      name: "Maggatab",
      kind: "tablet",
      capabilities: {
        platform: "Android",
        aparatos: {
          "sync-tablet": {
            n: "Tableta salón",
            idUnico: "tab-01",
            color: "#f59e0b",
            huella: "fp-android-456",
            equipo: "Galaxy Tab S9",
            so: "Android 14",
            ts: ahora - 10_000,
            desde: ahora - 172_800_000,
          },
        },
      },
      permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
      online: true,
    },
    {
      id: "n-mac",
      name: "Maggabook",
      kind: "laptop",
      capabilities: {
        platform: "macOS",
        aparatos: {
          "sync-mac": {
            n: "MacBook Pro",
            idUnico: "mac-01",
            color: "#8b5cf6",
            huella: "fp-macos-789",
            equipo: "MacBook Pro 14 M3",
            so: "macOS 14.6",
            ts: ahora - 3_000,
            desde: ahora - 259_200_000,
          },
        },
      },
      permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
      online: true,
    },
  ];

  it("devuelve aparato con certeza 'segura' cuando la huella coincide exactamente", () => {
    const sesion = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa visual",
      desde: ahora - 1000,
      activa: true,
      huella: "fp-android-123",
    };
    const res = aparatoDeSesion(sesion, neuronasConAparatos);
    expect(res.aparato).not.toBeNull();
    expect(res.aparato?.idUnico).toBe("tel-02");
    expect(res.neurona).not.toBeNull();
    expect(res.neurona?.id).toBe("n-phone");
    expect(res.certeza).toBe("segura");
    expect(res.motivo).toContain("huella");
  });

  it("devuelve aparato con certeza 'probable' cuando no hay huella pero equipo+SO coinciden", () => {
    const sesion = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa visual",
      desde: ahora - 1000,
      activa: true,
      equipo: "Pixel 8",
      so: "Android 14",
    };
    const res = aparatoDeSesion(sesion, neuronasConAparatos);
    expect(res.aparato).not.toBeNull();
    expect(res.aparato?.idUnico).toBe("tel-02");
    expect(res.certeza).toBe("probable");
    expect(res.motivo).toContain("equipo");
  });

  it("devuelve aparato con certeza 'probable' cuando solo SO coincide (móvil) y no hay huella ni equipo", () => {
    const sesion = {
      appId: "audiomorphic",
      nombre: "Audiomorphic",
      origen: "Capa visual",
      desde: ahora - 1000,
      activa: true,
      so: "Android",
    };
    const res = aparatoDeSesion(sesion, neuronasConAparatos);
    expect(res.aparato).not.toBeNull();
    expect(res.certeza).toBe("probable");
    expect(res.motivo).toContain("sistema");
  });

  it("devuelve null con certeza 'desconocida' cuando no hay neuronas", () => {
    const sesion = { appId: "audiomorphic", nombre: "Audiomorphic", desde: ahora, activa: true };
    const res = aparatoDeSesion(sesion, []);
    expect(res.aparato).toBeNull();
    expect(res.neurona).toBeNull();
    expect(res.certeza).toBe("desconocida");
    expect(res.motivo).toContain("neuronas");
  });

  it("devuelve null con certeza 'desconocida' cuando hay neuronas pero ninguna con aparatos", () => {
    const neuronasSinAparatos: Neuron[] = [
      {
        id: "n-1",
        name: "Solo",
        kind: "desktop",
        capabilities: { platform: "Linux" },
        permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
        online: true,
      },
    ];
    const sesion = { appId: "audiomorphic", nombre: "Audiomorphic", desde: ahora, activa: true };
    const res = aparatoDeSesion(sesion, neuronasSinAparatos);
    expect(res.aparato).toBeNull();
    expect(res.certeza).toBe("desconocida");
  });

  it("prefiere el aparato con huella sobre uno solo con equipo+SO cuando ambos podrían encajar", () => {
    const neuronas: Neuron[] = [
      {
        id: "n-1",
        name: "Neurona 1",
        kind: "mobile",
        capabilities: {
          platform: "Android",
          aparatos: {
            "sync-1": { n: "A", idUnico: "a-01", equipo: "Pixel 8", so: "Android 14", ts: ahora, desde: ahora },
          },
        },
        permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
        online: true,
      },
      {
        id: "n-2",
        name: "Neurona 2",
        kind: "mobile",
        capabilities: {
          platform: "Android",
          aparatos: {
            "sync-2": { n: "B", idUnico: "b-01", huella: "fp-match", equipo: "Pixel 8", so: "Android 14", ts: ahora, desde: ahora },
          },
        },
        permissions: { compute: true, storage: true, sync: true, agent: true, senses: true, wake: true },
        online: true,
      },
    ];
    const sesion = { appId: "a", nombre: "A", desde: ahora, activa: true, huella: "fp-match" };
    const res = aparatoDeSesion(sesion, neuronas);
    expect(res.aparato?.idUnico).toBe("b-01");
    expect(res.certeza).toBe("segura");
  });
});

describe("CER1128D · sesionesConHistorial: incluye sesiones vistas en 30 días", () => {
  const ahora = 1_750_000_000_000;
  const DIA = 24 * 3_600_000;
  const VENTANA_30 = 30 * DIA;

  it("incluye sesión inactiva dentro de 30 días aunque no haya históricoreciente", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 1000, activa: true },
      { appId: "b", nombre: "App B", origen: "o", desde: ahora - 23 * DIA, activa: false },
    ];
    const res = sesionesConHistorial(filas, ahora);
    expect(res).toHaveLength(2);
    expect(res[0].appId).toBe("a");
    expect(res[0].activa).toBe(true);
    expect(res[1].appId).toBe("b");
    expect(res[1].activa).toBe(false);
    expect(res[1].ultimaVez).toContain("día");
  });

  it("incluye sesión inactiva vista hace 5 días marcada con 'última vez'", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 1000, activa: true },
      { appId: "b", nombre: "App B", origen: "o", desde: ahora - 5 * DIA, activa: false },
    ];
    const res = sesionesConHistorial(filas, ahora);
    expect(res).toHaveLength(2);
    const b = res.find((x) => x.appId === "b");
    expect(b).toBeDefined();
    expect(b?.activa).toBe(false);
    expect(b?.ultimaVez).toContain("día");
  });

  it("incluye sesión inactiva vista hace 2 horas marcada con 'hace X horas'", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 1000, activa: true },
      { appId: "b", nombre: "App B", origen: "o", desde: ahora - 2 * 3_600_000, activa: false },
    ];
    const res = sesionesConHistorial(filas, ahora);
    const b = res.find((x) => x.appId === "b");
    expect(b?.ultimaVez).toContain("hora");
  });

  it("incluye sesión inactiva vista hace 30 minutos marcada con 'hace X min'", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 1000, activa: true },
      { appId: "b", nombre: "App B", origen: "o", desde: ahora - 30 * 60_000, activa: false },
    ];
    const res = sesionesConHistorial(filas, ahora);
    const b = res.find((x) => x.appId === "b");
    expect(b?.ultimaVez).toContain("min");
  });

  it("EXCLUYE sesión inactiva vista hace 31 días (fuera de ventana)", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 1000, activa: true },
      { appId: "b", nombre: "App B", origen: "o", desde: ahora - 31 * DIA, activa: false },
    ];
    const res = sesionesConHistorial(filas, ahora);
    expect(res).toHaveLength(1);
    expect(res[0].appId).toBe("a");
  });

  it("ordena: activas primero (más reciente primero), luego inactivas (más reciente primero)", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 5_000, activa: true },
      { appId: "b", nombre: "App B", origen: "o", desde: ahora - 1_000, activa: true },
      { appId: "c", nombre: "App C", origen: "o", desde: ahora - 2 * DIA, activa: false },
      { appId: "d", nombre: "App D", origen: "o", desde: ahora - 1 * DIA, activa: false },
    ];
    const res = sesionesConHistorial(filas, ahora);
    expect(res.map((x) => x.appId)).toEqual(["b", "a", "d", "c"]);
  });

  it("maneja array vacío", () => {
    const res = sesionesConHistorial([], ahora);
    expect(res).toEqual([]);
  });

  it("no duplica sesiones con mismo appId (conserva la más reciente)", () => {
    const filas = [
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 10_000, activa: false },
      { appId: "a", nombre: "App A", origen: "o", desde: ahora - 1_000, activa: true },
    ];
    const res = sesionesConHistorial(filas, ahora);
    expect(res).toHaveLength(1);
    expect(res[0].activa).toBe(true);
    expect(res[0].desde).toBe(ahora - 1_000);
  });
});