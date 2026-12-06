/**
 * Matriz de enlaces · «directo primero» (MAL1201A).
 * Directo = sin router: awdl, wifi-aware, wifi-direct, ble-l2cap y ble-gatt.
 * `lan-tcp` es el router (un nodo más) y va al final; solo se usa cuando gana claramente o no hay otro.
 */
import { describe, expect, it } from "vitest";
import {
  LANAS_DIRECTAS,
  ORDEN_LANAS,
  carrilesDirectos,
  decidirPareja,
  esLanaDirecta,
  esLanaRouter,
  lanasPlenas,
  type Lana,
  type NeuronaLanas,
  type PlataformaMatriz,
} from "@/lib/malla/matriz-enlaces";

const n = (id: string, plataforma: PlataformaMatriz): NeuronaLanas => ({ id, plataforma, lanas: lanasPlenas(plataforma) });

describe("taxonomía directa de la matriz", () => {
  it("solo `lan-tcp` es el router; los otros cinco carriles son directos", () => {
    expect(LANAS_DIRECTAS).toEqual(["awdl", "wifi-aware", "wifi-direct", "ble-l2cap", "ble-gatt"]);
    expect(ORDEN_LANAS).toEqual([...LANAS_DIRECTAS, "lan-tcp"]);
    for (const lana of ORDEN_LANAS) {
      expect(esLanaDirecta(lana)).toBe(lana !== "lan-tcp");
      expect(esLanaRouter(lana)).toBe(lana === "lan-tcp");
    }
  });
});

describe("carrilesDirectos — todas las posibilidades directas de la pareja, a la vez", () => {
  it("Linux ↔ Android: Wi‑Fi Direct y los dos Bluetooth, sin el router", () => {
    const d = decidirPareja(n("lin", "linux"), n("and", "android"), { mismaRed: true });
    expect(carrilesDirectos(d)).toEqual(["wifi-direct", "ble-l2cap", "ble-gatt"]);
    expect(carrilesDirectos(d)).not.toContain("lan-tcp");
  });

  it("Mac ↔ Mac: AWDL y Bluetooth directos; el router queda fuera", () => {
    const d = decidirPareja(n("mac-a", "macos"), n("mac-b", "macos"), { mismaRed: true });
    expect(carrilesDirectos(d)).toEqual(["awdl", "ble-l2cap", "ble-gatt"]);
  });

  it("Mac ↔ Windows: solo Bluetooth; la red local es del router", () => {
    const d = decidirPareja(n("mac", "macos"), n("win", "windows"), { mismaRed: true });
    expect(carrilesDirectos(d)).toEqual(["ble-gatt"]);
  });

  it("sin otro carril, la pareja puede quedarse solo con el router (y lo dice)", () => {
    const soloLan = { ...lanasPlenas("linux"), "ble-l2cap": false, "ble-gatt": { central: false, periferico: false }, "wifi-direct": { go: false, cliente: false, concurrente: false } };
    const d = decidirPareja(
      { id: "a", plataforma: "linux", lanas: soloLan },
      { id: "b", plataforma: "windows", lanas: { ...soloLan } },
      { mismaRed: true },
    );
    expect(d.lanas.map((x) => x.lana)).toEqual(["lan-tcp"]);
    expect(carrilesDirectos(d)).toEqual([]);
  });

  it("web/PWA no tiene antenas: ni directos ni router", () => {
    const d = decidirPareja(n("web", "web"), n("lin", "linux"), { mismaRed: true });
    expect(carrilesDirectos(d)).toEqual([]);
  });
});

describe("el orden directo se conserva en la decisión de la pareja", () => {
  it("todos los directos van antes que `lan-tcp`", () => {
    const d = decidirPareja(n("lin", "linux"), n("and", "android"), { mismaRed: true });
    const lanas: Lana[] = d.lanas.map((x) => x.lana);
    const ultimoDirecto = Math.max(...lanas.map((l) => (esLanaDirecta(l) ? lanas.indexOf(l) : -1)));
    const router = lanas.indexOf("lan-tcp");
    expect(router).toBeGreaterThan(ultimoDirecto);
  });
});
