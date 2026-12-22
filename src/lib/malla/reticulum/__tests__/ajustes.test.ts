import { describe, expect, it } from "vitest";
import { normalizarAjustesReticulum, AJUSTES_FABRICA, type AjustesReticulum } from "../ajustes";

describe("normalizarAjustesReticulum (DSM1222B)", () => {
  it("devuelve el valor de fábrica si la entrada es undefined", () => {
    const r = normalizarAjustesReticulum(undefined);
    expect(r).toEqual(AJUSTES_FABRICA);
  });

  it("devuelve el valor de fábrica si la entrada es null", () => {
    const r = normalizarAjustesReticulum(null as unknown as AjustesReticulum);
    expect(r).toEqual(AJUSTES_FABRICA);
  });

  it("devuelve el valor de fábrica si encendida no es booleano", () => {
    const r = normalizarAjustesReticulum({ encendida: "sí" as unknown as boolean, nodos: [] });
    expect(r).toEqual(AJUSTES_FABRICA);
  });

  it("devuelve el valor de fábrica si nodos no es array", () => {
    const r = normalizarAjustesReticulum({ encendida: true, nodos: "wss://nodo1" as unknown as string[] });
    expect(r).toEqual(AJUSTES_FABRICA);
  });

  it("acepta solo wss:// y filtra lo demás", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["wss://valido.com", "http://invalido.com", "wss://otro.com"],
    });
    expect(r.encendida).toBe(true);
    expect(r.nodos).toEqual(["wss://valido.com", "wss://otro.com"]);
  });

  it("acepta ws:// para 127.0.0.1", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["ws://127.0.0.1:8080"],
    });
    expect(r.nodos).toEqual(["ws://127.0.0.1:8080"]);
  });

  it("acepta ws:// para 10/8", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["ws://10.0.0.1:8080", "ws://10.255.255.255:9000"],
    });
    expect(r.nodos).toEqual(["ws://10.0.0.1:8080", "ws://10.255.255.255:9000"]);
  });

  it("acepta ws:// para 172.16/12", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["ws://172.16.0.1:8080", "ws://172.31.255.255:9000"],
    });
    expect(r.nodos).toEqual(["ws://172.16.0.1:8080", "ws://172.31.255.255:9000"]);
  });

  it("acepta ws:// para 192.168/16", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["ws://192.168.1.1:8080"],
    });
    expect(r.nodos).toEqual(["ws://192.168.1.1:8080"]);
  });

  it("acepta ws:// para *.local", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["ws://mi-nodo.local:8080", "ws://otro.local"],
    });
    expect(r.nodos).toEqual(["ws://mi-nodo.local:8080", "ws://otro.local"]);
  });

  it("rechaza ws:// para IPs públicas", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["ws://8.8.8.8:8080", "ws://1.1.1.1"],
    });
    expect(r.nodos).toEqual([]);
  });

  it("elimina duplicados (case-insensitive en host)", () => {
    const r = normalizarAjustesReticulum({
      encendida: true,
      nodos: ["wss://nodo.com", "wss://NODO.COM", "wss://nodo.com:443"],
    });
    expect(r.nodos.length).toBe(2);
  });

  it("limita a 8 nodos como máximo", () => {
    const nodos = Array.from({ length: 10 }, (_, i) => `wss://nodo${i}.com`);
    const r = normalizarAjustesReticulum({ encendida: true, nodos });
    expect(r.nodos.length).toBe(8);
  });

  it("no lanza nunca", () => {
    expect(() => normalizarAjustesReticulum({ encendida: true, nodos: ["wss://a.com"] })).not.toThrow();
    expect(() => normalizarAjustesReticulum(null as unknown as AjustesReticulum)).not.toThrow();
    expect(() => normalizarAjustesReticulum("lo que sea" as unknown as AjustesReticulum)).not.toThrow();
  });

  it("AJUSTES_FABRICA es apagada y sin nodos", () => {
    expect(AJUSTES_FABRICA.encendida).toBe(false);
    expect(AJUSTES_FABRICA.nodos).toEqual([]);
  });
});
